import { test } from "node:test";
import assert from "node:assert/strict";
import { MyWords, searchMyWords } from "./mywords.ts";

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
