type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const KEY = "wordbridge.mywords";

/** The person's own words, kept on this device only. Never sent to the cloud. */
export class MyWords {
  private store: Store;
  constructor(store: Store) { this.store = store; }
  list(): string[] {
    try { return JSON.parse(this.store.getItem(KEY) ?? "[]"); } catch { return []; }
  }
  add(w: string): void {
    const word = w.trim().toLowerCase();
    if (!word) return;
    const all = this.list();
    if (!all.includes(word)) this.store.setItem(KEY, JSON.stringify([...all, word]));
  }
  clear(): void { this.store.removeItem(KEY); }
}

/** No-AI fallback: words starting with the chosen letter or sharing a word with the cue. */
export function searchMyWords(words: string[], cue: string, firstLetter?: string): string[] {
  const cueWords = new Set(cue.toLowerCase().split(/\W+/).filter(Boolean));
  const letter = firstLetter?.toLowerCase();
  return words.filter((w) => (letter && w.startsWith(letter)) || w.split(/\W+/).some((p) => cueWords.has(p))).slice(0, 5);
}

const words = (s: string) => ` ${s.toLowerCase().replace(/\W+/g, " ").trim()} `;
/** Drops anything that is or contains a saved word: on-device guesses can echo My words, and those must not reach the cloud. */
export function withoutMyWords(items: string[], mine: string[]): string[] {
  return items.filter((it) => !mine.some((w) => words(it).includes(words(w))));
}
