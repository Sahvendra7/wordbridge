import { test } from "node:test";
import assert from "node:assert/strict";
import { isMedicineCue } from "./safety.ts";

test("medicine words and chip", () => {
  assert.ok(isMedicineCue("the white pills for headache"));
  assert.ok(isMedicineCue("eye Drops"));
  assert.ok(isMedicineCue("small and round", "medicine"));
  assert.ok(!isMedicineCue("you cut bread with it"));
  assert.ok(!isMedicineCue("ice cream")); // 'cream' counts only outside "ice cream"
});
