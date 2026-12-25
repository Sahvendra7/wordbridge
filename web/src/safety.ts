import type { Category } from "./prompt.ts";
import { scoreMultilingual, scoreSafetyML } from "./safetyMl.ts";
import { wholeWord } from "./mywords.ts";
import { withoutPauses } from "./phonetics.ts";
import terms from "../../shared/safety-terms.json" with { type: "json" };
import drugLexiconData from "../../shared/drugLexicon.json" with { type: "json" };

export const MEDICINE_WORDS: string[] = terms.medicine;
export const EMERGENCY_WORDS: string[] = terms.emergency;

const DRUG_LEXICON = new Set<string>((drugLexiconData as { drugs: string[] }).drugs);

export type SafetyLevel = "none" | "medicine" | "emergency";
export type SafetyAssessment = {
  level: SafetyLevel;
  warning: string;
  matchedKeywords: string[];
  mlScore?: number;
};

export const SAFETY_COPY = {
  medicine: "Check with your doctor or pharmacist",
  // The classifier can tell that a description sounds medical, not how urgent it is, so this note covers both.
  health: "If this is happening to you now, call emergency services. Otherwise, check with your doctor or pharmacist.",
  emergency: "If this is a medical emergency or severe allergic reaction, call emergency services right away.",
};

function matchKeywords(texts: string[], words: string[]): string[] {
  return words.map((w) => w.trim().toLowerCase()).filter((w) => {
    const src = /^\d+$/.test(w) ? `(?<!\\d)${w}(?!\\d)` : wholeWord(w);
    if (!src) return false;
    const re = new RegExp(src, "iu");
    return texts.some((t) => re.test(t));
  });
}

function matchDrugLexicon(text: string): string[] {
  const tokens = text.match(/[a-z]{5,28}/g);
  if (!tokens) return [];
  const hits: string[] = [];
  for (const tok of tokens) {
    if (DRUG_LEXICON.has(tok) && !hits.includes(tok)) {
      hits.push(tok);
    }
  }
  return hits;
}

/**
 * Layered offline hybrid safety gate (0 network calls, <0.05 ms/cue):
 *   Layer 1A (Deterministic Keywords): emergency & core medicine words + Remote Config extensions.
 *   Layer 1B (Deterministic Drug Lexicon): homonym-filtered generic/common drugs (CC BY 4.0 / INN)
 *     for exact O(tokens) rare-drug detection (e.g., digoxin, lisinopril, carvedilol).
 *   Layer 2 (On-device ML): calibrated char+word TF-IDF Logistic Regression (offline)
 *     for unseen layperson drug-interaction phrasing, misspellings, and dosage cues.
 *   Layer 3 (On-device ML, six languages): spoken descriptions that never name the medicine or emergency.
 */
export function assessSafety(
  cue: string,
  category?: Category,
  extraMedicineWords: string[] = [],
  opts: { useMl?: boolean } = {},
): SafetyAssessment {
  const text = cue.normalize("NFC").toLowerCase().replace(/’/g, "'").replace(/\bice cream\b/g, "");
  // Words are looked for with and without the pauses, so cleaning can add a warning but never take one away.
  const smooth = withoutPauses(text), texts = smooth === text ? [text] : [text, smooth];
  const emergencyHits = matchKeywords(texts, EMERGENCY_WORDS);
  if (emergencyHits.length) {
    return { level: "emergency", warning: SAFETY_COPY.emergency, matchedKeywords: emergencyHits };
  }
  const medHits = matchKeywords(texts, [...MEDICINE_WORDS, ...extraMedicineWords]);
  if (category === "medicine" || medHits.length) {
    return {
      level: "medicine",
      warning: SAFETY_COPY.medicine,
      matchedKeywords: category === "medicine" && !medHits.length ? ["category:medicine"] : medHits,
    };
  }
  const drugHits = matchDrugLexicon(texts.join(" "));
  if (drugHits.length) {
    return {
      level: "medicine",
      warning: SAFETY_COPY.medicine,
      matchedKeywords: drugHits.map((d) => `drug:${d}`),
    };
  }
  if (opts.useMl !== false) {
    const ml = scoreSafetyML(smooth); // English, from written medical questions
    if (ml.triggered) {
      return {
        level: "medicine",
        warning: SAFETY_COPY.medicine,
        matchedKeywords: ["ml:safety-ml-v3"],
        mlScore: ml.probability,
      };
    }
    if (scoreMultilingual(smooth) > 0) {
      return { level: "medicine", warning: SAFETY_COPY.health, matchedKeywords: ["ml:safety-ml-v4"] };
    }
    return { level: "none", warning: "", matchedKeywords: [], mlScore: ml.probability };
  }
  return { level: "none", warning: "", matchedKeywords: [] };
}

/** Backward-compatible check: true when a cue triggers either medicine or emergency safety warnings. */
export function isMedicineCue(cue: string, category?: Category, extraMedicineWords: string[] = []): boolean {
  return assessSafety(cue, category, extraMedicineWords).level !== "none";
}

/** Which note a description gets, with both model scores: what the iPhone and Android tests compare against. */
export function safetyVector(cue: string) {
  const { warning } = assessSafety(cue);
  const note = Object.entries(SAFETY_COPY).find(([, copy]) => copy === warning)?.[0] ?? "none";
  const multilingual = scoreMultilingual(cue);
  return { note, english: scoreSafetyML(cue).probability, multilingual: Number.isFinite(multilingual) ? Number(multilingual.toFixed(5)) : null };
}
