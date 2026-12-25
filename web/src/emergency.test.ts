import { test } from "node:test";
import assert from "node:assert/strict";
import {
  EmergencyStore,
  EMPTY_EMERGENCY_PROFILE,
  SAMPLE_EMERGENCY_PROFILE,
  PARTNER_COACHING_RULES,
  QUICK_RESPONSES,
  emergencyPrivateTerms,
  sanitizeEmergencyProfile,
  hasEmergencyData,
  formatEmergencySpeech,
  formatSpacedCode,
  formatDigitSpeech,
} from "./emergency.ts";

function memStore() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

test("EmergencyStore saves, sanitizes, and clears locally without throwing", () => {
  const store = new EmergencyStore(memStore());
  assert.equal(hasEmergencyData(store.get()), false);
  store.save({ ...SAMPLE_EMERGENCY_PROFILE, name: "  Asha   Rao  " });
  const loaded = store.get();
  assert.equal(loaded.name, "Asha Rao");
  assert.equal(hasEmergencyData(loaded), true);
  store.clear();
  assert.deepEqual(store.get(), EMPTY_EMERGENCY_PROFILE);
});

test("sanitizeEmergencyProfile handles malformed input and enforces length caps", () => {
  const clean = sanitizeEmergencyProfile({ name: "A".repeat(200), allergies: 123, bloodType: "  AB+  " });
  assert.equal(clean.name.length, 80);
  assert.equal(clean.allergies, "");
  assert.equal(clean.bloodType, "AB+");
});

test("formatEmergencySpeech builds clear spoken readout with filled medical fields", () => {
  const base = formatEmergencySpeech(EMPTY_EMERGENCY_PROFILE);
  assert.ok(base.includes("I have aphasia"));
  assert.ok(!base.includes("Allergies:"));

  const full = formatEmergencySpeech(SAMPLE_EMERGENCY_PROFILE);
  assert.ok(full.includes("Asha Rao"));
  assert.ok(full.includes("Allergies: Penicillin"));
  assert.ok(full.includes("Please contact Meera Rao"));
});

test("SCA partner coaching rules and Yes/No/Unsure quick responses are complete", () => {
  assert.equal(PARTNER_COACHING_RULES.length, 3);
  assert.deepEqual(QUICK_RESPONSES.map((r) => r.id), ["yes", "no", "unsure"]);
});

test("formatSpacedCode and formatDigitSpeech chunk OTPs and numbers for Conduction aphasia", () => {
  assert.equal(formatSpacedCode("482910"), "4 8 2  ·  9 1 0");
  assert.equal(formatSpacedCode("24 Main St"), "24 Main St");
  assert.equal(formatDigitSpeech("482910"), "4, 8, 2, 9, 1, 0");
  assert.equal(formatDigitSpeech("+91 980-12"), "9, 1, 9, 8, 0, 1, 2");
  assert.equal(formatDigitSpeech("24 Main St"), "24 Main St");
});

test("EmergencyStore degrades gracefully when storage throws (private browsing)", () => {
  const broken = {
    getItem: () => { throw new Error("blocked"); },
    setItem: () => { throw new Error("blocked"); },
    removeItem: () => { throw new Error("blocked"); },
  };
  const store = new EmergencyStore(broken);
  assert.deepEqual(store.get(), EMPTY_EMERGENCY_PROFILE);
  assert.equal(store.save(SAMPLE_EMERGENCY_PROFILE).bloodType, "O+");
  assert.doesNotThrow(() => store.clear());
});

test("emergencyPrivateTerms extracts names, contacts, medicines, and allergies for cloud redaction", () => {
  const terms = emergencyPrivateTerms(SAMPLE_EMERGENCY_PROFILE);
  for (const expected of ["Asha Rao", "asha", "rao", "meera", "Meera Rao", "+91 98000 00000", "aspirin", "metformin", "penicillin"]) {
    assert.ok(terms.includes(expected), `expected ${expected} in ${JSON.stringify(terms)}`);
  }
  const uncommaed = emergencyPrivateTerms({ ...EMPTY_EMERGENCY_PROFILE, emergencyContact: "Meera Rao (daughter) 555-0199" });
  assert.ok(uncommaed.includes("555-0199"), `expected standalone phone in ${JSON.stringify(uncommaed)}`);
  assert.deepEqual(emergencyPrivateTerms(EMPTY_EMERGENCY_PROFILE), []);
});
