import { test } from "node:test";
import assert from "node:assert/strict";
import { summarize } from "./eval.ts";

test("summarize counts hits, median and sources", () =>
  assert.deepEqual(
    summarize([
      { id: 1, cands: ["knife"], hit: true, ms: 900, source: "on_device" },
      { id: 2, cands: ["fork"], hit: true, ms: 3000, source: "on_device" },
      { id: 3, cands: [], hit: false, ms: 1000, source: "error" },
    ]),
    { hits: 2, n: 3, top5: 2 / 3, medianMs: 1000, sources: { on_device: 2, error: 1 } },
  ));
test("summarize of nothing", () => assert.deepEqual(summarize([]), { hits: 0, n: 0, top5: 0, medianMs: 0, sources: {} }));
