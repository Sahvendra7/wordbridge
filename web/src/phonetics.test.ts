import { test } from "node:test";
import assert from "node:assert/strict";
import {
  getWordSyllableCounts,
  getPhraseSyllableCounts,
  matchesFirstSound,
  phoneticFuzzySimilarity,
  cleanDisfluentCue,
  withoutPauses,
} from "./phonetics.ts";
import { verifyConstraints } from "./parse.ts";
import { matchMyWordsLive } from "./mywords.ts";

test("CMUdict exact syllable counts fix heuristic errors and support homographs", () => {
  assert.ok(getWordSyllableCounts("recipe").includes(3));
  assert.ok(getWordSyllableCounts("area").includes(3));
  assert.ok(getWordSyllableCounts("business").includes(2));
  assert.ok(getPhraseSyllableCounts("bread knife").includes(2));
});

test("phonological first-sound PCA matches silent letters and digraphs", () => {
  assert.ok(matchesFirstSound("phone", "f"));
  assert.ok(matchesFirstSound("pharmacy", "f"));
  assert.ok(matchesFirstSound("knife", "n"));
  assert.ok(matchesFirstSound("knee", "n"));
  assert.ok(matchesFirstSound("xylophone", "z"));
  assert.ok(!matchesFirstSound("spoon", "f"));

  const check = verifyConstraints(["spoon", "phone", "fork"], { firstLetter: "f" });
  assert.equal(check.letterViolations, 1); // only "spoon" violates /f/
  assert.ok(check.cands.slice(0, 2).includes("phone"));
  assert.ok(check.cands.slice(0, 2).includes("fork"));
});

test("PanPhon articulatory + trigram similarity catches voicing slips and ASR typos", () => {
  const voiceSlip = phoneticFuzzySimilarity("bat", "pat");
  const unrelated = phoneticFuzzySimilarity("bat", "umbrella");
  assert.ok(voiceSlip > unrelated);
  assert.ok(phoneticFuzzySimilarity("televison", "television") > 0.6);
});

test("disfluency cleaner strips fillers, stutters, and repairs without breaking negations", () => {
  const r1 = cleanDisfluentCue("um... the the thing you cut bread with");
  assert.equal(r1.cleaned, "the thing you cut bread with");
  assert.ok(r1.removedFillers);

  const r2 = cleanDisfluentCue("knife, no wait, spoon");
  assert.equal(r2.cleaned, "spoon");
  assert.ok(r2.resolvedRepair);

  const r3 = cleanDisfluentCue("it is not a chair");
  assert.equal(r3.cleaned, "it is not a chair");
  assert.ok(!r3.resolvedRepair);
});

test("MyWords hybrid BM25 + phonetic fuzzy + Rocchio close/rejected refinement", () => {
  const words = ["television", "telephone", "pharmacy", "umbrella"];
  // ASR typo matches "television" via phonetic/trigram similarity
  assert.equal(matchMyWordsLive(words, "televison")[0], "television");
  // First-sound "f" matches "pharmacy" via CMUdict /f/
  assert.ok(matchMyWordsLive(words, "", {}, "f").includes("pharmacy"));
  // Rocchio "One is close" + "Not it" excludes rejected and boosts close neighbor
  const refined = matchMyWordsLive(words, "", {}, undefined, { close: ["telephone"], rejected: ["umbrella"] });
  assert.ok(!refined.includes("umbrella"));
  assert.equal(refined[0], "television");
});

test("withoutPauses removes pauses, fillers and restarts in any script, and keeps plain cues as they are", () => {
  assert.equal(withoutPauses("can't... you know, breathe..."), "can't breathe");
  assert.equal(withoutPauses("the br... bread, umm, the the knife"), "the bread, the knife");
  assert.equal(withoutPauses("那个……我的……头"), "我的头");
  assert.equal(withoutPauses("este... la llave"), "la llave");
  for (const c of ["you cut bread with it", "a well-known person", "it's a no-no", "あの人の車"]) assert.equal(withoutPauses(c), c);
});
