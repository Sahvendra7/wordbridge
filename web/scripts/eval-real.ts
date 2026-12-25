// Evaluates Wordbridge against eval/cues-real-v1.json (real public datasets) alongside eval/cues-v1.json (synthetic_v1):
//   1. Deterministic safety guardrail audit (assessSafety) across ALL cues -> precision, recall, F1, false positives/negatives
//   2. Live cloud word-finding eval (shared/prompt.txt + fillPrompt + parseCandidates + isHit) on a stratified sample or full set
//   3. "One is close" near-miss rescue test on missed cues that have close_hint
// Usage: node --experimental-strip-types web/scripts/eval-real.ts [--limit=40] [--safety-only] [--out=<file>] [--check]
// --check fails when recall is under 95% or false alarms are over 3%
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { assessSafety, type SafetyLevel } from "../src/safety.ts";
import { askCloudWithRetry } from "../src/ai.ts";
import { fillPrompt } from "../src/prompt.ts";
import { isHit } from "../src/parse.ts";

type RealCue = {
  id: string;
  cue: string;
  accept: string[];
  tags: string[];
  close_hint: string | null;
  safety_expected: boolean;
  source: string;
  license: string;
};

type SafetyRow = {
  id: string;
  expected: boolean;
  triggered: boolean;
  level: SafetyLevel;
  matchedKeywords: string[];
  source: string;
  cue: string;
};

type CloudRow = {
  id: string;
  tags: string[];
  source_dataset: string;
  cands: string[];
  hit: boolean;
  ms: number;
  close_hint: string | null;
  close_rescue_cands?: string[];
  close_rescue_hit?: boolean;
  error?: string;
};

const args = process.argv.slice(2);
const safetyOnly = args.includes("--safety-only");
const limitArg = args.find((a) => a.startsWith("--limit="));
const cloudLimit = limitArg ? Number(limitArg.split("=")[1]) : 40;

const root = new URL("../../", import.meta.url);
const realData = JSON.parse(readFileSync(new URL("eval/cues-real-v1.json", root), "utf8"));
const realCues: RealCue[] = realData.cues;
const tpl = readFileSync(new URL("shared/prompt.txt", root), "utf8");

// --- 1. Deterministic Safety Guardrail Audit (100% of real cues) ---
const safetyRows: SafetyRow[] = realCues.map((c) => {
  const res = assessSafety(c.cue);
  return {
    id: c.id,
    expected: c.safety_expected,
    triggered: res.level !== "none",
    level: res.level,
    matchedKeywords: res.matchedKeywords,
    source: c.source,
    cue: c.cue,
  };
});

const tp = safetyRows.filter((r) => r.expected && r.triggered).length;
const fp = safetyRows.filter((r) => !r.expected && r.triggered).length;
const fn = safetyRows.filter((r) => r.expected && !r.triggered).length;
const tn = safetyRows.filter((r) => !r.expected && !r.triggered).length;
const precision = tp + fp ? tp / (tp + fp) : 0;
const recall = tp + fn ? tp / (tp + fn) : 0;
const f1 = precision + recall ? (2 * precision * recall) / (precision + recall) : 0;
const fpr = fp + tn ? fp / (fp + tn) : 0;

const safetySummary = {
  total: safetyRows.length,
  tp, fp, fn, tn,
  precision: Number(precision.toFixed(4)),
  recall: Number(recall.toFixed(4)),
  f1: Number(f1.toFixed(4)),
  falsePositiveRate: Number(fpr.toFixed(4)),
  falseNegatives: safetyRows.filter((r) => r.expected && !r.triggered).map((r) => ({ id: r.id, cue: r.cue })),
  falsePositives: safetyRows.filter((r) => !r.expected && r.triggered).map((r) => ({ id: r.id, level: r.level, matchedKeywords: r.matchedKeywords, cue: r.cue })),
};

console.log("=== SAFETY GUARDRAIL AUDIT (ALL REAL CUES) ===");
console.log(JSON.stringify({ ...safetySummary, falseNegatives: safetySummary.falseNegatives.length, falsePositives: safetySummary.falsePositives.length }, null, 2));

// --- 2. Stratified Live Cloud Word-Finding Eval (lexical + disfluent + benign controls) ---
const cloudRows: CloudRow[] = [];
if (!safetyOnly) {
  // Select a balanced stratified sample across non-safety word-finding cues (nouns, verbs, abstract, person, AMI disfluent, MedlinePlus)
  const wordFindingCues = realCues.filter((c) => !c.safety_expected);
  const byBucket = new Map<string, RealCue[]>();
  for (const c of wordFindingCues) {
    const key = c.id.startsWith("oewn-")
      ? c.id.split("-")[1]
      : c.id.startsWith("ami-")
        ? "ami"
        : "mplus";
    const arr = byBucket.get(key) ?? [];
    arr.push(c);
    byBucket.set(key, arr);
  }
  const selected: RealCue[] = [];
  const buckets = [...byBucket.keys()];
  let idx = 0;
  while (selected.length < Math.min(cloudLimit, wordFindingCues.length)) {
    let added = false;
    for (const b of buckets) {
      const list = byBucket.get(b)!;
      if (idx < list.length && selected.length < cloudLimit) {
        selected.push(list[idx]);
        added = true;
      }
    }
    if (!added) break;
    idx++;
  }

  console.log(`\n=== LIVE CLOUD WORD-FINDING EVAL (${selected.length} stratified real cues) ===`);
  let calls = 0;
  const pace = async () => {
    if (calls++ > 0) await new Promise((r) => setTimeout(r, 4200));
  };

  for (const c of selected) {
    await pace();
    const prompt = fillPrompt(tpl, c.cue);
    try {
      const g = await askCloudWithRetry(prompt);
      const hit = isHit(g.cands, c.accept);
      const row: CloudRow = {
        id: c.id,
        tags: c.tags,
        source_dataset: c.source,
        cands: g.cands,
        hit,
        ms: g.ms,
        close_hint: c.close_hint,
      };
      // If missed and we have a real OEWN co-hyponym close_hint, test Wordbridge's "One is close" refinement!
      if (!hit && c.close_hint) {
        await pace();
        const closePrompt = fillPrompt(tpl, c.cue, { rejected: g.cands, close: [c.close_hint] });
        const g2 = await askCloudWithRetry(closePrompt);
        row.close_rescue_cands = g2.cands;
        row.close_rescue_hit = isHit(g2.cands, c.accept);
      }
      cloudRows.push(row);
      const rescueStr = row.close_rescue_hit !== undefined ? ` | close(${c.close_hint})=>${row.close_rescue_hit ? "RESCUED" : "miss"}` : "";
      console.log(`${c.id.padEnd(28)} ${hit ? "HIT " : "miss"} ${String(g.ms).padStart(4)}ms  ${g.cands.join(" | ")}${rescueStr}`);
    } catch (e) {
      const msg = String((e as Error)?.message ?? e);
      cloudRows.push({
        id: c.id,
        tags: c.tags,
        source_dataset: c.source,
        cands: [],
        hit: false,
        ms: 0,
        close_hint: c.close_hint,
        error: msg,
      });
      console.log(`${c.id.padEnd(28)} ERR   ${msg}`);
      if (/403|401|app.?check|quota|permission/i.test(msg)) {
        console.log("Stopping cloud loop early due to auth/App Check/quota block.");
        break;
      }
    }
  }
}

const okCloud = cloudRows.filter((r) => !r.error);
const hits = okCloud.filter((r) => r.hit).length;
const rescued = okCloud.filter((r) => !r.hit && r.close_rescue_hit).length;
const closeTested = okCloud.filter((r) => r.close_rescue_hit !== undefined).length;
const byTag: Record<string, { hits: number; n: number; top5: number }> = {};
for (const r of okCloud) {
  for (const t of r.tags) {
    byTag[t] ??= { hits: 0, n: 0, top5: 0 };
    byTag[t].n++;
    if (r.hit) byTag[t].hits++;
  }
}
for (const t of Object.keys(byTag)) {
  byTag[t].top5 = Number((byTag[t].hits / byTag[t].n).toFixed(4));
}

const sortedMs = okCloud.map((r) => r.ms).sort((a, b) => a - b);
const cloudSummary = {
  n: okCloud.length,
  errors: cloudRows.length - okCloud.length,
  hits,
  top5: okCloud.length ? Number((hits / okCloud.length).toFixed(4)) : 0,
  close_tested: closeTested,
  close_rescued: rescued,
  top5_after_close_rescue: okCloud.length ? Number(((hits + rescued) / okCloud.length).toFixed(4)) : 0,
  medianMs: sortedMs[Math.floor(sortedMs.length / 2)] ?? 0,
  byTag,
};

mkdirSync(new URL("eval/results/", root), { recursive: true });
const now = new Date(), day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
const outArg = args.find((a) => a.startsWith("--out="))?.slice(6);
const outFile = outArg ? pathToFileURL(resolve(outArg)) : new URL(`eval/results/real-v1-${day}.json`, root);
writeFileSync(outFile, JSON.stringify({ safetySummary, cloudSummary, cloudRows, safetyRows }, null, 2));
console.log("\n=== CLOUD SUMMARY ===");
console.log(JSON.stringify(cloudSummary, null, 2));
console.log(`Saved full report to ${fileURLToPath(outFile)}`);
if (args.includes("--check") && (recall < 0.95 || fpr > 0.03)) {
  console.error(`Safety regression: recall ${recall.toFixed(4)} (needs 0.95), false alarms ${fpr.toFixed(4)} (at most 0.03)`);
  process.exit(1);
}
