import test from "node:test";
import assert from "node:assert/strict";
import { BOARD_PACKS, getBoardPack, formatPainStatement } from "./board.ts";

test("BOARD_PACKS provides 5 offline packs with non-empty spoken phrases", () => {
  assert.equal(BOARD_PACKS.length, 5);
  for (const pack of BOARD_PACKS) {
    assert.ok(pack.tiles.length >= 6);
    for (const tile of pack.tiles) {
      assert.ok(tile.label.length > 0);
      assert.ok(tile.spoken.length > 0);
    }
  }
  assert.equal(getBoardPack("pharmacy").id, "pharmacy");
  assert.equal(getBoardPack("unknown").id, "core");
});

test("formatPainStatement formats clinician-ready sentences for pain levels and body areas", () => {
  assert.equal(formatPainStatement("none", "chest"), "I have no pain right now.");
  assert.equal(formatPainStatement("moderate", "chest"), "I have moderate pain in my chest.");
  assert.equal(formatPainStatement("severe", ""), "I have severe pain right now.");
  assert.equal(formatPainStatement("mild", "arm"), "I have mild pain in my arm or hand.");
  assert.equal(formatPainStatement("moderate", "leg"), "I have moderate pain in my leg or foot.");
});
