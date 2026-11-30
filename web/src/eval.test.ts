import { test } from "node:test";
import assert from "node:assert/strict";
import { summarize, runEval, type EvalIO } from "./eval.ts";

// Stub models for the "escalate" path: the device answers from a table, the cloud records every prompt it gets.
function stubIO(device: Record<string, string[] | Error>, cloud: string[]) {
  const prompts: string[] = [];
  const io: EvalIO = {
    device: async (p) => { const a = Object.entries(device).find(([k]) => p.includes(k))![1]; if (a instanceof Error) throw a; return { cands: a, source: "on_device", ms: 500 }; },
    cloud: async (p) => { prompts.push(p); return { cands: cloud, source: "in_cloud", ms: 1500 }; },
  };
  return { io, prompts };
}
const cue = (id: number, text: string, accept: string[]) => ({ id, cue: text, accept });

test("escalate: a device hit never calls the cloud", async () => {
  const { io, prompts } = stubIO({ bread: ["knife", "fork"] }, ["spoon"]);
  const rows = await runEval("escalate", [cue(1, "cut bread", ["knife"])], "{cue}", () => {}, 0, io);
  assert.equal(prompts.length, 0);
  assert.deepEqual(rows[0], { id: 1, cands: ["knife", "fork"], hit: true, ms: 500, source: "on_device" });
});

test("escalate: a device miss asks the cloud once with the rejected words, like Not it", async () => {
  const { io, prompts } = stubIO({ bread: ["fork", "plate"] }, ["fork", "knife"]);
  const rows = await runEval("escalate", [cue(1, "cut bread", ["knife"])], "{cue}", () => {}, 0, io);
  assert.equal(prompts.length, 1);
  assert.match(prompts[0], /They already rejected: fork, plate\./);
  assert.deepEqual(rows[0], { id: 1, cands: ["knife"], hit: true, ms: 2000, source: "in_cloud" });
});

test("escalate: a device error counts as a miss and escalates with nothing rejected", async () => {
  const { io, prompts } = stubIO({ bread: new Error("unavailable") }, ["spoon"]);
  const rows = await runEval("escalate", [cue(1, "cut bread", ["knife"])], "{cue}", () => {}, 0, io);
  assert.deepEqual(prompts, ["cut bread"]);
  assert.deepEqual(rows[0], { id: 1, cands: ["spoon"], hit: false, ms: 1500, source: "in_cloud" });
});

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
