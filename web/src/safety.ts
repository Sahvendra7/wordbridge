import type { Category } from "./prompt.ts";

export const MEDICINE_WORDS = ["pill", "tablet", "medicine", "dose", "syrup", "injection", "capsule", "cream", "drops", "inhaler"];

// shortcut: a keyword list, not a classifier; upgrade if testing shows false positives or misses.
export function isMedicineCue(cue: string, category?: Category): boolean {
  if (category === "medicine") return true;
  const text = cue.toLowerCase().replace(/\bice cream\b/g, "");
  return MEDICINE_WORDS.some((w) => new RegExp(`\\b${w}s?\\b`).test(text));
}
