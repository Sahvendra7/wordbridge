// Phase 4: Personal Communication Card / Phrasebook Export (100% local, zero PII leaves the device).
import type { WordMeta } from "./mywords.ts";

export type CardEntry = {
  word: string;
  category?: string;
  cue?: string;
  phrases: string[];
  savedAt?: string;
};

export type CommunicationCard = {
  generatedAt: string;
  caregiverNote: string;
  entries: CardEntry[];
};

export function buildCommunicationCard(
  words: string[],
  meta: Record<string, WordMeta> = {},
  caregiverNote = "",
  now = new Date().toISOString().slice(0, 10),
): CommunicationCard {
  const entries: CardEntry[] = words.map((word) => {
    const m = meta[word.toLowerCase()] ?? {};
    return {
      word,
      category: m.category,
      cue: m.cue,
      phrases: m.phrases ?? [],
      savedAt: m.savedAt,
    };
  });
  return {
    generatedAt: now,
    caregiverNote: caregiverNote.trim(),
    entries,
  };
}

export function formatCardMarkdown(card: CommunicationCard): string {
  const lines: string[] = [
    `# Personal Communication Card`,
    ``,
    `_Created locally on ${card.generatedAt} with Wordbridge — kept on this device._`,
    ``,
  ];
  if (card.caregiverNote) {
    lines.push(`## Note for conversation partners`, ``, card.caregiverNote, ``);
  }
  lines.push(`## My words (${card.entries.length})`, ``);
  if (!card.entries.length) {
    lines.push(`_No saved words yet. Tap "That's it" after finding a word to add it here._`);
  } else {
    for (const e of card.entries) {
      const cat = e.category ? ` (${e.category})` : "";
      lines.push(`- **${e.word}**${cat}`);
      if (e.cue) lines.push(`  - Helpful cue: "${e.cue}"`);
      for (const p of e.phrases) lines.push(`  - Phrase: "${p}"`);
    }
  }
  return lines.join("\n") + "\n";
}

export function formatCardPlainText(card: CommunicationCard): string {
  const lines: string[] = [
    `My communication card (${card.generatedAt})`,
    `Made on my own device with Wordbridge.`,
    ``,
  ];
  if (card.caregiverNote) {
    lines.push(`How to help me: ${card.caregiverNote}`, ``);
  }
  if (!card.entries.length) {
    lines.push(`No saved words yet.`);
  } else {
    for (const e of card.entries) {
      lines.push(e.category ? `${e.word} (${e.category})` : e.word);
      if (e.cue) lines.push(`  It means: ${e.cue}`);
      for (const p of e.phrases) lines.push(`  Say: ${p}`);
    }
  }
  return lines.join("\n");
}

export function formatCardJSON(card: CommunicationCard): string {
  return JSON.stringify({ app: "Wordbridge", localOnly: true, ...card }, null, 2);
}

/** Local-only sample entries so first-time users or judges can preview the printable card in one click. */
export const SAMPLE_CARD_ENTRIES: { word: string; meta: WordMeta }[] = [
  {
    word: "kettle",
    meta: {
      category: "thing",
      cue: "you boil water for tea in it, electric, has a spout",
      phrases: ["Could you put the kettle on for tea?", "Let's heat up water for tea."],
    },
  },
  {
    word: "paracetamol",
    meta: {
      category: "medicine",
      cue: "the white pills for headache and fever",
      phrases: ["Could you check if we have paracetamol for a headache?"],
    },
  },
  {
    word: "clinic",
    meta: {
      category: "place",
      cue: "the place with the doctor and waiting room",
      phrases: ["Could you help me check the time for the clinic visit?"],
    },
  },
];

export const SAMPLE_CAREGIVER_NOTE =
  "I sometimes need a moment to find the right word. Please give me time and let me tap or show my screen.";

const VALID_CATEGORIES = new Set(["thing", "person", "place", "food", "action", "feeling", "medicine"]);

/**
 * Parses and sanitizes an exported Wordbridge Communication Card JSON file 100% locally.
 * Caps imported entries at 200 and strips invalid fields so malformed files never corrupt local storage.
 */
export function parseCardImportJSON(raw: string): { caregiverNote: string; entries: { word: string; meta: WordMeta }[] } {
  const data = JSON.parse(raw) as { caregiverNote?: unknown; entries?: unknown };
  if (!data || typeof data !== "object" || !Array.isArray(data.entries)) {
    throw new Error("Invalid Communication Card JSON: missing entries list.");
  }
  const caregiverNote = typeof data.caregiverNote === "string" ? data.caregiverNote.trim().slice(0, 400) : "";
  const seen = new Set<string>();
  const entries: { word: string; meta: WordMeta }[] = [];
  for (const item of data.entries.slice(0, 200)) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const word = typeof rec.word === "string" ? rec.word.trim().toLowerCase().slice(0, 80) : "";
    if (!word || seen.has(word)) continue;
    seen.add(word);
    const cat = typeof rec.category === "string" && VALID_CATEGORIES.has(rec.category)
      ? (rec.category as WordMeta["category"])
      : undefined;
    const cue = typeof rec.cue === "string" ? rec.cue.trim().slice(0, 240) : undefined;
    const phrases = Array.isArray(rec.phrases)
      ? rec.phrases.filter((p): p is string => typeof p === "string").map((p) => p.trim().slice(0, 240)).filter(Boolean).slice(0, 6)
      : undefined;
    entries.push({ word, meta: { category: cat, cue: cue || undefined, phrases: phrases?.length ? phrases : undefined } });
  }
  return { caregiverNote, entries };
}
