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

import { debugTokenSetting, isLocalDevHost } from "./ai.ts";
test("debug token setting: 'true' asks the SDK to generate one; empty means none", () => {
  assert.equal(debugTokenSetting("true"), true);
  assert.equal(debugTokenSetting("1b2c3d4e-0000-4000-8000-000000000000"), "1b2c3d4e-0000-4000-8000-000000000000");
  assert.equal(debugTokenSetting(""), undefined);
  assert.equal(debugTokenSetting(undefined), undefined);
  assert.equal(debugTokenSetting("  "), undefined);
});
test("debug tokens are only honoured on local dev hosts", () => {
  assert.ok(isLocalDevHost("localhost"));
  assert.ok(isLocalDevHost("127.0.0.1"));
  assert.ok(!isLocalDevHost("wordbridge-hybrid-cxeg.web.app"));
});
test("a 429 retry is dropped when the lookup is no longer wanted", async () => {
  let calls = 0;
  await assert.rejects(askCloudWithRetry("p", async () => {}, async () => { calls++; throw new Error("[429] quota"); }, () => false), /canceled/);
  assert.equal(calls, 1);
});
