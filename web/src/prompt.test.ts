import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { addFound, composeCue, fillPrompt, LANGUAGE_OPTIONS, ownWords, rescueRequest } from "./prompt.ts";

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

test("rescue request: the prompt is today's escalation prompt, and what's shown is inside it", () => {
  const r = rescueRequest(tpl, ["sweet stuff for tea", "white, in a bowl"], ["coffee", "milk"], []);
  assert.equal(r.prompt, fillPrompt(tpl, "sweet stuff for tea … white, in a bowl", { rejected: ["coffee", "milk"] }));
  assert.equal(r.said, "sweet stuff for tea … white, in a bowl");
  assert.deepEqual(r.turnedDown, ["coffee", "milk"]);
  assert.equal(r.hidden, false);
  assert.ok(r.prompt.includes(r.said) && r.turnedDown.every((w) => r.prompt.includes(w)));
});
test("rescue request with one description equals the eval's escalate prompt", () =>
  assert.equal(rescueRequest(tpl, ["x"], ["a"], []).prompt, fillPrompt(tpl, "x", { rejected: ["a"] })));
test("rescue request never carries a saved word, and says one was hidden", () => {
  const r = rescueRequest(tpl, ["my daughter Meera's house"], ["meera", "home"], ["Meera"]);
  assert.doesNotMatch(r.prompt, /meera/i);
  assert.doesNotMatch(r.said + r.turnedDown.join(), /meera/i);
  assert.deepEqual(r.turnedDown, ["home"]);
  assert.equal(r.hidden, true);
});
test("close line", () =>
  assert.match(fillPrompt(tpl, "x", { close: ["coffee"] }), /\nTheir word is close to "coffee" but is not it: suggest other whole words with a similar meaning or sound \(not parts of it\)\.$/));
test("the language note never shows as something the person said", () => {
  for (const { code } of LANGUAGE_OPTIONS) assert.equal(ownWords(composeCue({ text: "chai", category: "food", language: code })), "chai (it's a food)");
});
test("composeCue appends multilingual and code-switching hints while keeping English unchanged", () => {
  assert.equal(composeCue({ text: "bread knife", language: "en" }), "bread knife");
  assert.ok(composeCue({ text: "chai ke liye meetha", language: "multilingual" }).includes("mix languages or code-switch"));
  assert.ok(composeCue({ text: "dawai", language: "hi" }).includes("Hindi or Hinglish"));
  assert.ok(composeCue({ text: "nomimono", language: "ja" }).includes("hiragana"));
});
test("a description with $ signs is sent literally", () =>
  assert.ok(fillPrompt(tpl, "costs $& or $'").includes("\"costs $& or $'\"")));

test("words found earlier are a hint for the on-device model, and a cloud request has no place for them", () => {
  assert.match(fillPrompt("{cue}", "x", { found: ["tea", "cup"] }), /found earlier in this conversation: tea, cup\./);
  assert.deepEqual(addFound(["a", "b", "c"], "a"), ["b", "c", "a"]);
  assert.deepEqual(addFound(["a", "b", "c"], "d"), ["b", "c", "d"]);
  assert.deepEqual(Object.keys(rescueRequest("{cue}", ["x"], [], [])).sort(), ["close", "hidden", "prompt", "said", "turnedDown"]);
});
