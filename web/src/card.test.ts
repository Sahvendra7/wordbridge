import { test } from "node:test";
import assert from "node:assert/strict";
import { buildCommunicationCard, formatCardMarkdown, formatCardPlainText, formatCardJSON, parseCardImportJSON, SAMPLE_CARD_ENTRIES, SAMPLE_CAREGIVER_NOTE } from "./card.ts";

test("buildCommunicationCard combines saved words, metadata, and caregiver note", () => {
  const card = buildCommunicationCard(
    ["kettle", "paracetamol"],
    {
      kettle: { category: "thing", cue: "boils water for tea", phrases: ["Could you put the kettle on?"] },
      paracetamol: { category: "medicine", cue: "white pills for fever" },
    },
    "Please give me a moment to find words.",
    "2026-12-24",
  );
  assert.equal(card.generatedAt, "2026-12-24");
  assert.equal(card.caregiverNote, "Please give me a moment to find words.");
  assert.equal(card.entries.length, 2);
  assert.deepEqual(card.entries[0].phrases, ["Could you put the kettle on?"]);

  const md = formatCardMarkdown(card);
  assert.ok(md.includes("# Personal Communication Card"));
  assert.ok(md.includes("**kettle** (thing)"));
  assert.ok(md.includes("Could you put the kettle on?"));
  assert.ok(md.includes("Please give me a moment to find words."));

  const txt = formatCardPlainText(card);
  assert.ok(txt.includes("How to help me: Please give me a moment to find words."));
  assert.ok(txt.includes("paracetamol (medicine)"));

  const parsed = JSON.parse(formatCardJSON(card));
  assert.equal(parsed.localOnly, true);
  assert.equal(parsed.entries.length, 2);
});

test("SAMPLE_CARD_ENTRIES builds a ready-to-print local sample card", () => {
  const words = SAMPLE_CARD_ENTRIES.map((e) => e.word);
  const meta = Object.fromEntries(SAMPLE_CARD_ENTRIES.map((e) => [e.word, e.meta]));
  const card = buildCommunicationCard(words, meta, SAMPLE_CAREGIVER_NOTE, "2026-12-24");
  assert.equal(card.entries.length, 3);
  assert.ok(card.entries.every((e) => e.phrases.length >= 1 && Boolean(e.cue)));
  assert.ok(formatCardMarkdown(card).includes("paracetamol"));
});

test("parseCardImportJSON round-trips exported JSON and rejects malformed payloads", () => {
  const words = SAMPLE_CARD_ENTRIES.map((e) => e.word);
  const meta = Object.fromEntries(SAMPLE_CARD_ENTRIES.map((e) => [e.word, e.meta]));
  const raw = formatCardJSON(buildCommunicationCard(words, meta, SAMPLE_CAREGIVER_NOTE, "2026-12-24"));
  const imported = parseCardImportJSON(raw);
  assert.equal(imported.entries.length, 3);
  assert.equal(imported.caregiverNote, SAMPLE_CAREGIVER_NOTE);
  assert.equal(imported.entries[1].word, "paracetamol");
  assert.equal(imported.entries[1].meta.category, "medicine");
  assert.throws(() => parseCardImportJSON(`{"notEntries": true}`), /Invalid Communication Card JSON/);
});
