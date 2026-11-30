import { test } from "node:test";
import assert from "node:assert/strict";

const mem = new Map<string, string>();
(globalThis as any).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
const { getCloudMode, setCloudMode } = await import("./consent.ts");

test("a new person starts on Ask each time", () => { mem.clear(); assert.equal(getCloudMode(), "ask"); });
test("an earlier 'Cloud help on' becomes Always, and the old setting is left as it was", () => {
  mem.clear(); mem.set("wordbridge.cloudConsent", "true");
  assert.equal(getCloudMode(), "always");
  assert.equal(mem.get("wordbridge.cloudConsent"), "true");
});
test("an earlier 'Cloud help off' becomes Ask each time", () => { mem.clear(); mem.set("wordbridge.cloudConsent", "false"); assert.equal(getCloudMode(), "ask"); });
test("a chosen mode wins over the old setting; an unknown value falls back", () => {
  mem.clear(); mem.set("wordbridge.cloudConsent", "true"); setCloudMode("never");
  assert.equal(getCloudMode(), "never");
  mem.set("wordbridge.cloudMode", "sometimes");
  assert.equal(getCloudMode(), "always");
});
test("blocked storage reads as Ask each time and saving doesn't throw", () => {
  const saved = (globalThis as any).localStorage;
  (globalThis as any).localStorage = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } };
  try { assert.equal(getCloudMode(), "ask"); assert.doesNotThrow(() => setCloudMode("always")); }
  finally { (globalThis as any).localStorage = saved; }
});
