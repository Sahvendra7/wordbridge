import test from "node:test";
import assert from "node:assert/strict";
import { buildWordHint, spokenCue } from "./cueing.ts";
import { practiceCard } from "./practice.ts";
import { simplifyForPartner } from "./simplify.ts";
import { relatedWords } from "./mywords.ts";
import vectors from "../../shared/tool-vectors.json" with { type: "json" };

test("buildWordHint produces accurate first-sound, syllable beats, and masked clue", () => {
  const h1 = buildWordHint("kettle");
  assert.equal(h1.firstSound, "K");
  assert.equal(h1.syllables, 2);
  assert.equal(h1.beats, "● ○");
  assert.ok(h1.masked.startsWith("ke"));

  const h2 = buildWordHint("pharmacy");
  assert.equal(h2.firstSound, "F (ph-)");
  assert.equal(h2.syllables, 3);
  assert.equal(h2.beats, "● ○ ○");

  const h3 = buildWordHint("knife");
  assert.equal(h3.firstSound, "N (kn-)");
  assert.equal(h3.syllables, 1);
  assert.equal(h3.beats, "●");

  const h4 = buildWordHint("psychology");
  assert.equal(h4.firstSound, "S (ps-)");
});

test("buildWordHint handles empty, short, multi-word, and Unicode inputs safely", () => {
  const empty = buildWordHint("   ");
  assert.equal(empty.firstSound, "?");
  assert.equal(empty.syllables, 1);

  const phrase = buildWordHint("blood pressure");
  assert.equal(phrase.firstSound, "B");
  assert.ok(phrase.masked.includes("   "));

  const hi = buildWordHint("चाय");
  assert.equal(hi.firstSound, "चा");
  assert.equal(hi.masked, "चा _");
});

test("the spoken cue gives the first sound only when it is certain, and never the word", () => {
  const said = (w: string) => spokenCue(w, true).replace(/^.*starts with /, "");
  assert.equal(spokenCue("knife", true), "1 beat. It starts with nuh.");
  assert.deepEqual(["shoe", "phone", "cup", "chair", "chef", "wheel", "house"].map(said), ["shuh.", "fuh.", "kuh.", "the letter C.", "shuh.", "wuh.", "huh."]);
  assert.deepEqual(["ice", "gym", "cinema", "sugar", "unicorn", "hour"].map(said), ["the letter I.", "the letter G.", "the letter C.", "the letter S.", "the letter U.", "the letter H."]);
  assert.equal(spokenCue("चाय", true), "चा");
  assert.equal(spokenCue("gato", false), "g");
});

test("the phone apps' test cases (shared/tool-vectors.json) are up to date", () => {
  for (const v of vectors.words) assert.deepEqual([buildWordHint(v.word).level1Text, buildWordHint(v.word).masked, spokenCue(v.word, true), practiceCard(v.word)], [v.first, v.letters, v.hear, v.card], v.word);
  const saved: Record<string, { cue?: string; category?: string }> = vectors.related.saved;
  for (const c of vectors.related.cases as { cue: string; letter?: string; category?: string; out: string[] }[]) assert.deepEqual(relatedWords(Object.keys(saved), c.cue, (w) => saved[w], c.letter, c.category), c.out, c.cue);
  assert.deepEqual(vectors.related.cases.map((c) => c.out[0] ?? ""), ["", "umbrella", "kettle", "meera", "mulberry road", "mulberry road", "padlock", "चाय", ""]);
  for (const v of vectors.notes) assert.deepEqual(simplifyForPartner(v.text).bullets.map((b) => b.text), v.points.map((p) => p.text));
});
