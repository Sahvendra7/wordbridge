import { redactMyWords, withoutMyWords } from "./mywords.ts";
export type Category = "thing" | "person" | "place" | "food" | "action" | "feeling" | "medicine";

/** Only the words found last. Older ones are likely another topic. */
const FOUND_KEPT = 3;
export const addFound = (found: string[], word: string): string[] => [...found.filter((w) => w !== word), word].slice(-FOUND_KEPT);

/** The measured v1 template (shared/prompt.txt) with optional lines appended. The eval always passes no opts. */
export function fillPrompt(template: string, cue: string, opts: { myWords?: string[]; rejected?: string[]; close?: string[]; found?: string[] } = {}): string {
  let p = template.replace("{cue}", () => cue);
  if (opts.myWords?.length) p += `\nWords this person often needs: ${opts.myWords.join(", ")}.`;
  if (opts.found?.length) p += `\nWords they found earlier in this conversation: ${opts.found.join(", ")}. The new word may be about the same topic.`;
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

export type SyllableHint = "1" | "2" | "3+";

export type LanguagePref = "en" | "multilingual" | "hi" | "es" | "ar" | "ja" | "zh";

export const LANGUAGE_OPTIONS: { code: LanguagePref; label: string; speechLang: string; cueHint: string }[] = [
  { code: "en", label: "English", speechLang: "en-US", cueHint: "" },
  { code: "multilingual", label: "Multilingual / Code-switch", speechLang: "en-IN", cueHint: "(may mix languages or code-switch; reply with everyday words in the same language)" },
  { code: "hi", label: "Hindi / Hinglish (हिन्दी)", speechLang: "hi-IN", cueHint: "(prefer everyday Hindi or Hinglish words)" },
  { code: "es", label: "Spanish (Español)", speechLang: "es-ES", cueHint: "(prefer everyday Spanish words)" },
  { code: "ar", label: "Arabic (العربية)", speechLang: "ar-SA", cueHint: "(prefer everyday spoken Arabic words)" },
  { code: "ja", label: "Japanese (日本語)", speechLang: "ja-JP", cueHint: "(prefer everyday Japanese words with simple hiragana reading)" },
  { code: "zh", label: "Chinese (中文)", speechLang: "zh-CN", cueHint: "(prefer everyday Mandarin Chinese words)" },
];

export function composeCue(p: { text: string; category?: Category; firstLetter?: string; syllables?: SyllableHint; language?: LanguagePref }): string {
  const parts = [p.text.trim()];
  if (p.category) parts.push(`(it's a ${p.category})`);
  if (p.firstLetter) parts.push(`(starts with "${p.firstLetter.toUpperCase()}")`);
  if (p.syllables) parts.push(p.syllables === "1" ? "(has 1 syllable)" : p.syllables === "2" ? "(has 2 syllables)" : "(has 3 or more syllables)");
  if (p.language && p.language !== "en") {
    const opt = LANGUAGE_OPTIONS.find((o) => o.code === p.language);
    if (opt?.cueHint) parts.push(opt.cueHint);
  }
  return parts.filter(Boolean).join(" ");
}

/** The cue as the person gave it. The language note is for the model, not something they said. */
export const ownWords = (cue: string) => LANGUAGE_OPTIONS.reduce((c, o) => (o.cueHint ? c.replace(o.cueHint, "") : c), cue).trim();
