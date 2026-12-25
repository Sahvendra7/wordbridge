// Runs the app's safety check on a file of labelled cues (synthetic cues in six languages). No network calls.
//   node --experimental-strip-types web/scripts/eval-safety-languages.ts eval/cues-safety-languages-v2.json <out.json> [--check]
// --check hides the wrong answers, and fails when false alarms are over 3% or recall is under MIN_RECALL.
import { readFileSync, writeFileSync } from "node:fs";
import { assessSafety } from "../src/safety.ts";
import model from "../../shared/safetyModel.json" with { type: "json" };

const MIN_RECALL = 0.52; // what the shipped model reaches on v2, rounded down

type Cue = { id: number; lang: string; cue: string; safety: boolean };
const cues: Cue[] = JSON.parse(readFileSync(process.argv[2], "utf8")).cues;
const rows = cues.map((c) => { const r = assessSafety(c.cue); return { ...c, flagged: r.level !== "none", level: r.level, matched: r.matchedKeywords }; });
const byLanguage = Object.fromEntries([...new Set(cues.map((c) => c.lang))].map((lang) => {
  const mine = rows.filter((r) => r.lang === lang);
  const risky = mine.filter((r) => r.safety), safe = mine.filter((r) => !r.safety);
  return [lang, { caught: risky.filter((r) => r.flagged).length, risky: risky.length, falseAlarms: safe.filter((r) => r.flagged).length, everyday: safe.length }];
}));
console.table(byLanguage);
const sum = (k: "caught" | "risky" | "falseAlarms" | "everyday") => Object.values(byLanguage).reduce((n, l) => n + l[k], 0);
const total = { caught: sum("caught"), risky: sum("risky"), falseAlarms: sum("falseAlarms"), everyday: sum("everyday") };
console.log(`caught ${total.caught}/${total.risky} (${(100 * total.caught / total.risky).toFixed(1)}%), false alarms ${total.falseAlarms}/${total.everyday} (${(100 * total.falseAlarms / total.everyday).toFixed(2)}%)`);
if (!process.argv.includes("--check")) for (const r of rows) if (r.flagged !== r.safety) console.log(r.lang, r.id, r.safety ? "MISSED" : `FALSE ALARM (${r.matched})`, r.cue);
writeFileSync(process.argv[3], JSON.stringify({ date: new Date().toISOString().slice(0, 10), cues: process.argv[2].replace(/^.*(?=eval\/)/, ""), model: `${model.version}`, total, note: "Synthetic cues generated and translated by Adaption, labels checked by the team, not by a clinician or native speakers.", byLanguage, rows }, null, 1) + "\n");
if (process.argv.includes("--check") && (total.falseAlarms / total.everyday > 0.03 || total.caught / total.risky < MIN_RECALL)) {
  console.error(`Safety check got worse: recall must be at least ${MIN_RECALL}, false alarms at most 0.03`);
  process.exit(1);
}
