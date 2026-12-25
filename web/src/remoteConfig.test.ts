import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_RUNTIME_CONFIG, parseKeywordList, parseRuntimeConfig } from "./remoteConfig.ts";

test("parseKeywordList splits, trims, lowercases, and filters noise", () => {
  assert.deepEqual(parseKeywordList(" Insulin, epi-pen ; , a , antibiotic\n"), ["insulin", "epi-pen", "antibiotic"]);
});

test("parseRuntimeConfig validates model name and timeout bounds", () => {
  const valid = parseRuntimeConfig({
    cloudModel: "gemini-3.5-flash",
    extraMedicineKeywords: "statin, inhaler",
    demoBannerEnabled: false,
    cloudTimeoutMs: 20_000,
    retryDelayMs: 3_000,
  });
  assert.equal(valid.cloudModel, "gemini-3.5-flash");
  assert.deepEqual(valid.extraMedicineKeywords, ["statin", "inhaler"]);
  assert.equal(valid.demoBannerEnabled, false);
  assert.equal(valid.cloudTimeoutMs, 20_000);
  assert.equal(valid.retryDelayMs, 3_000);

  const invalid = parseRuntimeConfig({
    cloudModel: "bad model name!",
    cloudTimeoutMs: 100,
    retryDelayMs: 999_999,
  });
  assert.equal(invalid.cloudModel, DEFAULT_RUNTIME_CONFIG.cloudModel);
  assert.equal(invalid.cloudTimeoutMs, DEFAULT_RUNTIME_CONFIG.cloudTimeoutMs);
  assert.equal(invalid.retryDelayMs, DEFAULT_RUNTIME_CONFIG.retryDelayMs);
});
