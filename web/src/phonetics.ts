/**
 * Exact Phonological Component Analysis (PCA), PanPhon-inspired articulatory similarity,
 * and deterministic disfluency/self-correction preprocessing for Wordbridge.
 *
 * Data source: CMU Pronouncing Dictionary (cmudict.dict, BSD) delta-compressed against
 * Open English WordNet (CC BY 4.0) in shared/phoneticsData.json (~82.6 KB, <0.01 ms lookup).
 */
import pauses from "../../shared/pause-rules.json" with { type: "json" };
import phoneticsRaw from "../../shared/phoneticsData.json" with { type: "json" };
import tools from "../../shared/tools.json" with { type: "json" };

type PhoneticsDelta = {
  version: string;
  syllables: Record<string, number[]>;
  firstPhoneme: Record<string, string[]>;
};

const PHONETICS = phoneticsRaw as PhoneticsDelta;

/** Heuristic English syllable count (fallback for OOV words not in CMUdict delta). */
export function heuristicWordSyllables(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!w) return 0;
  if (w.length <= 3) return 1;
  const cleaned = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "").replace(/^y/, "");
  const groups = cleaned.match(/[aeiouy]{1,2}/g);
  return Math.max(1, groups ? groups.length : 1);
}

/** Exact CMUdict syllable count(s) for a single word (supports homographs), falling back to heuristic. */
export function getWordSyllableCounts(word: string): number[] {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!w) return [0];
  const exact = PHONETICS.syllables[w];
  if (exact && exact.length) return exact;
  return [heuristicWordSyllables(w)];
}

/** Exact syllable count(s) for a phrase (sum across words, supporting homograph combinations). */
export function getPhraseSyllableCounts(phrase: string): number[] {
  const words = phrase.toLowerCase().replace(/[^a-z\s]/g, " ").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [0];
  let totals = [0];
  for (const w of words) {
    const counts = getWordSyllableCounts(w);
    const next = new Set<number>();
    for (const t of totals) {
      for (const c of counts) next.add(t + c);
    }
    totals = [...next].sort((a, b) => a - b);
  }
  return totals;
}

/** Default orthographic letter -> ARPAbet initial phoneme(s). */
const LETTER_TO_PHONEMES: Record<string, string[]> = tools.letterSounds;

/** Exact CMUdict initial ARPAbet phoneme(s) for a word, with rule-based digraph fallback for OOV words. */
export function getFirstPhonemes(word: string): string[] {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!w) return [];
  const exact = PHONETICS.firstPhoneme[w];
  if (exact && exact.length) return exact;
  if (w.startsWith("ph")) return ["F"];
  if (w.startsWith("kn") || w.startsWith("gn") || w.startsWith("pn")) return ["N"];
  if (w.startsWith("wr")) return ["R"];
  if (w.startsWith("ps")) return ["S"];
  if (w.startsWith("ch")) return ["CH"];
  if (w.startsWith("sh")) return ["SH"];
  if (w.startsWith("th")) return ["TH", "DH"];
  return LETTER_TO_PHONEMES[w[0]] ?? [];
}

/**
 * Phonological first-sound matching for PCA:
 * Returns true if the candidate starts with `letter` orthographically OR phonologically
 * (e.g., letter "f" matches "phone" & "pharmacy"; letter "n" matches "knife" & "knee"; "z" matches "xylophone").
 */
export function matchesFirstSound(word: string, letter: string): boolean {
  const l = letter.trim().toLowerCase();
  if (!l) return true;
  const w = word.trim().toLowerCase();
  if (!w) return false;
  if (w.startsWith(l)) return true;
  const targetPhonemes = new Set(LETTER_TO_PHONEMES[l[0]] ?? []);
  if (!targetPhonemes.size) return false;
  const firstWord = w.split(/\s+/)[0];
  return getFirstPhonemes(firstWord).some((p) => targetPhonemes.has(p));
}

/**
 * Compact PanPhon-inspired articulatory feature vectors for ARPAbet consonants/vowels:
 * [syllabic, sonorant, continuant, voice, labial, coronal, dorsal, nasal]
 * Enables smooth scoring of phonemic paraphasias (e.g., b/p, t/d, k/g, f/v, s/z).
 */
const ARTICULATORY: Record<string, readonly number[]> = {
  P: [0, 0, 0, 0, 1, 0, 0, 0], B: [0, 0, 0, 1, 1, 0, 0, 0],
  T: [0, 0, 0, 0, 0, 1, 0, 0], D: [0, 0, 0, 1, 0, 1, 0, 0],
  K: [0, 0, 0, 0, 0, 0, 1, 0], G: [0, 0, 0, 1, 0, 0, 1, 0],
  F: [0, 0, 1, 0, 1, 0, 0, 0], V: [0, 0, 1, 1, 1, 0, 0, 0],
  TH: [0, 0, 1, 0, 0, 1, 0, 0], DH: [0, 0, 1, 1, 0, 1, 0, 0],
  S: [0, 0, 1, 0, 0, 1, 0, 0], Z: [0, 0, 1, 1, 0, 1, 0, 0],
  SH: [0, 0, 1, 0, 0, 1, 1, 0], ZH: [0, 0, 1, 1, 0, 1, 1, 0],
  CH: [0, 0, 0, 0, 0, 1, 1, 0], JH: [0, 0, 0, 1, 0, 1, 1, 0],
  HH: [0, 0, 1, 0, 0, 0, 0, 0],
  M: [0, 1, 0, 1, 1, 0, 0, 1], N: [0, 1, 0, 1, 0, 1, 0, 1], NG: [0, 1, 0, 1, 0, 0, 1, 1],
  L: [0, 1, 1, 1, 0, 1, 0, 0], R: [0, 1, 1, 1, 0, 1, 0, 0],
  W: [0, 1, 1, 1, 1, 0, 1, 0], Y: [0, 1, 1, 1, 0, 1, 1, 0],
};

function phonemeSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  const va = ARTICULATORY[a];
  const vb = ARTICULATORY[b];
  if (!va && !vb) return 0.75; // both vowels
  if (!va || !vb) return 0.1;  // consonant vs vowel
  let diff = 0;
  for (let i = 0; i < va.length; i++) diff += Math.abs(va[i] - vb[i]);
  return 1 - diff / va.length;
}

/** Character-trigram Jaccard + initial-phoneme articulatory similarity in [0, 1]. */
export function phoneticFuzzySimilarity(a: string, b: string): number {
  const wa = a.toLowerCase().replace(/[^a-z]/g, "");
  const wb = b.toLowerCase().replace(/[^a-z]/g, "");
  if (!wa || !wb) return 0;
  if (wa === wb) return 1;

  const trigrams = (s: string) => {
    const p = `_${s}_`;
    const out = new Set<string>();
    for (let i = 0; i <= p.length - 3; i++) out.add(p.slice(i, i + 3));
    return out;
  };
  const ta = trigrams(wa);
  const tb = trigrams(wb);
  let inter = 0;
  for (const g of ta) if (tb.has(g)) inter++;
  const trigramSim = ta.size + tb.size > 0 ? inter / (ta.size + tb.size - inter) : 0;

  const pa = getFirstPhonemes(wa);
  const pb = getFirstPhonemes(wb);
  let bestPhon = 0;
  for (const x of pa) {
    for (const y of pb) {
      const s = phonemeSimilarity(x, y);
      if (s > bestPhon) bestPhon = s;
    }
  }
  return Number((0.7 * trigramSim + 0.3 * bestPhon).toFixed(4));
}

export type CleanedCue = {
  cleaned: string;
  removedFillers: boolean;
  resolvedRepair: boolean;
};

const PAUSE_RULES = pauses.rules.map(([find, put]) => [new RegExp(find, "giu"), put] as const);

/** The cue without "...", filler words, restarts and repeats. The iPhone and Android apps run the same rules. */
export const withoutPauses = (text: string): string => PAUSE_RULES.reduce((t, [re, by]) => t.replace(re, by), text);

/**
 * Deterministic speech disfluency & self-correction cleaner ([reparandum + {interregnum} repair]):
 * - Strips pauses, fillers, restarts and repeats (withoutPauses).
 * - Resolves explicit self-correction interregnums ("knife, no wait, spoon" -> "spoon";
 *   "Tuesday, I mean Friday" -> "Friday") while preserving short telegraphic cues and
 *   valid semantic exclusions ("not a chair", "it actually flies").
 */
export function cleanDisfluentCue(raw: string): CleanedCue {
  const original = raw.trim();
  if (!original) return { cleaned: "", removedFillers: false, resolvedRepair: false };

  let text = withoutPauses(original);
  const removedFillers = PAUSE_RULES.slice(1, 3).some(([re]) => original.search(re) >= 0);

  // Explicit multi-word self-correction interregnums:
  //    Drop the preceding reparandum token/phrase before "no wait", "I mean", "sorry I mean", "scratch that"
  let resolvedRepair = false;
  const repairRe = /\b(?:[a-z']+(?:\s+[a-z']+)?)\s*[,;…-]*\s*\b(?:no\s+wait|sorry\s*,?\s*i\s+mean|wait\s*,?\s*no|scratch\s+that|make\s+that|i\s+mean)\b[,;…:\s-]*/i;
  if (repairRe.test(text)) {
    const candidate = text.replace(repairRe, "").replace(/\s+/g, " ").trim();
    // Guardrail: never collapse the entire cue to empty
    if (candidate.length >= 2) {
      text = candidate;
      resolvedRepair = true;
    }
  }

  return {
    cleaned: text || original,
    removedFillers,
    resolvedRepair,
  };
}
