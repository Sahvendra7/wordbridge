import { test } from "node:test";
import assert from "node:assert/strict";
import { joinResults, speechErrorMessage, Listener } from "./speech.ts";

test("joins all segments, not just the first", () =>
  assert.equal(joinResults([[{ transcript: "the thing you" }], [{ transcript: " cut bread  with" }]]), "the thing you cut bread with"));
test("a broken mic maps to the mic copy", () =>
  assert.equal(speechErrorMessage("audio-capture"), "Check that Chrome can use the microphone in System Settings"));
test("a pause is not a mic fault", () =>
  assert.equal(speechErrorMessage("no-speech"), "I didn't hear anything. Tap and talk to try again."));
test("other errors map to their copy", () => {
  assert.equal(speechErrorMessage("not-allowed"), "Microphone permission is off for this page");
  assert.equal(speechErrorMessage("language-not-supported"), "On-device speech isn't installed");
  assert.equal(speechErrorMessage("network"), "Speech stopped. You can type instead.");
});
test("Chrome ending a session on its own is reported; a Stop we asked for is not", () => {
  const made: any[] = [];
  (globalThis as any).SpeechRecognition = class { processLocally = false; start() { made.push(this); } stop() {} };
  let ended = 0;
  const a = new Listener(() => {}, () => {}, () => ended++);
  a.start();
  made[0].onend();
  assert.equal(ended, 1);
  const b = new Listener(() => {}, () => {}, () => ended++);
  b.start();
  b.release();
  made[1].onend();
  assert.equal(ended, 1);
  delete (globalThis as any).SpeechRecognition;
});
test("an error after release() doesn't pull the person back to the describe screen", () => {
  const made: any[] = [];
  (globalThis as any).SpeechRecognition = class { processLocally = false; start() { made.push(this); } stop() {} };
  const errors: string[] = [];
  const l = new Listener(() => {}, (m) => errors.push(m));
  l.start(); l.release();
  made[0].onerror({ error: "no-speech" });
  assert.deepEqual(errors, []);
  delete (globalThis as any).SpeechRecognition;
});
test("pauseTolerant mode ignores mid-pause no-speech, resumes on VAD end, and preserves prior words", () => {
  const made: any[] = [];
  (globalThis as any).SpeechRecognition = class { processLocally = false; lang = ""; start() { made.push(this); } stop() {} };
  const heard: string[] = [];
  const errors: string[] = [];
  let ended = 0;
  const l = new Listener((t) => heard.push(t), (m) => errors.push(m), () => ended++, { lang: "hi-IN", pauseTolerant: true, maxRestarts: 2 });
  l.start();
  assert.equal(made[0].lang, "hi-IN");
  made[0].onresult({ results: [[{ transcript: "the thing" }]] });
  made[0].onerror({ error: "no-speech" });
  assert.deepEqual(errors, []);
  made[0].onend();
  assert.equal(made.length, 2);
  assert.equal(ended, 0);
  made[1].onresult({ results: [[{ transcript: "for bread" }]] });
  assert.equal(heard.at(-1), "the thing for bread");
  l.release();
  made[1].onend();
  assert.equal(ended, 0);
  delete (globalThis as any).SpeechRecognition;
});
test("pauseTolerant mode stops cleanly on fatal mic/permission errors without looping onend", () => {
  const made: any[] = [];
  (globalThis as any).SpeechRecognition = class { processLocally = false; lang = ""; start() { made.push(this); } stop() {} };
  const errors: string[] = [];
  let ended = 0;
  const l = new Listener(() => {}, (m) => errors.push(m), () => ended++, { pauseTolerant: true, maxRestarts: 5 });
  l.start();
  made[0].onerror({ error: "not-allowed" });
  made[0].onend();
  assert.equal(made.length, 1);
  assert.equal(errors.length, 1);
  assert.equal(ended, 0);
  delete (globalThis as any).SpeechRecognition;
});
