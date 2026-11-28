import { test } from "node:test";
import assert from "node:assert/strict";
import { ask, askCloudWithRetry } from "./ai.ts";

test("ask parses and reports source and time", async () => {
  let t = 0;
  const g = await ask({ generateContent: async () => ({ response: { text: () => "1. Knife\nfork", inferenceSource: "on_device" } }) }, "p", () => (t += 900));
  assert.deepEqual(g, { cands: ["knife", "fork"], source: "on_device", ms: 900 });
});
test("missing inferenceSource reports in_cloud", async () =>
  assert.equal((await ask({ generateContent: async () => ({ response: { text: () => "knife" } }) }, "p")).source, "in_cloud"));
test("429 retries once after 5 s then throws busy", async () => {
  const waits: number[] = [];
  await assert.rejects(askCloudWithRetry("p", async (ms) => { waits.push(ms); }, async () => { throw new Error("[429] quota"); }), /busy/);
  assert.deepEqual(waits, [5000]);
});
test("non-429 errors are not retried", async () => {
  const waits: number[] = [];
  await assert.rejects(askCloudWithRetry("p", async (ms) => { waits.push(ms); }, async () => { throw new Error("offline"); }), /offline/);
  assert.deepEqual(waits, []);
});
