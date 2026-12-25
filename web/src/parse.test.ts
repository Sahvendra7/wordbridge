import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCandidates, isHit, estimateSyllables, verifyConstraints } from "./parse.ts";

test("strips numbering, bullets, quotes, dots, markdown, and trailing prose; lowercases", () =>
  assert.deepEqual(
    parseCandidates('Here are 5 words:\n1. **Knife** - used to cut bread\n- "Bread knife".\n• `fork`'),
    ["knife", "bread knife", "fork"],
  ));
test("drops exact duplicates, keeps order, max 5", () =>
  assert.deepEqual(parseCandidates("key\nkey\nzip\ncoin\ntoll\nlock\ndoor"), ["key", "zip", "coin", "toll", "lock"]));
test("empty and blank output", () => {
  assert.deepEqual(parseCandidates(""), []);
  assert.deepEqual(parseCandidates("\n \n"), []);
});
test("isHit whole word or exact", () => {
  assert.ok(isHit(["bread knife"], ["knife"]));
  assert.ok(!isHit(["knifes"], ["knife"]));
});
test("estimateSyllables counts English syllable beats deterministically", () => {
  assert.equal(estimateSyllables("knife"), 1);
  assert.equal(estimateSyllables("kettle"), 2);
  assert.equal(estimateSyllables("peacock"), 2);
  assert.equal(estimateSyllables("umbrella"), 3);
  assert.equal(estimateSyllables("paracetamol"), 5);
});
test("verifyConstraints ranks matching first-letter candidates first and flags violations", () => {
  const res = verifyConstraints(["fork", "knife", "spoon", "kettle"], { firstLetter: "K" });
  assert.deepEqual(res.cands, ["knife", "kettle", "fork", "spoon"]);
  assert.equal(res.letterViolations, 2);
  assert.ok(res.note.includes("2 of 4"));
  assert.equal(res.items[0].matchesLetter, true);
  assert.equal(res.items[2].matchesLetter, false);

  const noneMatch = verifyConstraints(["fork", "spoon"], { firstLetter: "K" });
  assert.equal(noneMatch.letterViolations, 2);
  assert.ok(noneMatch.note.includes("None of these start with “K”"));

  const allMatch = verifyConstraints(["knife", "kettle"], { firstLetter: "k" });
  assert.equal(allMatch.letterViolations, 0);
  assert.equal(allMatch.note, "");
});
test("verifyConstraints ranks matching PCA syllable beats and combines with firstLetter", () => {
  const res = verifyConstraints(["knife", "kettle", "kangaroo"], { firstLetter: "K", syllables: "2" });
  assert.equal(res.cands[0], "kettle");
  assert.equal(res.syllableViolations, 2);
  assert.ok(res.note.includes("1 of 3 match 2 beats"));
  assert.equal(res.items[0].matchesSyllables, true);
  assert.equal(res.items[0].syllableCount, 2);
});
