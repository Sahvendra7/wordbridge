// "Write a message": a few rough words become three short messages. The rules (what may be sent, what comes back) live here so they are tested.
import { replaceMyWords } from "./mywords.ts";

export type MessageRequest = { prompt: string; words: string; said: string; names: string[] };
export type MessageOption = { label: string; text: string; addedNumber: boolean };

/** Saved words become [word1], [word2]… in the prompt. `names` stays on this device. Pass no saved words for an on-device request. */
export function messageRequest(tpl: string, words: string, mine: string[]): MessageRequest {
  const clean = words.trim().replace(/\s+/g, " ");
  const names: string[] = [];
  const said = replaceMyWords(clean, mine, (w) => {
    const at = names.findIndex((n) => n.toLowerCase() === w.toLowerCase());
    return `[word${(at < 0 ? names.push(w) : at + 1)}]`;
  });
  // With nothing hidden, the line about brackets only makes a small on-device model invent some.
  const ask = names.length ? tpl : tpl.replace(/^Square brackets.*\n/m, "");
  return { prompt: ask.replace("{words}", () => said), words: clean, said, names };
}

const letters = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, "");
const numbers = (t: string) => t.match(/\p{Nd}+/gu) ?? [];

/** Up to three messages. One that lost a hidden name, or made one up, would say the wrong thing, so it is dropped. So is one that only repeats their words. */
export function parseMessages(text: string, r: MessageRequest): MessageOption[] {
  const known = new Set(numbers(r.words));
  const out: MessageOption[] = [];
  for (const label of ["Short", "Friendly", "Polite"]) {
    const line = text.split("\n").map((l) => l.replace(/^[\s\-*•#]+/, "").replace(/\*+/g, "")).find((l) => l.toLowerCase().startsWith(`${label.toLowerCase()}:`));
    const got = line?.slice(label.length + 1).trim().replace(/^["“]+|["”]+$/g, "").trim() ?? "";
    if (!got || !r.names.every((_, i) => got.toLowerCase().includes(`[word${i + 1}]`))) continue;
    const filled = r.names.reduce((t, n, i) => t.replaceAll(new RegExp(`\\[word${i + 1}\\]`, "gi"), () => n), got);
    const full = filled.charAt(0).toUpperCase() + filled.slice(1);
    if ((full.includes("[") && !r.words.includes("[")) || out.some((o) => o.text === full)) continue;
    out.push({ label, text: full, addedNumber: numbers(full).some((n) => !known.has(n)) });
  }
  return out.filter((o) => letters(o.text) !== letters(r.words));
}

export const AI_NOTE = "Written with AI help.";
