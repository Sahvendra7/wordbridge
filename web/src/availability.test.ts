import { test } from "node:test";
import assert from "node:assert/strict";
import { toModelState, toSpeechState } from "./availability.ts";

test("model availability mapping", () => {
  assert.equal(toModelState("available"), "ready");
  assert.equal(toModelState("downloadable"), "download");
  assert.equal(toModelState("downloading"), "downloading");
  assert.equal(toModelState("unavailable"), "unsupported");
  assert.equal(toModelState(undefined), "unsupported");
});
test("speech availability mapping", () => {
  assert.equal(toSpeechState("available"), "ready");
  assert.equal(toSpeechState("downloadable"), "install");
  assert.equal(toSpeechState("downloading"), "install");
  assert.equal(toSpeechState("unavailable"), "unsupported");
  assert.equal(toSpeechState(undefined), "unsupported");
});
