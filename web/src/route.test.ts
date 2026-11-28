import { test } from "node:test";
import assert from "node:assert/strict";
import { chooseGuessMode, nextAfterNotIt } from "./route.ts";

test("no consent never uses a cloud-capable mode", () => assert.equal(chooseGuessMode(false), "ONLY_ON_DEVICE"));
test("consent allows SDK hybrid fallback", () => assert.equal(chooseGuessMode(true), "PREFER_ON_DEVICE"));
test("first Not it escalates only with consent and online", () => {
  assert.equal(nextAfterNotIt({ notItCount: 1, consent: true, online: true }), "escalate");
  assert.equal(nextAfterNotIt({ notItCount: 1, consent: false, online: true }), "describe-again");
  assert.equal(nextAfterNotIt({ notItCount: 1, consent: true, online: false }), "offline");
  assert.equal(nextAfterNotIt({ notItCount: 2, consent: true, online: true }), "describe-again");
});
