// Paced cloud eval from Node: node --experimental-strip-types web/scripts/eval-cloud.ts
// Runs without App Check, so use it before enforcement; afterwards use the in-app Eval screen.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { runEval, summarize, type Cue } from "../src/eval.ts";

const root = new URL("../../", import.meta.url);
const cues: Cue[] = JSON.parse(readFileSync(new URL("eval/cues-v1.json", root), "utf8")).cues;
const tpl = readFileSync(new URL("shared/prompt.txt", root), "utf8");
const rows = await runEval("cloud", cues, tpl, (r) => console.log(r.id, r.hit ? "HIT " : "miss", r.ms, r.source, r.cands.join(" | ")));
const summary = summarize(rows);
console.log(JSON.stringify(summary));
mkdirSync(new URL("eval/results/", root), { recursive: true });
writeFileSync(new URL(`eval/results/cloud-${new Date().toISOString().slice(0, 10)}.json`, root), JSON.stringify({ summary, rows }, null, 2));
