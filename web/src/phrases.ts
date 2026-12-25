// Phase 2 Asymmetric Cloud Workload: "Help me say it" Conversation Phrase Builder.
// Runs ONLY in the cloud after explicit consent (or Always mode), with My words redacted.
import { redactMyWords } from "./mywords.ts";

export type PhraseRequest = {
  prompt: string;
  word: string;
  context: string;
  hidden: boolean;
};

export type PhrasePack = {
  short: string;
  polite: string;
  detailed: string;
  backup: string;
  followUps: string[];
};

/** Stands in for a private word: the cloud writes around this blank and this device puts the word back. */
const BLANK = "[word]";

/**
 * Builds the exact consent-previewed cloud prompt for "Help me say it".
 * Saved words in the context become "…"; a target word that is (or holds) a saved word becomes "[word]".
 */
export function phraseBuilderRequest(word: string, rawContext: string, mine: string[]): PhraseRequest {
  const cleanWord = word.trim();
  const cleanCtx = rawContext.trim();
  const safeWord = redactMyWords(cleanWord, mine) === cleanWord ? cleanWord : BLANK;
  const safeCtx = redactMyWords(cleanCtx, mine);
  const hidden = safeWord !== cleanWord || safeCtx !== cleanCtx;
  const prompt = [
    `A person with word-finding difficulty just found the word they needed: "${safeWord}".`,
    safeCtx ? `Context from what they described: "${safeCtx}".` : "",
    safeWord === BLANK ? `The word itself is private. Write ${BLANK} exactly where it belongs in each sentence.` : "",
    `Use only what they said above. Do not invent events, people, symptoms, or medical details: they will say these sentences as their own. Never tell anyone to take a medicine.`,
    `Help them use this word naturally in conversation. Reply in this exact plain-text format (no markdown, no extra commentary):`,
    `SHORT: <one very short, clear sentence using the word>`,
    `POLITE: <one polite everyday sentence using the word>`,
    `DETAILED: <one slightly more detailed sentence using the word>`,
    `BACKUP: <one simple plain-language way to express the same idea if they forget the word again>`,
    `FOLLOWUPS: <2 or 3 likely follow-up words the listener might ask about, separated by commas>`,
  ].filter(Boolean).join("\n");
  return { prompt, word: safeWord, context: safeCtx, hidden };
}

/**
 * Deterministic parser for the Conversation Phrase Builder output. Puts `word` back wherever the cloud left "[word]".
 * With `hidden`, a sentence that lost the blank would not say the person's word, so a local template replaces it.
 */
export function parsePhrasePack(text: string, word = "", hidden = false): PhrasePack {
  const lines = text
    .split("\n")
    .map((l) => l.replace(/^\s*(?:[-*•]+|\d+[.):])\s*/, "").replace(/[*_`]+/g, "").trim())
    .filter(Boolean);
  const get = (prefix: string) => {
    const line = lines.find((l) => new RegExp(`^${prefix}\\s*:`, "i").test(l));
    return line ? line.replace(new RegExp(`^${prefix}\\s*:\\s*`, "i"), "").replace(/^["'“”]+|["'“”]+$/g, "").trim() : "";
  };
  const fill = (t: string) => (word ? t.replace(/\[word\]/gi, () => word) : t);
  const sentence = (prefix: string, fallback: string) => {
    const t = get(prefix);
    return t && (!hidden || /\[word\]/i.test(t)) ? fill(t) : word ? fallback : "";
  };
  const short = sentence("SHORT", `I mean ${word}.`);
  const polite = sentence("POLITE", `Could you please help me with ${word}?`);
  const detailed = sentence("DETAILED", `I was trying to say “${word}” earlier.`);
  const backup = fill(get("BACKUP")) || (word ? `The word I want is ${word}.` : "");
  const rawFollowUps = fill(get("FOLLOWUPS"));
  const followUps = rawFollowUps
    ? [...new Set(rawFollowUps.split(/[,;•|]+/).map((x) => x.trim().toLowerCase()).filter(Boolean))].slice(0, 3)
    : [];
  return { short, polite, detailed, backup, followUps };
}
