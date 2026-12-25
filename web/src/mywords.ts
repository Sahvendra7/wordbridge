import type { Category } from "./prompt.ts";
import type { Progress } from "./practice.ts";
import { matchesFirstSound, phoneticFuzzySimilarity } from "./phonetics.ts";

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const KEY = "wordbridge.mywords";
const META_KEY = "wordbridge.mywords.meta";
const CAREGIVER_KEY = "wordbridge.caregiverNote";

export type WordMeta = {
  category?: Category;
  cue?: string;
  phrases?: string[];
  savedAt?: string;
  practice?: Progress;
  /** A small JPEG data URL. Never leaves this device and is not part of a card export. */
  photo?: string;
};

/** The person's own words, kept on this device only. Never sent to the cloud. */
export class MyWords {
  private store: Store;
  constructor(store: Store) { this.store = store; }
  list(): string[] {
    try { return JSON.parse(this.store.getItem(KEY) ?? "[]"); } catch { return []; }
  }
  add(w: string, meta?: WordMeta): void {
    const word = w.trim().toLowerCase();
    if (!word) return;
    const all = this.list();
    if (!all.includes(word)) this.store.setItem(KEY, JSON.stringify([...all, word]));
    if (meta) this.setMeta(word, meta);
  }
  remove(w: string): void {
    const word = w.trim().toLowerCase();
    const all = this.list().filter((x) => x !== word);
    this.store.setItem(KEY, JSON.stringify(all));
    const map = this.allMeta();
    if (word in map) {
      delete map[word];
      this.store.setItem(META_KEY, JSON.stringify(map));
    }
  }
  clear(): void {
    this.store.removeItem(KEY);
    this.store.removeItem(META_KEY);
  }
  allMeta(): Record<string, WordMeta> {
    try { return JSON.parse(this.store.getItem(META_KEY) ?? "{}"); } catch { return {}; }
  }
  getMeta(w: string): WordMeta | undefined {
    return this.allMeta()[w.trim().toLowerCase()];
  }
  setMeta(w: string, patch: WordMeta): void {
    const word = w.trim().toLowerCase();
    if (!word) return;
    const map = this.allMeta();
    const prev = map[word] ?? {};
    const mergedPhrases = patch.phrases
      ? [...new Set([...(prev.phrases ?? []), ...patch.phrases.map((p) => p.trim()).filter(Boolean)])]
      : prev.phrases;
    map[word] = {
      ...prev,
      ...patch,
      phrases: mergedPhrases,
      savedAt: prev.savedAt ?? new Date().toISOString().slice(0, 10),
    };
    this.store.setItem(META_KEY, JSON.stringify(map));
  }
  /** Adds the words of a backup. What the backup says about a word wins, except for practice done since. All or nothing: a full browser throws first. */
  restore(entries: { word: string; meta: WordMeta }[]): void {
    const before = this.allMeta(), map = { ...before }, words = this.list();
    for (const { word, meta } of entries) {
      const mine = map[word]?.practice;
      map[word] = { ...map[word], ...meta, ...(mine && mine.last > (meta.practice?.last ?? 0) ? { practice: mine } : {}) };
      if (!words.includes(word)) words.push(word);
    }
    this.store.setItem(META_KEY, JSON.stringify(map));
    try { this.store.setItem(KEY, JSON.stringify(words)); }
    catch (e) { this.store.setItem(META_KEY, JSON.stringify(before)); throw e; }
  }
  getCaregiverNote(): string {
    try { return this.store.getItem(CAREGIVER_KEY) ?? ""; } catch { return ""; }
  }
  setCaregiverNote(note: string): void {
    try {
      const clean = note.trim();
      if (clean) this.store.setItem(CAREGIVER_KEY, clean);
      else this.store.removeItem(CAREGIVER_KEY);
    } catch { /* private mode */ }
  }
}

/** No-AI fallback: words starting with the chosen letter or sharing a word with the cue. */
const splitUnicodeWords = (s: string) => s.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);

export function searchMyWords(words: string[], cue: string, firstLetter?: string): string[] {
  const cueWords = new Set(splitUnicodeWords(cue));
  const letter = firstLetter?.toLowerCase();
  return words.filter((w) => (letter && matchesFirstSound(w, letter)) || splitUnicodeWords(w).some((p) => cueWords.has(p))).slice(0, 5);
}

const COMMON = new Set(["that", "this", "thing", "things", "something", "with", "when", "what", "where", "your", "they", "have", "used", "like", "from", "into", "some", "person", "place"]);
const NOTES = /\s*\((?:it's a|starts with|has \d|prefer|may mix)[^)]*\)/g;
/**
 * The saved words worth telling the on-device model about: at most 3 that share a word with what was said, or with how the
 * person described them before, start with the chosen sound, or are the kind of name asked for. Given the whole list, a small model just repeats it.
 */
export function relatedWords(words: string[], cue: string, metaOf: (w: string) => { cue?: string; category?: string } | undefined, firstLetter?: string, category?: string): string[] {
  const keys = (text: string) => splitUnicodeWords(text.replace(NOTES, "")).filter((k) => k.length >= 4 && !COMMON.has(k));
  const said = new Set(keys(cue));
  const before = words.filter((w) => keys(metaOf(w)?.cue ?? "").some((k) => said.has(k)));
  const names = category === "person" || category === "place" ? words.filter((w) => metaOf(w)?.category === category) : [];
  return [...new Set([...searchMyWords(words, cue.replace(NOTES, ""), firstLetter), ...before, ...names])].slice(0, 3);
}

/**
 * Instant on-device matching as the user types (zero cloud calls):
 * Hybrid lexical + BM25-weighted IDF token overlap + PanPhon/trigram fuzzy similarity +
 * optional Rocchio-style "One is close" (+0.75) / "Not it" (-0.15) refinement.
 */
export function matchMyWordsLive(
  words: string[],
  draft: string,
  meta: Record<string, WordMeta> = {},
  firstLetter?: string,
  feedback: { close?: string[]; rejected?: string[] } = {},
): string[] {
  const q = draft.trim().toLowerCase();
  const letter = firstLetter?.trim().toLowerCase();
  const closeList = (feedback.close ?? []).map((c) => c.trim().toLowerCase()).filter(Boolean);
  const rejectedSet = new Set((feedback.rejected ?? []).map((r) => r.trim().toLowerCase()).filter(Boolean));
  if (!q && !letter && !closeList.length) return [];
  const tokens = splitUnicodeWords(q).filter((t) => t.length >= 2);

  const df = new Map<string, number>();
  const docTokens = words.map((w) => {
    const wl = w.toLowerCase();
    const toks = new Set([
      ...splitUnicodeWords(wl),
      ...splitUnicodeWords(meta[wl]?.cue ?? ""),
    ]);
    for (const t of toks) df.set(t, (df.get(t) ?? 0) + 1);
    return toks;
  });
  const N = Math.max(1, words.length);

  const scored: { word: string; score: number }[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const wl = w.toLowerCase();
    if (rejectedSet.has(wl)) continue;
    const wParts = splitUnicodeWords(wl);
    const cueParts = splitUnicodeWords(meta[wl]?.cue ?? "");
    let score = 0;

    if (q && wl === q) score += 100;
    else if (q && wl.startsWith(q)) score += 60;
    else if (q && q.length >= 3 && wParts.some((p) => p.startsWith(q))) score += 40;

    if (tokens.length) {
      let idfSum = 0;
      for (const t of tokens) {
        if (wParts.includes(t) || cueParts.includes(t)) {
          idfSum += Math.log((N + 1) / ((df.get(t) ?? 0) + 1)) + 1;
        }
      }
      if (idfSum > 0) score += 20 + idfSum * 6;
    }

    if (q && q.length >= 4 && score === 0) {
      const sim = phoneticFuzzySimilarity(q, wl);
      if (sim >= 0.42) score += sim * 35;
    }

    if (letter && matchesFirstSound(wl, letter)) score += 20;

    for (const c of closeList) {
      if (wl === c) continue;
      const sim = phoneticFuzzySimilarity(wl, c);
      const sharedCue = docTokens[i].has(c) || (meta[c]?.category && meta[c]?.category === meta[wl]?.category) ? 0.35 : 0;
      const boost = 0.75 * (sim + sharedCue);
      if (boost > 0.2) score += boost * 25;
    }
    for (const r of rejectedSet) {
      const sim = phoneticFuzzySimilarity(wl, r);
      if (sim > 0.5) score -= 0.15 * sim * 15;
    }

    if (score > 0) scored.push({ word: w, score });
  }
  return scored.sort((a, b) => b.score - a.score || a.word.localeCompare(b.word)).map((x) => x.word).slice(0, 5);
}

const escRe = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
const ARABIC = /\p{Script=Arabic}/u;
/**
 * Regex source for a word or phrase as a whole word, any case or punctuation ("" if it has no letters). Use with "iu" on NFC text.
 * Scripts written without spaces have no word boundaries, so there it matches anywhere: hiding too much is the safe side.
 */
export function wholeWord(word: string): string {
  const parts = splitUnicodeWords(word.normalize("NFC")).map(escRe);
  if (!parts.length) return "";
  // A phone number, however it is spaced and with or without its country code.
  const digits = word.replace(/[^0-9]/g, "");
  if (digits.length >= 6 && /^[0-9\s\-().+]+$/.test(word)) return `(?<![\\p{L}\\p{M}\\p{N}])(?:\\+?[0-9]{1,3}[^\\p{L}\\p{M}\\p{N}]{0,3})?${[...digits].join("[^\\p{L}\\p{M}\\p{N}]{0,3}")}(?![\\p{L}\\p{M}\\p{N}])`;
  if (UNSPACED.test(word)) return parts.join("[^\\p{L}\\p{M}\\p{N}]*");
  // Arabic joins "and/to/by/the" to the next word. Hindi may join the honorific "ji" to a name.
  const joined = ARABIC.test(word) ? "[وفبكل]{0,3}(?:ال)?" : "";
  // shortcut: regular plurals only (knifes, boxes); irregular ones like "knives" are not matched.
  return `(?<![\\p{L}\\p{M}\\p{N}])${joined}${parts.join("[^\\p{L}\\p{M}\\p{N}]+")}(?:e?s|जी)?(?![\\p{L}\\p{M}\\p{N}])`;
}
function savedWordsRe(mine: string[]): RegExp | null {
  const alts = [...mine].sort((a, b) => b.length - a.length).map(wholeWord).filter(Boolean); // longest first: "meera sharma" before "meera"
  return alts.length ? new RegExp(alts.join("|"), "giu") : null;
}
/** Drops anything that is or contains a saved word: on-device guesses can echo My words, and those must not reach the cloud. */
export function withoutMyWords(items: string[], mine: string[]): string[] {
  const re = savedWordsRe(mine);
  return re ? items.filter((it) => it.normalize("NFC").search(re) < 0) : items;
}
/** Replaces every saved word in text bound for the cloud. */
export function replaceMyWords(text: string, mine: string[], by: (found: string) => string): string {
  const re = savedWordsRe(mine);
  const nfc = text.normalize("NFC"); // "é" can be one character or two
  return re && nfc.search(re) >= 0 ? nfc.replace(re, (w) => by(w)) : text;
}
export const redactMyWords = (text: string, mine: string[]): string => replaceMyWords(text, mine, () => "…");
