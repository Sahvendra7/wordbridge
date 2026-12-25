import test from "node:test";
import assert from "node:assert/strict";
import { localDay, practiceCard, practiceClue, practiceHints, practiceOrder, practiceSummary, practised, SESSION, type Progress } from "./practice.ts";

const DAY = 86_400_000, NOW = new Date(2026, 5, 15, 12).getTime();
const days = (p: Progress) => Math.round((p.due! - p.last) / DAY);

test("overdue words first, then new ones, then the ones due soonest", () => {
  const p: Record<string, Progress> = {
    knife: { known: 2, last: NOW - DAY, due: NOW + 2 * DAY }, key: { known: 0, last: NOW - DAY, due: NOW - DAY },
    cup: { known: 1, last: NOW - 9 * DAY, due: NOW - 5 * DAY }, old: { known: 3, last: NOW - 2 * DAY }, // saved before spacing existed
  };
  assert.deepEqual(practiceOrder(["knife", "new", "key", "cup", "old"], (w) => p[w], NOW), ["cup", "old", "key", "new", "knife"]);
  assert.equal(practiceOrder([..."abcdefgh"], () => undefined, NOW).length, SESSION);
});

test("the clue is their own description and never gives the word away", () => {
  assert.equal(practiceClue("knife", `you cut bread with it (it's a thing) (starts with "K")`), "you cut bread with it");
  assert.equal(practiceClue("knife", "the Knife for bread"), "the … for bread");
  assert.equal(practiceClue("meera", "Meera"), "");
  assert.equal(practiceClue("knife", "(it's a thing)"), "");
});

test("hints grow from beats and first sound to half the word, and never show all of it", () => {
  assert.deepEqual(practiceHints("knife"), ["1 beat, starts with N (kn-)", "kn…"]);
  assert.deepEqual(practiceHints("umbrella"), ["3 beats, starts with U", "umbr…"]);
  assert.deepEqual(practiceHints("cup"), ["1 beat, starts with C"]);
  assert.deepEqual(practiceHints("मीरा"), ["Starts with मी"]);
  assert.deepEqual(practiceHints("コーヒー"), ["Starts with コ", "コー…"]);
});

test("a word said alone comes back after 1 day, 3 days, then longer; a hint or a miss brings it back sooner", () => {
  let p = practised(undefined, true, 0, NOW);
  assert.equal(days(p), 1);
  p = practised(p, true, 0, NOW + DAY); assert.equal(days(p), 3);
  p = practised(p, true, 0, NOW + 4 * DAY); assert.ok(days(p) >= 7, `${days(p)}`);
  assert.equal(p.known, 3);
  const hinted = practised(p, true, 1, NOW + 20 * DAY), missed = practised(p, false, 0, NOW + 20 * DAY);
  assert.deepEqual([hinted.known, days(hinted), missed.known, days(missed)], [0, 1, 0, 0]);
  assert.ok(missed.ease! < hinted.ease! && hinted.ease! < p.ease! && practised({ ...missed, ease: 1.3 }, false, 2, NOW).ease === 1.3);
});

test("practising again on the same day doesn't push a word further away, and progress saved by an older version still works", () => {
  const once = practised(undefined, true, 0, NOW), twice = practised(once, true, 0, NOW + 60_000);
  assert.deepEqual([twice.due, twice.known, twice.alone], [once.due, 1, 2]);
  const old = practised({ known: 4, last: NOW - DAY }, true, 0, NOW);
  assert.ok(old.known === 5 && Number.isFinite(old.due) && old.due! > NOW);
});

test("a word with no description uses its first hint as the clue", () => {
  assert.deepEqual(practiceCard("meera"), { clue: "2 beats, starts with M", hints: ["me…"] });
  assert.equal(practiceCard("knife", "you cut bread").hints.length, 2);
  assert.deepEqual(practiceCard("knife", "", true).clue, ""); // the photo is the clue
});

test("the summary counts what was said alone and with help, and lists recent days", () => {
  let knife = practised(undefined, true, 0, NOW); knife = practised(knife, true, 2, NOW + DAY); knife = practised(knife, false, 0, NOW + DAY);
  const p: Record<string, Progress> = { knife, cup: practised(undefined, true, 0, NOW), old: { known: 3, last: 5 } };
  const { rows, days } = practiceSummary(["cup", "old", "new", "knife"], (w) => p[w]);
  assert.deepEqual(rows, [{ word: "knife", alone: 1, helped: 1, missed: 1, last: localDay(NOW + DAY) }, { word: "cup", alone: 1, helped: 0, missed: 0, last: localDay(NOW) }]);
  assert.deepEqual(days, [localDay(NOW + DAY), localDay(NOW)]);
});
