import test from "node:test";
import assert from "node:assert/strict";
import { isNoveltyVoice, listCleanVoices, pickBestVoice, type VoiceLike } from "./voice.ts";

test("isNoveltyVoice flags macOS novelty and eSpeak voices", () => {
  assert.equal(isNoveltyVoice("Albert"), true);
  assert.equal(isNoveltyVoice("Bahh"), true);
  assert.equal(isNoveltyVoice("Bad News"), true);
  assert.equal(isNoveltyVoice("Zarvox"), true);
  assert.equal(isNoveltyVoice("Eddy (English (US))"), true);
  assert.equal(isNoveltyVoice("eSpeak-ng English"), true);
  assert.equal(isNoveltyVoice("Samantha"), false);
  assert.equal(isNoveltyVoice("Google US English"), false);
  assert.equal(isNoveltyVoice("Ava (Enhanced)"), false);
});

test("pickBestVoice skips Albert/Bahh and prefers natural English voices", () => {
  const voices: VoiceLike[] = [
    { name: "Albert", lang: "en-US", default: true },
    { name: "Bad News", lang: "en-US" },
    { name: "Bahh", lang: "en-US" },
    { name: "Samantha", lang: "en-US", localService: true },
    { name: "Google US English", lang: "en-US", localService: false },
  ];
  const best = pickBestVoice(voices, "en-US");
  assert.equal(best?.name, "Google US English");
});

test("pickBestVoice prefers matching language voice for Hindi and honors explicit preference", () => {
  const voices: VoiceLike[] = [
    { name: "Albert", lang: "en-US" },
    { name: "Samantha", lang: "en-US" },
    { name: "Lekha", lang: "hi-IN" },
    { name: "Google हिन्दी", lang: "hi-IN" },
  ];
  const hi = pickBestVoice(voices, "hi-IN");
  assert.equal(hi?.lang, "hi-IN");
  const explicit = pickBestVoice(voices, "hi-IN", "Samantha");
  assert.equal(explicit?.name, "Samantha");
});

test("listCleanVoices removes all novelty voices", () => {
  const voices: VoiceLike[] = [
    { name: "Albert", lang: "en-US" },
    { name: "Bells", lang: "en-US" },
    { name: "Samantha", lang: "en-US" },
    { name: "Daniel", lang: "en-GB" },
  ];
  const clean = listCleanVoices(voices, "en-US");
  assert.deepEqual(clean.map((v) => v.name), ["Samantha", "Daniel"]);
});

test("pickBestVoice falls back to a local voice when offline even if preferred voice is network-only", () => {
  const voices: VoiceLike[] = [
    { name: "Google US English", lang: "en-US", localService: false },
    { name: "Samantha", lang: "en-US", localService: true },
  ];
  const online = pickBestVoice(voices, "en-US", "Google US English", false);
  assert.equal(online?.name, "Google US English");
  const offline = pickBestVoice(voices, "en-US", "Google US English", true);
  assert.equal(offline?.name, "Samantha");
});
