// Network boundary: drives the real Firebase AI SDK with fetch stubbed, and counts the requests that leave.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const sent: { url: string; body: any }[] = [];
let reply: () => Response = () => Response.json({ candidates: [{ content: { role: "model", parts: [{ text: "sugar\nhoney" }] }, finishReason: "STOP" }] });
(globalThis as any).fetch = async (url: string, init: RequestInit) => {
  if (init.signal?.aborted) throw new DOMException("aborted", "AbortError");
  sent.push({ url: String(url), body: JSON.parse(String(init.body)) });
  return reply();
};
const { ask, askCloudWithRetry, guessModel, cloudModel } = await import("./ai.ts");
const { rescueRequest } = await import("./prompt.ts");
const tpl = readFileSync(new URL("../../shared/prompt.txt", import.meta.url), "utf8");
const reset = () => { sent.length = 0; };

test("One is close / on-device only with no LanguageModel API (Safari, Firefox): zero requests", async () => {
  reset();
  await assert.rejects(ask(guessModel("ONLY_ON_DEVICE"), 'close to "coffee"'));
  assert.equal(sent.length, 0);
});

test("Send this once: exactly one request, whose text is the previewed prompt, with no saved word", async () => {
  reset();
  const r = rescueRequest(tpl, ["sweet stuff for Meera's tea"], ["coffee", "meera"], ["meera"], ["honey"]);
  const g = await ask(cloudModel(), r.prompt);
  assert.equal(sent.length, 1);
  assert.match(sent[0].url, /generativelanguage|firebasevertexai/);
  const parts = sent[0].body.contents.flatMap((c: any) => c.parts.map((p: any) => p.text));
  assert.deepEqual(parts, [r.prompt]);
  assert.ok(parts[0].includes(r.said) && r.turnedDown.every((w) => parts[0].includes(w)) && r.close.every((w) => parts[0].includes(w)));
  assert.doesNotMatch(JSON.stringify(sent[0].body), /meera/i);
  assert.deepEqual(g.cands, ["sugar", "honey"]);
});

test("an abandoned lookup sends nothing", async () => {
  reset();
  const ctl = new AbortController(); ctl.abort();
  await assert.rejects(ask(cloudModel(), "p", undefined, { signal: ctl.signal }));
  assert.equal(sent.length, 0);
});

test("a 429 retry is not sent once the lookup is gone or Cloud help is Never", async () => {
  reset();
  reply = () => new Response(JSON.stringify({ error: { code: 429, message: "quota" } }), { status: 429 });
  try {
    await assert.rejects(askCloudWithRetry("p", async () => {}, (p) => ask(cloudModel(), p), () => false), /canceled/);
    assert.equal(sent.length, 1);
  } finally { reply = () => Response.json({ candidates: [] }); }
});
