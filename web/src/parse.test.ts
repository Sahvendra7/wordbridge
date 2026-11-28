import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCandidates, isHit } from "./parse.ts";

test("strips numbering, bullets, quotes, dots; lowercases", () =>
  assert.deepEqual(parseCandidates('1. Knife\n- "Bread knife".\n• fork'), ["knife", "bread knife", "fork"]));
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
