// 100% on-device Emergency & Medical ID Card + SCA™ Partner Coaching + Conduction Number/OTP Hold.
// Zero personal or medical fields from this module are ever sent to any cloud model.

import tools from "../../shared/tools.json" with { type: "json" };

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const KEY = "wordbridge.emergency.v1";

export type EmergencyProfile = {
  name: string;
  allergies: string;
  medications: string;
  conditions: string;
  emergencyContact: string;
  bloodType: string;
  notes: string;
};

export const EMPTY_EMERGENCY_PROFILE: EmergencyProfile = {
  name: "",
  allergies: "",
  medications: "",
  conditions: "",
  emergencyContact: "",
  bloodType: "",
  notes: "",
};

export const SAMPLE_EMERGENCY_PROFILE: EmergencyProfile = {
  name: "Asha Rao",
  allergies: "Penicillin (severe swelling)",
  medications: "Aspirin 75mg, Metformin 500mg",
  conditions: "Post-stroke aphasia (Broca's)",
  emergencyContact: "Meera Rao, +91 98000 00000",
  bloodType: "O+",
  notes: "I understand more than I can say. Please ask yes/no questions.",
};

export const PARTNER_COACHING_RULES = tools.waysToHelp;

export const QUICK_RESPONSES = tools.answers;

const cleanField = (v: unknown, max = 180): string =>
  typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";

export function sanitizeEmergencyProfile(raw: unknown): EmergencyProfile {
  if (!raw || typeof raw !== "object") return { ...EMPTY_EMERGENCY_PROFILE };
  const o = raw as Record<string, unknown>;
  return {
    name: cleanField(o.name, 80),
    allergies: cleanField(o.allergies, 180),
    medications: cleanField(o.medications, 180),
    conditions: cleanField(o.conditions, 160),
    emergencyContact: cleanField(o.emergencyContact, 120),
    bloodType: cleanField(o.bloodType, 16),
    notes: cleanField(o.notes, 240),
  };
}

export function hasEmergencyData(p: EmergencyProfile): boolean {
  return Object.values(p).some((v) => v.trim().length > 0);
}

/** Local-only storage for Emergency & Medical ID (never transmitted to cloud). */
export class EmergencyStore {
  private store: Store;
  constructor(store: Store) { this.store = store; }
  get(): EmergencyProfile {
    try {
      const raw = this.store.getItem(KEY);
      return raw ? sanitizeEmergencyProfile(JSON.parse(raw)) : { ...EMPTY_EMERGENCY_PROFILE };
    } catch {
      return { ...EMPTY_EMERGENCY_PROFILE };
    }
  }
  save(profile: EmergencyProfile): EmergencyProfile {
    const clean = sanitizeEmergencyProfile(profile);
    try { this.store.setItem(KEY, JSON.stringify(clean)); } catch { /* private mode */ }
    return clean;
  }
  clear(): void {
    try { this.store.removeItem(KEY); } catch { /* private mode */ }
  }
}

/** Clear, deterministic spoken emergency message for loud TTS readout. */
export function formatEmergencySpeech(p: EmergencyProfile): string {
  const parts = [
    "Hello. I have aphasia, a language condition. I understand more than I can say. Please give me a moment and read my screen.",
  ];
  if (p.name) parts.push(`My name is ${p.name}.`);
  if (p.conditions) parts.push(`Medical condition: ${p.conditions}.`);
  if (p.allergies) parts.push(`Allergies: ${p.allergies}.`);
  if (p.medications) parts.push(`Medications: ${p.medications}.`);
  if (p.bloodType) parts.push(`Blood type: ${p.bloodType}.`);
  if (p.emergencyContact) parts.push(`Please contact ${p.emergencyContact}.`);
  if (p.notes) parts.push(p.notes);
  return parts.join(" ");
}

/**
 * Conduction aphasia helper: formats OTPs, phone numbers, dosages, or addresses
 * into spacious, visually chunked characters so the user never has to repeat from memory.
 */
export function formatSpacedCode(raw: string): string {
  const clean = raw.trim().replace(/\s+/g, " ");
  if (!clean) return "";
  // Pure digits (e.g., OTP or PIN): space every digit and group by 3
  if (/^\d{4,12}$/.test(clean)) {
    const groups: string[] = [];
    for (let i = 0; i < clean.length; i += 3) {
      groups.push(clean.slice(i, i + 3).split("").join(" "));
    }
    return groups.join("  ·  ");
  }
  return clean;
}

/** Digit-by-digit speech output so banking/pharmacy codes are spoken slowly and clearly. */
export function formatDigitSpeech(raw: string): string {
  const clean = raw.trim();
  if (!clean) return "";
  if (/^[\d\s\-+()]+$/.test(clean)) {
    return clean.replace(/[^\d]/g, "").split("").join(", ");
  }
  return clean;
}

const PHONE_SPAN = /\+?[0-9][0-9\s\-().]{4,}[0-9]/g;
const COMMON = new Set(tools.emergencyCommonWords);

/**
 * Private terms from Emergency ID that are also hidden before any cloud request, even if the person never added them to My words.
 * Names, contacts, medicines and allergies are hidden word by word, conditions only as a whole ("high blood pressure").
 * Blood type and "How to help me" are not covered. shortcut: the everyday words left visible are English only.
 */
export function emergencyPrivateTerms(p: EmergencyProfile): string[] {
  const out = new Set<string>();
  const addField = (raw: string, kind: "name" | "contact" | "words" | "whole") => {
    for (const part of raw.split(/[,;\n/]+/)) {
      const chunk = part.replace(/\s+/g, " ").trim();
      const words = chunk.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
      const telling = kind === "name" ? words : words.filter((w) => !COMMON.has(w));
      if (chunk.length < 2 || !telling.length) continue; // "None", "No known allergies"
      out.add(chunk);
      const plain = chunk.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
      if (plain.length >= 2) out.add(plain);
      // Two letters are enough in scripts such as Chinese, but not in "Jo" or "Li".
      if (kind !== "whole") for (const w of telling) if (!/\p{N}/u.test(w) && w.length >= (/^[a-z]+$/.test(w) ? 3 : 2)) out.add(w);
      if (kind === "name" || kind === "contact") for (const phone of chunk.match(PHONE_SPAN) ?? []) {
        const digits = phone.replace(/[^0-9]/g, "");
        out.add(phone);
        // The same number is often said without its country or area code.
        if (digits.length >= 10) out.add(digits.slice(-10)).add(digits.slice(-7));
      }
    }
  };
  addField(p.name, "name");
  addField(p.emergencyContact, "contact");
  addField(p.medications, "words");
  addField(p.allergies, "words");
  addField(p.conditions, "whole");
  return [...out];
}
