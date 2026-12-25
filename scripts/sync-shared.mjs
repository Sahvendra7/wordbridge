// Copies shared/ files into the two Xcode folders, because Xcode only bundles files that are inside them.
//   node scripts/sync-shared.mjs           write the copies
//   node scripts/sync-shared.mjs --check   change nothing, fail if a copy is out of date (used by CI)
// Web imports shared/ directly and Android's Gradle build copies it, so neither has a copy to keep in step.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const at = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const CORE = "ios/WordbridgeCore/Sources/WordbridgeCore/Resources";
const COPIES = [
  ["shared/icons.json", "ios/Wordbridge/icons.json"],
  ...["safety-terms.json", "pause-rules.json", "drugLexicon.json", "safetyModel.json", "tools.json", "board.json", "phoneticsData.json"].map((f) => [`shared/${f}`, `${CORE}/${f}`]),
];
const stale = COPIES.filter(([from, to]) => !existsSync(at(to)) || !readFileSync(at(from)).equals(readFileSync(at(to))));
if (process.argv.includes("--check")) {
  if (stale.length) { console.error(`Out of date: ${stale.map(([, to]) => to).join(", ")}. Run node scripts/sync-shared.mjs`); process.exit(1); }
} else for (const [from, to] of stale) { mkdirSync(dirname(at(to)), { recursive: true }); writeFileSync(at(to), readFileSync(at(from))); }
console.log(stale.length ? `Updated ${stale.map(([, to]) => to).join(", ")}` : "All copies match shared/");
