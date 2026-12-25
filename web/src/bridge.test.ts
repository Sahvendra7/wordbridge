import test from "node:test";
import assert from "node:assert/strict";
import { DECK, deck } from "./bridge.ts";

test("planks are evenly spread, highest in the middle and level there", () => {
  const p = deck(5).planks;
  assert.deepEqual(p.map((x) => Math.round(x.x)), [96, 168, 240, 312, 384]);
  assert.equal(Math.min(...p.map((x) => x.y)), p[2].y);
  assert.ok(Math.abs(p[2].angle) < 0.001 && p[0].angle < 0 && p[4].angle > 0);
});

test("the deck meets both banks however many planks it has, and one plank lies flat", () => {
  for (const n of [1, 2, 3, 5, 8]) {
    const { planks, joints } = deck(n);
    assert.equal(planks.length, n);
    assert.deepEqual(joints[0], { x: DECK.left, y: DECK.y });
    assert.ok(Math.abs(joints[n].x - DECK.right) < 0.01 && Math.abs(joints[n].y - DECK.y) < 0.01);
  }
  assert.equal(deck(1).planks[0].y, DECK.y);
});

test("the plank that carries a word is longer and stays in the middle", () => {
  const p = deck(5, 2).planks;
  assert.ok(p[2].width > 2 * p[1].width);
  assert.ok(Math.abs(p[2].x - (DECK.left + DECK.right) / 2) < 0.01);
});
