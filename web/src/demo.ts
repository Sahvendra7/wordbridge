// Guided Replay for /judge: works in any browser with no model download.
// Every guess, sentence and time comes from the raw recording below, through the same parsers as a live lookup.
import run from "../../eval/results/demo-2026-12-24.json" with { type: "json" };
import { parseCandidates } from "./parse.ts";
import { parsePhrasePack, type PhrasePack } from "./phrases.ts";
import type { Category } from "./prompt.ts";
import type { Source } from "./ai.ts";

export type DemoScenarioId = keyof typeof run.scenarios;

type Answer = { prompt: string; text: string; ms: number; source: string };
type Recording = {
  text: string; category: string; firstLetter?: string; savedWords: string[]; closeWord?: string; targetWord: string;
  initial: Answer; nearMiss?: Answer; rescue?: Answer; phrases: Answer;
};

export type DemoScenario = {
  id: DemoScenarioId;
  title: string;
  badge: string;
  summary: string;
  cue: string;
  category: Category;
  firstLetter?: string;
  savedWords: string[];
  evalSourceRef: string;
  initial: { cands: string[]; ms: number; source: Source; route: "ONLY_ON_DEVICE"; modelVersion: string };
  /** "One is close": asked again on this device only. */
  nearMiss?: { closeWord: string; refinedCands: string[]; ms: number; route: "ONLY_ON_DEVICE"; modelVersion: string };
  /** "Not it" -> preview -> "Send this once". */
  cloudRescue?: { rejected: string[]; rescuedCands: string[]; ms: number; route: "ONLY_IN_CLOUD"; modelVersion: string };
  /** "Help me say it". */
  phraseExample: { targetWord: string; pack: PhrasePack; ms: number };
};

const NANO = "gemini-nano (on_device)";
export const DEMO_RUN_LABEL = "Recorded on 24 Dec 2026 in Chrome with Gemini Nano and Gemini 3.5 Flash-Lite. These examples were chosen to show each feature; they are not a benchmark";

const COPY: Record<DemoScenarioId, { title: string; badge: string; summary: string }> = {
  "everyday-hit": {
    title: "1. Everyday object",
    badge: "On this device",
    summary: "Gemini Nano finds the word in the browser. Nothing is sent.",
  },
  "near-miss": {
    title: "2. Near miss: “One is close”",
    badge: "On this device",
    summary: "The word isn't there, but one guess is close. Wordbridge looks near it, still on the device.",
  },
  "cloud-rescue": {
    title: "3. Device misses, Cloud help finds it",
    badge: "Ask each time",
    summary: "See exactly what will be sent, then choose “Send this once”.",
  },
  "privacy-redaction": {
    title: "4. Private names stay here",
    badge: "Names become “…”",
    summary: "Names saved in My words are taken out before Cloud help sees the description.",
  },
  "medicine-safety": {
    title: "5. Medicine check",
    badge: "Set by code, not AI",
    summary: "Medicine and emergency words always show a safety note, whatever the model says.",
  },
};

function toScenario(id: DemoScenarioId): DemoScenario {
  const r: Recording = run.scenarios[id];
  const cands = parseCandidates(r.initial.text);
  const close = r.closeWord;
  return {
    id,
    ...COPY[id],
    cue: r.text,
    category: r.category as Category,
    firstLetter: r.firstLetter,
    savedWords: r.savedWords,
    evalSourceRef: "eval/results/demo-2026-12-24.json",
    initial: { cands, ms: r.initial.ms, source: "on_device", route: "ONLY_ON_DEVICE", modelVersion: NANO },
    ...(r.nearMiss && close ? {
      nearMiss: { closeWord: close, refinedCands: parseCandidates(r.nearMiss.text).filter((c) => !cands.includes(c)), ms: r.nearMiss.ms, route: "ONLY_ON_DEVICE" as const, modelVersion: NANO },
    } : {}),
    ...(r.rescue ? {
      cloudRescue: { rejected: cands, rescuedCands: parseCandidates(r.rescue.text).filter((c) => !cands.includes(c)), ms: r.rescue.ms, route: "ONLY_IN_CLOUD" as const, modelVersion: `${run.cloudModel} (in_cloud)` },
    } : {}),
    phraseExample: { targetWord: r.targetWord, pack: parsePhrasePack(r.phrases.text, r.targetWord), ms: r.phrases.ms },
  };
}

export const DEMO_SCENARIOS: DemoScenario[] = (Object.keys(COPY) as DemoScenarioId[]).map(toScenario);

export function getDemoScenario(id: string): DemoScenario {
  return DEMO_SCENARIOS.find((s) => s.id === id) ?? DEMO_SCENARIOS[0];
}
