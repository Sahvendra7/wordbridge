import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { messageRequest, parseMessages } from "./message.ts";
import { withoutMyWords } from "./mywords.ts";

const tpl = readFileSync(new URL("../../shared/message-prompt.txt", import.meta.url), "utf8");

test("saved names never reach the prompt and come back in the message", () => {
  const mine = ["meera", "dr patel"];
  const r = messageRequest(tpl, "  tell Meera\n late, Dr. Patel, meera wait ", mine);
  assert.equal(r.said, "tell [word1] late, [word2], [word1] wait");
  assert.deepEqual(withoutMyWords([r.prompt], mine), [r.prompt]);
  const got = parseMessages("**SHORT:** \"[word1], I'm late for [Word2].\"\nFRIENDLY: Hi, I'm late.\nPOLITE: [word1] and [word2] and [word3], hello.", r);
  assert.deepEqual(got, [{ label: "Short", text: "Meera, I'm late for Dr. Patel.", addedNumber: false }]);
});

test("a number the person didn't write is flagged", () => {
  const r = messageRequest(tpl, "doctor 10 tomorrow", []);
  const got = parseMessages("SHORT: Doctor at 10 tomorrow.\nFRIENDLY: Doctor at 10:30 tomorrow.\nPOLITE: Doctor at 10 tomorrow.", r);
  assert.deepEqual(got.map((m) => [m.label, m.addedNumber]), [["Short", false], ["Friendly", true]]);
});

test("an option that only repeats the words is dropped", () => {
  const r = messageRequest(tpl, "sister bring cake", []);
  assert.deepEqual(parseMessages("SHORT: Sister, bring cake.\nFRIENDLY: Can you bring cake?", r).map((m) => m.label), ["Friendly"]);
  assert.deepEqual(parseMessages("SHORT: Sister, bring cake.", r), []);
});

test("brackets are explained only when a word is hidden, and invented ones are dropped", () => {
  assert.ok(messageRequest(tpl, "tell meera late", ["meera"]).prompt.includes("Square brackets"));
  const r = messageRequest(tpl, "late bus doctor", []);
  assert.ok(!r.prompt.includes("["));
  assert.deepEqual(parseMessages("SHORT: [late bus] sorry doctor.\nPOLITE: Doctor, the bus is late.", r).map((m) => m.label), ["Polite"]);
});

test("text with $ or other languages survives", () => {
  const r = messageRequest(tpl, "मीरा कल $& नहीं", ["मीरा"]);
  assert.ok(r.prompt.includes('"[word1] कल $& नहीं"'));
  assert.equal(parseMessages("SHORT: [word1], कल नहीं आना।", r)[0].text, "मीरा, कल नहीं आना।");
  assert.deepEqual(parseMessages("Sorry, I can't.", r), []);
});
