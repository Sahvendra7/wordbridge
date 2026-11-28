import { test } from "node:test";
import assert from "node:assert/strict";
import { joinResults, speechErrorMessage } from "./speech.ts";

test("joins all segments, not just the first", () =>
  assert.equal(joinResults([[{ transcript: "the thing you" }], [{ transcript: " cut bread  with" }]]), "the thing you cut bread with"));
test("silent mic maps to the mic copy", () => {
  assert.equal(speechErrorMessage("no-speech"), "Check that Chrome can use the microphone in System Settings");
  assert.equal(speechErrorMessage("audio-capture"), "Check that Chrome can use the microphone in System Settings");
});
test("other errors map to their copy", () => {
  assert.equal(speechErrorMessage("not-allowed"), "Microphone permission is off for this page");
  assert.equal(speechErrorMessage("language-not-supported"), "On-device speech isn't installed");
  assert.equal(speechErrorMessage("network"), "Speech stopped. You can type instead.");
});
