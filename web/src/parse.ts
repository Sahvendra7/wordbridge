import type { Category, SyllableHint } from "./prompt.ts";
import { getPhraseSyllableCounts, matchesFirstSound } from "./phonetics.ts";

/** Model text → up to 5 clean, unique, lower-case candidates, stripped of numbering, bullets, markdown, and trailing prose. */
export function parseCandidates(text: string): string[] {
  const out = text
    .split("\n")
    .map((l) =>
      l
        .replace(/^\s*(?:[-*•]+|\d+[.):])\s*/, "")
        .replace(/[*_`~]+/g, "")
        .replace(/\s+(?:—|–|-|:)\s+.+$/, "")
        .replace(/^["'“”‘’]+|[."'“”‘’]+$/g, "")
        .trim()
        .toLowerCase()
    )
    .filter((l) => Boolean(l) && !/^(here are|sure|certainly|possible words|suggestions|candidates)\b/.test(l));
  return [...new Set(out)].slice(0, 5);
}

export function isHit(cands: string[], accept: string[]): boolean {
  return cands.some((c) => accept.some((a) => c === a.toLowerCase() || c.split(/[\s,/]+/).includes(a.toLowerCase())));
}

/** Exact CMUdict-backed English syllable-beat counter (with deterministic fallback for OOV words). */
export function estimateSyllables(phrase: string): number {
  const counts = getPhraseSyllableCounts(phrase);
  return counts[0] ?? 0;
}

export type VerifiedCandidate = {
  word: string;
  matchesLetter: boolean;
  matchesSyllables: boolean;
  syllableCount: number;
};

export type ConstraintCheck = {
  items: VerifiedCandidate[];
  cands: string[];
  letterViolations: number;
  syllableViolations: number;
  note: string;
};

/**
 * Deterministic hard-constraint verifier ("AI suggests, code enforces"):
 * Ranks candidates that satisfy the user's starting sound/letter (CMUdict exact first-phoneme + orthographic)
 * and/or PCA syllable-beat count (supporting homograph pronunciations) first,
 * and flags any model constraint violations honestly.
 */
export function verifyConstraints(
  cands: string[],
  opts: { firstLetter?: string; category?: Category; syllables?: SyllableHint } = {},
): ConstraintCheck {
  const letter = opts.firstLetter?.trim().toLowerCase();
  const syl = opts.syllables;
  const checkSyl = (counts: number[]) =>
    !syl || counts.some((n) => (syl === "1" ? n === 1 : syl === "2" ? n === 2 : n >= 3));

  const scored: VerifiedCandidate[] = cands.map((word) => {
    const counts = getPhraseSyllableCounts(word);
    return {
      word,
      matchesLetter: !letter || matchesFirstSound(word, letter),
      matchesSyllables: checkSyl(counts),
      syllableCount: counts[0] ?? 0,
    };
  });

  if (!letter && !syl) {
    return { items: scored, cands, letterViolations: 0, syllableViolations: 0, note: "" };
  }

  const rank = (x: VerifiedCandidate) => (x.matchesLetter ? 2 : 0) + (x.matchesSyllables ? 1 : 0);
  const ordered = [...scored].sort((a, b) => rank(b) - rank(a));
  const letterViolations = letter ? ordered.filter((x) => !x.matchesLetter).length : 0;
  const syllableViolations = syl ? ordered.filter((x) => !x.matchesSyllables).length : 0;

  const notes: string[] = [];
  if (letter && letterViolations > 0) {
    const upper = letter.toUpperCase();
    const matched = ordered.length - letterViolations;
    notes.push(
      matched === 0
        ? `None of these start with “${upper}” — the model suggested close matches instead.`
        : `${matched} of ${ordered.length} start with “${upper}” (ranked first).`,
    );
  }
  if (syl && syllableViolations > 0) {
    const matched = ordered.length - syllableViolations;
    const label = syl === "1" ? "1 beat" : syl === "2" ? "2 beats" : "3+ beats";
    notes.push(
      matched === 0
        ? `None match ${label} — close alternatives shown.`
        : `${matched} of ${ordered.length} match ${label}.`,
    );
  }

  return {
    items: ordered,
    cands: ordered.map((x) => x.word),
    letterViolations,
    syllableViolations,
    note: notes.join(" "),
  };
}
