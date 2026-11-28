import { test } from "node:test";
import assert from "node:assert/strict";
import { MyWords, searchMyWords, withoutMyWords } from "./mywords.ts";

const memStore = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};
test("MyWords add/list/clear de-dupes", () => {
  const m = new MyWords(memStore());
  m.add(" Meera "); m.add("meera");
  assert.deepEqual(m.list(), ["meera"]);
  m.clear();
  assert.deepEqual(m.list(), []);
});
test("searchMyWords by first letter and cue word", () =>
  assert.deepEqual(searchMyWords(["meera", "metformin", "ravi"], "my daughter", "m"), ["meera", "metformin"]));
test("withoutMyWords drops saved words from text bound for the cloud", () =>
  assert.deepEqual(withoutMyWords(["Meera", "key", "Aunt Meera", "dr. patel", "lock", "meerut"], ["meera", "dr patel"]), ["key", "lock", "meerut"]));

import { redactMyWords } from "./mywords.ts";
test("withoutMyWords: case, punctuation, -s/-es plurals and phrases; never part of another word", () =>
  assert.deepEqual(
    withoutMyWords(["KNIFE.", "knifes", "bread knife", "penknife", "knifepoint", "Keys", "boxes", "Meera's bag", "Dr  Patel"], ["knife", "key", "box", "meera", "dr. patel"]),
    ["penknife", "knifepoint"]));
test("withoutMyWords ignores saved entries with no letters", () =>
  assert.deepEqual(withoutMyWords(["lock"], ["!!"]), ["lock"]));
test("redactMyWords removes saved words from a description bound for the cloud", () =>
  assert.equal(redactMyWords("Meera's keys, near Dr. Patel … the boxes", ["meera", "key", "dr patel", "box"]), "…'s …, near … … the …"));
test("redactMyWords leaves text alone when nothing is saved", () =>
  assert.equal(redactMyWords("the thing you cut bread with", []), "the thing you cut bread with"));
test("a longer saved phrase wins over a saved word it starts with", () =>
  assert.equal(redactMyWords("ask Meera Sharma", ["meera", "meera sharma"]), "ask …"));
