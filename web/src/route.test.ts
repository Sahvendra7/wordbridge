import { test } from "node:test";
import assert from "node:assert/strict";
import { chooseGuessMode, nextAfterNotIt } from "./route.ts";

test("no consent never uses a cloud-capable mode", () => assert.equal(chooseGuessMode(false), "ONLY_ON_DEVICE"));
test("consent allows SDK hybrid fallback", () => assert.equal(chooseGuessMode(true), "PREFER_ON_DEVICE"));
test("Not it: Always escalates, Ask confirms first, Never asks to describe again", () => {
  assert.equal(nextAfterNotIt({ rescued: false, mode: "always", online: true }), "escalate");
  assert.equal(nextAfterNotIt({ rescued: false, mode: "ask", online: true }), "confirm");
  assert.equal(nextAfterNotIt({ rescued: false, mode: "never", online: true }), "describe-again");
  assert.equal(nextAfterNotIt({ rescued: false, mode: "ask", online: false }), "offline");
  assert.equal(nextAfterNotIt({ rescued: false, mode: "never", online: false }), "describe-again");
});
test("one cloud rescue per lookup, whatever the mode", () => {
  assert.equal(nextAfterNotIt({ rescued: true, mode: "always", online: true }), "describe-again");
  assert.equal(nextAfterNotIt({ rescued: true, mode: "ask", online: true }), "describe-again");
});

import { guessPlan } from "./route.ts";
test("My words only ever go into an on-device-only call", () => {
  assert.deepEqual(guessPlan({ consent: true, online: true, modelReady: true, hasMyWords: true }), { mode: "ONLY_ON_DEVICE", includeMyWords: true });
  assert.deepEqual(guessPlan({ consent: true, online: true, modelReady: true, hasMyWords: false }), { mode: "PREFER_ON_DEVICE", includeMyWords: false });
  assert.deepEqual(guessPlan({ consent: false, online: true, modelReady: true, hasMyWords: false }), { mode: "ONLY_ON_DEVICE", includeMyWords: false });
});
test("no local model: cloud only with consent and a connection, else My words search", () => {
  assert.deepEqual(guessPlan({ consent: true, online: true, modelReady: false, hasMyWords: true }), { mode: "PREFER_ON_DEVICE", includeMyWords: false });
  assert.equal(guessPlan({ consent: false, online: true, modelReady: false, hasMyWords: true }), "mywords-search");
  assert.equal(guessPlan({ consent: true, online: false, modelReady: false, hasMyWords: false }), "mywords-search");
});
