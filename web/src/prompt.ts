import { redactMyWords, withoutMyWords } from "./mywords.ts";
export type Category = "thing" | "person" | "place" | "food" | "action" | "feeling" | "medicine";

/** The measured v1 template (shared/prompt.txt) with optional lines appended. The eval always passes no opts. */
export function fillPrompt(template: string, cue: string, opts: { myWords?: string[]; rejected?: string[]; close?: string[] } = {}): string {
  let p = template.replace("{cue}", cue);
  if (opts.myWords?.length) p += `\nWords this person often needs: ${opts.myWords.join(", ")}.`;
  if (opts.rejected?.length) p += `\nThey already rejected: ${opts.rejected.join(", ")}. Do not suggest these again.`;
  if (opts.close?.length) p += `\nTheir word is close to "${opts.close.join('", "')}" but is not it: suggest other whole words with a similar meaning or sound (not parts of it).`;
  return p;
}

export type RescueRequest = { prompt: string; said: string; turnedDown: string[]; close: string[]; hidden: boolean };

/**
 * The one cloud rescue for a lookup: every description so far, the guesses they turned down and any "close" guess,
 * with saved words removed. The send screen shows `said`, `turnedDown` and `close`; Send passes this same `prompt`.
 */
export function rescueRequest(template: string, parts: string[], rejected: string[], mine: string[], close: string[] = []): RescueRequest {
  const raw = parts.join(" … ");
  const said = redactMyWords(raw, mine);
  const turnedDown = withoutMyWords(rejected, mine);
  const nearBy = withoutMyWords(close, mine);
  const hidden = said !== raw || turnedDown.length !== rejected.length || nearBy.length !== close.length;
  return { prompt: fillPrompt(template, said, { rejected: turnedDown, close: nearBy }), said, turnedDown, close: nearBy, hidden };
}

export function composeCue(p: { text: string; category?: Category; firstLetter?: string }): string {
  const parts = [p.text.trim()];
  if (p.category) parts.push(`(it's a ${p.category})`);
  if (p.firstLetter) parts.push(`(starts with "${p.firstLetter.toUpperCase()}")`);
  return parts.filter(Boolean).join(" ");
}
