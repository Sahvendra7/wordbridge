import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fillPrompt, composeCue } from "./prompt.ts";

const tpl = readFileSync(new URL("../../shared/prompt.txt", import.meta.url), "utf8");
// The measured v1 prompt (spikes/eval/prompt.mjs), inlined so a fresh clone can run this test.
const v1 = (cue: string) => `A person with aphasia is trying to say a word they can't find. They described it like this:
"${cue}"
List the 5 most likely words or short phrases they mean, most likely first, one per line.
Rules: everyday words only; no numbering, no explanations; do not answer with a word that is just one of the words they already said.`;

test("bare prompt equals the measured v1 prompt", () =>
  assert.equal(fillPrompt(tpl, "the thing... you cut bread with it"), v1("the thing... you cut bread with it")));
test("my words line", () =>
  assert.match(fillPrompt(tpl, "x", { myWords: ["Meera", "metformin"] }), /\nWords this person often needs: Meera, metformin\.$/));
test("rejected line", () =>
  assert.match(fillPrompt(tpl, "x", { rejected: ["fork", "spoon"] }), /\nThey already rejected: fork, spoon\. Do not suggest these again\.$/));
test("empty lists add nothing", () => assert.equal(fillPrompt(tpl, "x", { myWords: [], rejected: [] }), fillPrompt(tpl, "x")));
test("composeCue adds category and first letter", () =>
  assert.equal(composeCue({ text: "you cut bread", category: "thing", firstLetter: "k" }), 'you cut bread (it\'s a thing) (starts with "K")'));
test("composeCue with only chips", () => assert.equal(composeCue({ text: "", category: "food" }), "(it's a food)"));
