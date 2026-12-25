// Runs eval/cues-languages-v2.json on one model with the app's own prompt and answer parser. Score with eval/score_languages_v2.py.
//   node --experimental-strip-types web/scripts/eval-languages.ts <model,model,...> <out folder>
// "gemini" is the app's Cloud help model (needs NEXT_PUBLIC_APPCHECK_DEBUG_TOKEN); any other name is an Adaption hosted model (needs ADAPTION_API_KEY).
// Finished rows are saved as they arrive, so a stopped run continues where it left off.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { initializeApp } from "firebase/app";
import { CustomProvider, initializeAppCheck } from "firebase/app-check";
import config from "../src/firebase-config.json" with { type: "json" };
import { askCloudWithRetry } from "../src/ai.ts";
import { parseCandidates } from "../src/parse.ts";
import { fillPrompt } from "../src/prompt.ts";

// "rejected" and "only" are used by eval/cues-recovery-v1.json: the guesses turned down, and the one model that made them.
type Cue = { id: number; lang: string; version: string; cue: string; rejected?: string[]; only?: string };
type Row = Cue & { asked: string; cands: string[]; ms: number; model?: string; error?: string };
const [model, out] = process.argv.slice(2);
if (!model || !out) throw new Error("usage: eval-languages.ts <models> <out folder>");
const root = new URL("../../", import.meta.url);
const cues: Cue[] = JSON.parse(readFileSync(process.env.CUES ?? new URL("eval/cues-languages-v2.json", root), "utf8")).cues;
const tpl = readFileSync(new URL("shared/prompt.txt", root), "utf8");
const models = model.split(",");
const key = (m: string, c: Cue) => `${m}/${c.version}/${c.lang}/${c.id}`;
const rows: Row[] = models.flatMap((m) => existsSync(`${out}/${m}.json`) ? (JSON.parse(readFileSync(`${out}/${m}.json`, "utf8")) as Row[]).filter((r) => !r.error) : []);
const done = new Set(rows.map((r) => key(r.asked, r)));
// Cue by cue across the models, so a stopped run has covered every model equally.
const todo = cues.flatMap((cue) => models.map((asked) => ({ cue, asked }))).filter((t) => (!t.cue.only || t.cue.only === t.asked) && !done.has(key(t.asked, t.cue)));
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Every request, retries included, takes a turn here, so a rate limit pauses the whole queue instead of starting a burst of retries.
const gap = model === "gemini" ? 4200 : 2800;
let nextStart = 0;
async function turn() {
  for (;;) {
    const now = Date.now();
    if (now >= nextStart) { nextStart = now + gap; return; }
    await wait(nextStart - now);
  }
}

async function adaption(model: string, prompt: string) {
  for (let tries = 0; ; tries++) {
    await turn();
    const t0 = performance.now();
    const r = await fetch("https://api.prod.adaptionlabs.ai/api/v1/responses", {
      method: "POST",
      headers: { authorization: `Bearer ${process.env.ADAPTION_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({ model, input: prompt, max_output_tokens: 16000 }),
      signal: AbortSignal.timeout(180_000),
    });
    if ((r.status === 429 || r.status >= 500) && tries < 5) { nextStart = Math.max(nextStart, Date.now() + 1000 * (Number(r.headers.get("retry-after")) || 2 ** tries)); continue; }
    if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 200)}`);
    const body = await r.json() as { status: string; model: string; output: { type: string; content?: { text?: string }[] }[] };
    if (body.status !== "completed") throw new Error(`status ${body.status}`);
    const text = body.output.filter((o) => o.type === "message").flatMap((o) => o.content ?? []).map((c) => c.text ?? "").join("");
    return { cands: parseCandidates(text), ms: Math.round(performance.now() - t0), model: body.model };
  }
}

async function appCheckToken() {
  const r = await fetch(`https://firebaseappcheck.googleapis.com/v1/projects/${config.projectId}/apps/${config.appId}:exchangeDebugToken?key=${config.apiKey}`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ debugToken: process.env.NEXT_PUBLIC_APPCHECK_DEBUG_TOKEN }),
  });
  if (!r.ok) throw new Error(`App Check ${r.status}`);
  const t = await r.json() as { token: string; ttl: string };
  return { token: t.token, expireTimeMillis: Date.now() + parseInt(t.ttl) * 1000 };
}
if (model === "gemini") initializeAppCheck(initializeApp(config), { provider: new CustomProvider({ getToken: appCheckToken }), isTokenAutoRefreshEnabled: false });
const call = async (asked: string, prompt: string) => {
  if (asked !== "gemini") return adaption(asked, prompt);
  await turn();
  const g = await askCloudWithRetry(prompt);
  return { cands: g.cands, ms: g.ms, model: g.modelVersion };
};

// Slow answers overlap. Adaption allows 25 requests a minute for the whole account.
const limit = Number(process.env.LIMIT ?? Infinity);
const save = () => { for (const m of models) writeFileSync(`${out}/${m}.json`, JSON.stringify(rows.filter((r) => r.asked === m))); };
const jobs: Promise<void>[] = [];
for (const { cue: c, asked } of todo.slice(0, limit)) {
  const { id, lang, version, cue } = c;
  jobs.push(call(asked, fillPrompt(tpl, cue, { rejected: c.rejected }))
    .then((g) => { rows.push({ asked, id, lang, version, cue, ...g }); }, (e) => { rows.push({ asked, id, lang, version, cue, cands: [], ms: 0, error: String((e as Error).message ?? e) }); })
    .then(save));
  await wait(gap);
}
await Promise.all(jobs);
for (const m of models) console.log(m, rows.filter((r) => r.asked === m).length, "rows,", rows.filter((r) => r.asked === m && r.error).length, "errors");
process.exit(0);
