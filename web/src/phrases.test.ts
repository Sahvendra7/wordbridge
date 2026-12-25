import { test } from "node:test";
import assert from "node:assert/strict";
import { phraseBuilderRequest, parsePhrasePack } from "./phrases.ts";

test("phraseBuilderRequest redacts saved words from both word and context", () => {
  const r = phraseBuilderRequest("clinic", "appointment for Meera at Dr. Patel's place", ["meera", "dr. patel"]);
  assert.equal(r.hidden, true);
  assert.equal(r.word, "clinic");
  assert.equal(r.context, "appointment for … at …'s place");
  assert.doesNotMatch(r.prompt, /meera/i);
  assert.doesNotMatch(r.prompt, /patel/i);
  assert.ok(r.prompt.includes("SHORT:"));
  assert.ok(r.prompt.includes("FOLLOWUPS:"));
});

test("phraseBuilderRequest reports hidden=false when no saved words match", () => {
  const r = phraseBuilderRequest("kettle", "boil water for tea", ["meera"]);
  assert.equal(r.hidden, false);
  assert.equal(r.context, "boil water for tea");
});

test("parsePhrasePack extracts 3 lengths, backup, and up to 3 deduplicated follow-ups", () => {
  const raw = [
    "**SHORT:** Pass the kettle.",
    "POLITE: Could you please put the kettle on?",
    "DETAILED: I would like to boil water in the kettle for tea.",
    "BACKUP: The thing that boils water for tea.",
    "FOLLOWUPS: Tea, water, cup, tea, sugar",
  ].join("\n");
  const p = parsePhrasePack(raw, "kettle");
  assert.equal(p.short, "Pass the kettle.");
  assert.equal(p.polite, "Could you please put the kettle on?");
  assert.equal(p.detailed, "I would like to boil water in the kettle for tea.");
  assert.equal(p.backup, "The thing that boils water for tea.");
  assert.deepEqual(p.followUps, ["tea", "water", "cup"]);
});

test("parsePhrasePack strips leading bullets and numbering before labels", () => {
  const raw = [
    "1. SHORT: Pass the bread knife.",
    "- POLITE: Could you hand me the bread knife, please?",
    "• DETAILED: I am slicing bread and need the knife.",
    "4) BACKUP: The sharp tool for slicing bread.",
    "- FOLLOWUPS: bread, butter, plate",
  ].join("\n");
  const p = parsePhrasePack(raw, "knife");
  assert.equal(p.short, "Pass the bread knife.");
  assert.equal(p.polite, "Could you hand me the bread knife, please?");
  assert.equal(p.detailed, "I am slicing bread and need the knife.");
  assert.equal(p.backup, "The sharp tool for slicing bread.");
  assert.deepEqual(p.followUps, ["bread", "butter", "plate"]);
});

test("parsePhrasePack falls back cleanly if model omits fields", () => {
  const p = parsePhrasePack("unstructured text", "knife");
  assert.ok(p.short.includes("knife"));
  assert.ok(p.polite.includes("knife"));
  assert.ok(p.detailed.includes("knife"));
  assert.ok(p.backup.includes("knife"));
  assert.deepEqual(p.followUps, []);
});

test("a private word stays on this device: the cloud writes around a blank and the word is put back here", () => {
  const r = phraseBuilderRequest("meera", "my daughter Meera", ["meera"]);
  assert.equal(r.word, "[word]");
  assert.equal(r.hidden, true);
  assert.doesNotMatch(r.prompt, /meera/i);
  const p = parsePhrasePack("SHORT: I want to call [word].\nPOLITE: Could you help me?\nBACKUP: The person I love.\nFOLLOWUPS: phone, [Word]", "meera", true);
  assert.equal(p.short, "I want to call meera.");
  assert.equal(p.polite, "Could you please help me with meera?"); // the model dropped the blank, so the local template is used
  assert.equal(p.backup, "The person I love.");
  assert.deepEqual(p.followUps, ["phone", "meera"]);
});

test("the prompt forbids invented facts, since the person speaks these sentences as their own", () => {
  assert.match(phraseBuilderRequest("aspirin", "for my head", []).prompt, /Do not invent events, people, symptoms, or medical details.*Never tell anyone to take a medicine/);
});
