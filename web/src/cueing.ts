// Progressive Self-Cueing Ladder (PCA / SFA clinical cueing) for Anomic & Conduction aphasia.
// Lets the user get a gentle phonological or letter hint before revealing or speaking the full word,
// preserving independence and word-retrieval practice.

import { estimateSyllables } from "./parse.ts";
import { getFirstPhonemes } from "./phonetics.ts";
import tools from "../../shared/tools.json" with { type: "json" };

export interface WordCueHint {
  word: string;
  syllables: number;
  beats: string;
  firstSound: string;
  masked: string;
  level1Text: string;
  level2Text: string;
}

const DIGRAPH_LABELS: Record<string, string> = tools.soundLabels;

/** What a reader sees as letters: "मी" is one, not two. */
export const splitLetters = (w: string) => Array.from(new Intl.Segmenter().segment(w), (x) => x.segment);

/** The first sound, with the spelling when the two differ: "N (kn-)" for knife. */
export function firstSoundLabel(word: string): string {
  const clean = word.trim();
  return DIGRAPH_LABELS[clean.toLowerCase().slice(0, 2)] ?? (splitLetters(clean)[0]?.toUpperCase() || "?");
}

/** Beats are only counted for words in Latin letters. */
export const countBeats = (word: string): string => {
  // shortcut: English syllable rules; other scripts and languages need their own.
  if (!/^[\p{Script=Latin}\p{M}\s'’-]+$/u.test(word)) return "";
  const n = Math.max(1, estimateSyllables(word));
  return `${n} beat${n === 1 ? "" : "s"}`;
};

/** "1 beat, starts with N (kn-)" */
export function firstHint(word: string): string {
  const beats = countBeats(word);
  return `${beats ? `${beats}, starts` : "Starts"} with ${firstSoundLabel(word)}`;
}

/** A sound a voice can say by itself ("kuh"), or "" when the spelling leaves more than one: a wrong first sound is worse than none. */
function firstSound(word: string): string {
  const w = word.toLowerCase(), all = getFirstPhonemes(w);
  const p = /^ch/.test(w) && all[0] === "CH" ? "" : all.length === 1 ? all[0] : /^c[aoulr]/.test(w) ? "K" : /^s(?!u)/.test(w) ? "S" : /^th/.test(w) ? "TH" : /^t(?!s)/.test(w) ? "T" : /^wh/.test(w) ? "W" : "";
  return !p || /^[AEIOU]/.test(p) ? "" : `${({ HH: "h", JH: "j" } as Record<string, string>)[p] ?? p.toLowerCase()}uh`;
}

/** The cue to hear: beats and "nuh" for knife, or "the letter I" for ice. In other languages, the first letter as it is written. */
export function spokenCue(word: string, english: boolean): string {
  const clean = word.trim(), letter = splitLetters(clean)[0] ?? "";
  if (!english || !/^[a-z]/i.test(clean)) return letter;
  return `${countBeats(clean)}. It starts with ${firstSound(clean.split(/\s+/)[0]) || `the letter ${letter.toUpperCase()}`}.`;
}

/** Builds progressive self-cue hints for a candidate word or short phrase. */
export function buildWordHint(word: string): WordCueHint {
  const clean = word.trim();
  if (!clean) {
    return {
      word: "",
      syllables: 1,
      beats: "●",
      firstSound: "?",
      masked: "_",
      level1Text: "",
      level2Text: "",
    };
  }

  const syllables = Math.max(1, estimateSyllables(clean));
  const beats = Array.from({ length: Math.min(syllables, 6) }, (_, i) => (i === 0 ? "●" : "○")).join(" ");

  const firstSound = firstSoundLabel(clean);

  // Mask each word in a phrase: show the first 1 or 2 letters as a reader sees them
  const masked = clean
    .split(/\s+/)
    .map((part) => {
      const partChars = splitLetters(part);
      if (partChars.length <= 1) return partChars[0] ?? "_";
      if (partChars.length === 2) return `${partChars[0]} _`;
      const show = partChars.length >= 6 ? 2 : 1;
      return `${partChars.slice(0, show).join("")}${" _".repeat(Math.min(partChars.length - show, 8))}`;
    })
    .join("   ");

  return {
    word: clean,
    syllables,
    beats,
    firstSound,
    masked,
    level1Text: firstHint(clean),
    level2Text: `Clue: ${masked}`,
  };
}
