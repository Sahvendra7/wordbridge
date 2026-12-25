// Writes shared/safety-vectors.json: what the web app's safety check says about each description.
// The web, iPhone and Android tests all check it, so the three apps give the same answers. Run it after changing the check or its model:
//   node --experimental-strip-types web/scripts/safety-vectors.ts
import { readFileSync, writeFileSync } from "node:fs";
import { safetyVector } from "../src/safety.ts";

const read = (name: string): { cue: string }[] => JSON.parse(readFileSync(new URL(`../../eval/${name}.json`, import.meta.url), "utf8")).cues;
const written = [
  "", "?", "   ", "ice cream", "Ice cream and pills", "drugs", "the drugs store on the corner", "911", "9112", "I can’t breathe",
  "sharp... stabbing feeling in my chest...", "can't... you know, breathe...", "um, uh, the thing for tea", "the the thing, you know, for tea",
  "it's... it's for cutting bread…", "wa... water, in a glass", "umbrella", "este, la pastilla azul", "え、えっと、赤い車", "胸が…痛い", "那个，喝水的", "嗯嗯…吃药",
  "मतलब, चाय का कप", "यह... सुबह की दवाई", "يعني، قهوة", "دواء... الضغط", "Subject: can I take 20 mg with alcohol?", "20mg twice a day", "0.5 ml of it",
  "zorbopril in the morning", "what is a hammer used for", "definition of umbrella", "side effects of the small white one", "missed a dose", "ｆｕｌｌ ｗｉｄｔｈ words",
  "É só um café", "STRASSE straße", "naïve café", "a_b __dosage_unit__", "👨‍👩‍👧 family photo", "ก็อกน้ำ",
];
const cues = [...new Set([...written, ...read("cues-real-v1").map((c) => c.cue), ...read("cues-safety-languages-v2").map((c) => c.cue)])];
const vectors = cues.map((cue) => ({ cue, ...safetyVector(cue) }));
writeFileSync(new URL("../../shared/safety-vectors.json", import.meta.url), JSON.stringify({
  about: "Made by web/scripts/safety-vectors.ts for tests only; never train on it. Most descriptions come from eval/cues-real-v1.json (sources and licences are listed there) and eval/cues-safety-languages-v2.json.",
  vectors,
}, null, 0).replaceAll('{"cue"', '\n{"cue"') + "\n");
console.log(`Wrote ${vectors.length} descriptions`);
