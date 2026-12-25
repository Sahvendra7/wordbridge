// Writes shared/tool-vectors.json: what the web app's tools answer. The iPhone and Android tests check the same cases,
// so the three apps give the same hints, dates, numbers and notes. Run it after changing one of these rules:
//   node --experimental-strip-types web/scripts/tool-vectors.ts
import { writeFileSync } from "node:fs";
import { sealBackup } from "../src/backup.ts";
import { BODY_AREAS, formatPainStatement, PAIN_LEVELS } from "../src/board.ts";
import { buildCommunicationCard, formatCardPlainText } from "../src/card.ts";
import { buildWordHint, spokenCue } from "../src/cueing.ts";
import { emergencyPrivateTerms, EMPTY_EMERGENCY_PROFILE, formatDigitSpeech, formatEmergencySpeech, formatSpacedCode, SAMPLE_EMERGENCY_PROFILE } from "../src/emergency.ts";
import { verifyConstraints } from "../src/parse.ts";
import { redactMyWords, relatedWords } from "../src/mywords.ts";
import { matchesFirstSound } from "../src/phonetics.ts";
import { practiceCard, practiceOrder, practiceSummary, practised, type Progress } from "../src/practice.ts";
import { fillPrompt } from "../src/prompt.ts";
import { simplifyForPartner } from "../src/simplify.ts";

const DAY = 86_400_000, NOON = Date.UTC(2026, 5, 15, 7); // the same day from UTC-7 to UTC+16
const words = ["knife", "umbrella", "cup", "kettle", "pharmacy", "psychology", "phone", "shoe", "chair", "chef", "wheel", "house", "ice", "gym", "cinema", "sugar", "unicorn", "hour",
  "bread knife", "blood pressure", "recipe", "area", "business", "queen", "write", "the", "x-ray", "o'clock", "café", "zoo", "tv", "a", "meera", "zorbexol", "मीरा", "चाय", "コーヒー", "قهوة", "王芳", "e\u0301clair"];
const said: [boolean, number, number][][] = [
  [[true, 0, 0]], [[true, 0, 0], [true, 0, 1], [true, 0, 4], [true, 0, 12]], [[true, 0, 0], [true, 0, 0]], [[true, 2, 0]], [[false, 0, 0], [false, 1, 0], [false, 2, 0]],
  [[true, 0, 0], [true, 0, 1], [true, 1, 4], [true, 0, 5]], [[true, 0, 0], [false, 0, 1], [true, 0, 1], [true, 0, 2], [true, 0, 5], [true, 0, 40]],
];
const run = (steps: [boolean, number, number][]) => steps.reduce<Progress | undefined>((p, [ok, hints, day]) => practised(p, ok, hints, NOON + day * DAY), undefined)!;
const progress: Record<string, Progress> = { knife: run(said[1]), key: run(said[3]), cup: run(said[0]), old: { known: 3, last: NOON - 2 * DAY } };
const notes = ["", "   ", "Drink water.\nDrink water.", "Rest today.", "Do not drive; call the clinic", "Take 1 pill in the morning with food then come back to the clinic on Friday at 10 am",
  "Take 2 tablets of metformin 500 mg after breakfast and dinner, and come back to the clinic next Tuesday if you feel dizzy.",
  "Go to room 12 on floor 3, then wait at the desk until the nurse calls you, but don't eat or drink before the blood test.",
  "One. Two. Three. Four. Five. Six. Seven. Eight. Nine. Ten.", "In 2 weeks we will phone you with the results, and if they are fine you can stop the 20 mg tablets, or halve them every 3 days."];
const entries = [
  { word: "meera", meta: { category: "person" as const, cue: "my daughter", phrases: ["Call Meera."], savedAt: "2026-06-01", practice: progress.knife, photo: "data:image/jpeg;base64,/9j/4AAQSkZJRg==" } },
  { word: "चाय", meta: {} },
];
const passphrase = "neela café केतली 42";
const saved: Record<string, { cue?: string; category?: string }> = { umbrella: { cue: "you put it up when it rains (it's a thing)" }, kettle: { cue: "I boil water in it (it's a thing)" }, meera: { cue: "my daughter", category: "person" }, "mulberry road": { category: "place" }, padlock: {}, "चाय": { cue: "सुबह पीते हैं" } };
const json = {
  about: "Made by web/scripts/tool-vectors.ts for tests only.",
  words: words.map((word) => { const h = buildWordHint(word); return { word, card: practiceCard(word), first: h.level1Text, letters: h.masked, hear: spokenCue(word, true), other: spokenCue(word, false) }; }),
  sounds: [["phone", "f"], ["pharmacy", "f"], ["knife", "n"], ["knife", "k"], ["xylophone", "z"], ["spoon", "f"], ["bread knife", "n"], ["चाय", "c"]].map(([word, letter]) => ({ word, letter, match: matchesFirstSound(word, letter) })),
  ranked: [[["spoon", "phone", "fork"], "f", undefined], [["umbrella", "cup", "kettle"], undefined, "2"], [["bus", "bicycle", "banana", "car"], "b", "3+"], [["tea", "coffee"], undefined, undefined]]
    .map(([list, letter, beats]) => ({ list, letter, beats, out: verifyConstraints(list as string[], { firstLetter: letter as string | undefined, syllables: beats as "2" | undefined }).cands })),
  practice: said.map((steps) => ({ steps: steps.map(([ok, hints, day]) => ({ ok, hints, now: NOON + day * DAY })), out: run(steps) })),
  order: { now: NOON, progress, words: ["knife", "new", "key", "cup", "old"], out: practiceOrder(["knife", "new", "key", "cup", "old"], (w) => progress[w], NOON) },
  summary: practiceSummary(["cup", "old", "new", "knife", "key"], (w) => progress[w]),
  numbers: ["", " ", "482910", "1234567", "123", "555-0192", "+91 98000 00000", "12 Park  Road", "1234567890123"].map((text) => ({ text, spaced: formatSpacedCode(text), speech: formatDigitSpeech(text) })),
  pain: PAIN_LEVELS.flatMap((l) => ["", ...BODY_AREAS.map((b) => b.id)].map((area) => ({ level: l.id, area, out: formatPainStatement(l.id, area as "") }))),
  notes: notes.map((text) => { const r = simplifyForPartner(text); return { text, points: r.bullets.map((b) => ({ icon: b.icon, text: b.text })), facts: r.keyFacts, more: r.truncated }; }),
  emergency: [EMPTY_EMERGENCY_PROFILE, SAMPLE_EMERGENCY_PROFILE].map((profile) => ({ profile, out: formatEmergencySpeech(profile) })),
  emergencyHidden: ([
    [{ medications: "Aspirin daily" }, "the box for my aspirin"], [{ medications: "Aspirin 75mg and Metformin 500mg, Vitamin D" }, "my metformin box, daily, near the vitamins"],
    [{ medications: "Acetaminophen (Tylenol)" }, "the Tylenol box"], [{ allergies: "Allergic to penicillin (severe swelling)" }, "a card about penicillin, not the severe one"],
    [{ allergies: "None" }, "none of my cups fit"], [{ allergies: "No known allergies", medications: "none" }, "no cup I have known"],
    [{ emergencyContact: "My daughter Meera, +91 98000 00000" }, "my daughter Meera, ring 98000 00000 or 9800000000 or +91-98000-00000 or 980 000 0000 now"],
    [{ emergencyContact: "Meera Rao (daughter) 555-0199" }, "ring 5550199, not 5550198"], [{ emergencyContact: "Call the son at home, 98000 00000" }, "the thing you call the taxi with at home"],
    [{ emergencyContact: "Dr. O'Brien 5550199" }, "see Dr O'Brien at 555 0199"], [{ emergencyContact: "李明 5550199" }, "李明的杯子"], [{ name: "Asha-Marie Day" }, "Asha has a day bag"],
    [{ conditions: "Epilepsy (since 2019), high blood pressure" }, "a card for epilepsy and high blood pressure, not my blood or the high shelf"],
    [{ name: "Asha Rao", emergencyContact: "Meera" }, "it cuts bread and has 12 teeth in 2026"], [{}, "the thing at home"],
  ] as [Partial<typeof EMPTY_EMERGENCY_PROFILE>, string][]).map(([p, text]) => { const profile = { ...EMPTY_EMERGENCY_PROFILE, ...p }; return { profile, text, out: redactMyWords(text, emergencyPrivateTerms(profile)) }; }),
  related: { saved, cases: [["you sit on it in the garden (it's a thing)"], ["it keeps the rains off"], ["hot water for tea"], ["she visits on Sunday", undefined, "person"], ["the road near us"], ["we live there", undefined, "place"], ["it locks", "p"], ["सुबह का"], [""]]
    .map(([cue, letter, category]) => ({ cue, letter, category, out: relatedWords(Object.keys(saved), cue!, (w) => saved[w], letter, category) })) },
  found: fillPrompt("{cue}", "for tea", { myWords: ["meera"], found: ["kettle", "cup"], rejected: ["pot"] }),
  card: { note: "Please give me time.", day: "2026-06-15", entries, out: formatCardPlainText(buildCommunicationCard(entries.map((e) => e.word), Object.fromEntries(entries.map((e) => [e.word, e.meta])), "Please give me time.", "2026-06-15")) },
  backup: { passphrase, entries, file: await sealBackup(entries, passphrase) },
};
writeFileSync(new URL("../../shared/tool-vectors.json", import.meta.url), `{\n${Object.entries(json).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(",\n")}\n}\n`);
console.log(`Wrote ${Object.keys(json).length - 1} groups`);
