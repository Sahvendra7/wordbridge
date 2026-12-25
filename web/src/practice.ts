// "Practise my words": the person's own saved words, with their own description as the clue. No AI, nothing sent.
import { firstHint, splitLetters } from "./cueing.ts";
import { redactMyWords } from "./mywords.ts";

/** known: times in a row said with no hint. last: when it was last practised (ms). The rest was added later, so old saves lack it. */
export type Progress = {
  known: number;
  last: number;
  /** Not before this time (ms). */
  due?: number;
  /** Days until the word comes back, and how fast that grows (SM-2's interval and ease). */
  gap?: number;
  ease?: number;
  /** All the times it was said with no hint, said with a hint, and not said. */
  alone?: number;
  helped?: number;
  missed?: number;
  /** The last few days it was practised, YYYY-MM-DD, oldest first. */
  days?: string[];
};
export const SESSION = 5;
const DAY = 86_400_000, DAYS_KEPT = 12;

/** Words that are due, longest overdue first, then new words. If that is fewer than a session, the ones due soonest. */
export function practiceOrder(words: string[], progress: (w: string) => Progress | undefined, now = Date.now()): string[] {
  const due = (w: string) => { const p = progress(w); return p ? p.due ?? p.last : now; };
  return [...words].sort((a, b) => due(a) - due(b)).slice(0, SESSION);
}

/** Their description without the hint notes, and without the word itself. "" if that leaves nothing to go on. */
export function practiceClue(word: string, cue = ""): string {
  const clue = redactMyWords(cue.replace(/\s*\((?:it's a|starts with|has \d|prefer|may mix)[^)]*\)/g, "").trim(), [word]);
  return /[\p{L}\p{N}]/u.test(clue) ? clue : "";
}

/** Beats and first sound, then the first half of the word. A short word has only the first. The whole word is the last step. */
export function practiceHints(word: string): string[] {
  const l = splitLetters(word.trim()), half = Math.floor(l.length / 2);
  return [firstHint(word), ...(half > 1 ? [`${l.slice(0, half).join("")}…`] : [])];
}

/** The day in the person's own time zone. */
export const localDay = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

/**
 * SM-2 spacing. Said with no hint: it comes back after 1 day, then 3, then longer each time. Said with a hint: tomorrow.
 * Not said: straight away. A word practised again before it was due keeps its place, so repeating doesn't push it out of reach.
 */
export function practised(before: Progress | undefined, saidIt: boolean, hints: number, now: number): Progress {
  const p = before ?? { known: 0, last: 0 }, alone = saidIt && hints === 0;
  const quality = alone ? 5 : saidIt ? 3 : 1;
  const ease = Math.max(1.3, (p.ease ?? 2.5) + 0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02));
  const early = alone && p.known > 0 && now < (p.due ?? 0);
  const gap = early ? p.gap! : alone ? (p.known === 0 ? 1 : p.known === 1 ? 3 : Math.min(180, Math.round((p.gap ?? 3) * ease))) : saidIt ? 1 : 0;
  return {
    known: early ? p.known : alone ? p.known + 1 : 0,
    last: now,
    due: early ? p.due : now + gap * DAY,
    gap, ease: early ? p.ease : ease,
    alone: (p.alone ?? 0) + (alone ? 1 : 0),
    helped: (p.helped ?? 0) + (saidIt && !alone ? 1 : 0),
    missed: (p.missed ?? 0) + (saidIt ? 0 : 1),
    days: [...new Set([...(p.days ?? []), localDay(now)])].slice(-DAYS_KEPT),
  };
}

/** What the card shows. With no usable description and no photo, the first hint is the clue and doesn't count as a hint. */
export function practiceCard(word: string, cue?: string, photo = false): { clue: string; hints: string[] } {
  const clue = practiceClue(word, cue), hints = practiceHints(word);
  return clue || photo ? { clue, hints } : { clue: hints[0], hints: hints.slice(1) };
}

export type SummaryRow = { word: string; alone: number; helped: number; missed: number; last: string };
/** For a speech therapist: counts per word and the recent days. Only words that were practised since counting began. */
export function practiceSummary(words: string[], progress: (w: string) => Progress | undefined): { rows: SummaryRow[]; days: string[] } {
  const seen = words.flatMap((word) => { const p = progress(word); return p?.days?.length ? [{ word, p }] : []; });
  return {
    rows: seen.map(({ word, p }) => ({ word, alone: p.alone ?? 0, helped: p.helped ?? 0, missed: p.missed ?? 0, last: p.days!.at(-1)! })).sort((a, b) => b.last.localeCompare(a.last) || a.word.localeCompare(b.word)),
    days: [...new Set(seen.flatMap(({ p }) => p.days!))].sort().reverse().slice(0, DAYS_KEPT),
  };
}
