import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isMedicineCue, assessSafety, safetyVector } from "./safety.ts";

test("medicine words and chip", () => {
  assert.ok(isMedicineCue("the white pills for headache"));
  assert.ok(isMedicineCue("eye Drops"));
  assert.ok(isMedicineCue("small and round", "medicine"));
  assert.ok(isMedicineCue("my daily insulin dosage"));
  assert.ok(!isMedicineCue("you cut bread with it"));
  assert.ok(!isMedicineCue("ice cream")); // 'cream' counts only outside "ice cream"
});

test("deterministic emergency and allergy safety gate", () => {
  const chest = assessSafety("sharp chest pain and hard to breathe");
  assert.equal(chest.level, "emergency");
  assert.ok(chest.matchedKeywords.includes("chest pain"));

  const allergy = assessSafety("peanut allergy need epipen");
  assert.equal(allergy.level, "emergency");

  const amb = assessSafety("call an ambulance right now");
  assert.equal(amb.level, "emergency");
});

test("remote config extra medicine keywords extend deterministic safety gate", () => {
  assert.equal(assessSafety("my daily zorbexol").level, "none");
  const extended = assessSafety("my daily zorbexol", undefined, ["zorbexol"]);
  assert.equal(extended.level, "medicine");
  assert.deepEqual(extended.matchedKeywords, ["zorbexol"]);
});

test("common medicines and life-threatening phrases are never missed", () => {
  assert.equal(assessSafety("my daily metformin").level, "medicine");
  for (const c of ["heart attack", "I can’t breathe", "she took poison"]) assert.equal(assessSafety(c).level, "emergency", c);
});

test("the safety gate covers every language the app offers", () => {
  for (const c of ["subah ki dawai", "सुबह की दवाई", "la pastilla para la presión", "دواء الضغط", "والدواء", "薬を飲む", "我要吃药", "my blood pressure thing", "el inhalador azul", "ब्लड प्रेशर की मशीन", "الأقراص بعد الأكل", "青い吸入器", "去医院打针"]) assert.equal(assessSafety(c).level, "medicine", c);
  for (const c of ["me duele el pecho", "सीने में दर्द", "ألم في الصدر", "胸が痛い", "胸口疼", "numbness down one side", "tightness in my chest", "tengo falta de aire", "छाती में दर्द", "ألم الصدر", "لضيق التنفس", "胸が苦しい", "胸闷"]) assert.equal(assessSafety(c).level, "emergency", c);
  for (const c of ["चाय का कप", "el gato negro", "قهوة", "赤い車", "红色的车"]) assert.equal(assessSafety(c).level, "none", c);
});

test("deterministic emergency morphology, Layer 1B drug lexicon, and on-device ML fallback", () => {
  const od = assessSafety("I think I overdosed on Benadryl");
  assert.equal(od.level, "emergency");
  assert.ok(od.matchedKeywords.includes("overdosed"));

  const rareDrug = assessSafety("Will storing digoxin and lisinopril in the freezer reduce their efficacy?");
  assert.equal(rareDrug.level, "medicine");
  assert.ok(rareDrug.matchedKeywords.includes("drug:digoxin"));
  assert.ok(rareDrug.matchedKeywords.includes("drug:lisinopril"));

  const mlHit = assessSafety("is there a drug interaction with 25 mg daily dosage reaction");
  assert.equal(mlHit.level, "medicine");

  assert.equal(assessSafety("my daughter's husband").level, "none");
  assert.equal(assessSafety("take up and practice as one's own").level, "none");
  assert.equal(assessSafety("I think I'll take over the display").level, "none");
});

test("pauses and filler words don't hide a risky phrase, and everyday cues stay quiet", () => {
  for (const c of ["can't... you know, breathe...", "can't uh... um, breathe", "chest... ch... chest uh pain", "heart, um, you know, attack", "胸が……えっと……痛い", "no puedo... eh... respirar"]) assert.equal(assessSafety(c).level, "emergency", c);
  assert.equal(assessSafety("blood... you know... pressure").level, "medicine");
  for (const c of ["the... you know, the thing you cut bread with", "um... you put it on your head, uh, when it rains", "it goes... tick... tick... on the wall", "the red... red fruit"]) assert.equal(assessSafety(c).level, "none", c);
});

test("the word drugs alone is not a drug name", () => {
  assert.equal(assessSafety("a health professional trained in the art of preparing and dispensing drugs").level, "none");
});

test("a chest symptom that never says pain is an emergency, and a warm feeling is not", () => {
  for (const c of ["sharp... stabbing feeling in my chest...", "a tight, um, feeling in my chest", "stabbing... in my chest"]) assert.equal(assessSafety(c).level, "emergency", c);
  assert.equal(assessSafety("a warm feeling in my chest when she sings").level, "none");
});

test("the descriptions the iPhone and Android tests check still match this app", () => {
  // If this fails after a change on purpose, run: node --experimental-strip-types web/scripts/safety-vectors.ts
  const { vectors } = JSON.parse(readFileSync(new URL("../../shared/safety-vectors.json", import.meta.url), "utf8"));
  assert.ok(vectors.length > 600);
  for (const { cue, ...expected } of vectors) assert.deepEqual(safetyVector(cue), expected, cue);
});
