// The app's state and everything a tap can do. The screens in ui/ only draw `s` and call `act`.
import { addFound, fillPrompt, composeCue, rescueRequest, ownWords, LANGUAGE_OPTIONS, type Category, type SyllableHint, type LanguagePref, type RescueRequest } from "./prompt.ts";
import { guessPlan, nextAfterNotIt, type CloudMode } from "./route.ts";
import { assessSafety, type SafetyAssessment } from "./safety.ts";
import { verifyConstraints, type VerifiedCandidate } from "./parse.ts";
import { relatedWords, MyWords, searchMyWords, withoutMyWords, redactMyWords } from "./mywords.ts";
import { ask, askRawText, askCloudWithRetry, guessModel, cloudModel, initFirebase, setAppCheckOptions, warmUp, CLOUD_TIMEOUT_MS, type Guess } from "./ai.ts";
import { Listener } from "./speech.ts";
import { modelState, speechState, installSpeech, downloadModel, type ModelState, type SpeechState } from "./availability.ts";
import { getCloudMode, setCloudMode } from "./consent.ts";
import { appCheckOptions } from "./appcheck.ts";
import { runEval, summarize, type EvalRow, type EvalPath, type Cue } from "./eval.ts";
import tools from "../../shared/tools.json" with { type: "json" };
import { phraseBuilderRequest, parsePhrasePack, type PhraseRequest, type PhrasePack } from "./phrases.ts";
import { messageRequest, parseMessages, AI_NOTE, type MessageRequest, type MessageOption } from "./message.ts";
import { localDay, practiceOrder, practised } from "./practice.ts";
import { openBackup, sealBackup } from "./backup.ts";
import { buildCommunicationCard, formatCardMarkdown, formatCardPlainText, formatCardJSON, parseCardImportJSON, SAMPLE_CARD_ENTRIES, SAMPLE_CAREGIVER_NOTE } from "./card.ts";
import { DEMO_SCENARIOS, getDemoScenario, type DemoScenarioId } from "./demo.ts";
import { describeImageLocally, hasLocalMultimodalNano, preprocessLocalImage, type LocalVisualCue } from "./vision.ts";
import { getRuntimeConfig } from "./remoteConfig.ts";
import { EmergencyStore, SAMPLE_EMERGENCY_PROFILE, QUICK_RESPONSES, emergencyPrivateTerms, formatEmergencySpeech, formatSpacedCode, formatDigitSpeech, type EmergencyProfile } from "./emergency.ts";
import { pickBestVoice } from "./voice.ts";
import { getBoardPack, formatPainStatement, type BoardPackId, type PainLevel, type BodyAreaId } from "./board.ts";
import { buildWordHint, spokenCue } from "./cueing.ts";
import type { Icon } from "./icons.ts";
import cueFile from "../../eval/cues-v1.json" with { type: "json" };

/** The two prompt files in ../shared, read by the page at build time. */
export let tpl = "";
let messageTpl = "";
export function setPrompts(guess: string, message: string): void { tpl = guess; messageTpl = message; }

export type Shown = Omit<Guess, "source"> & {
  source: Guess["source"] | "mywords";
  route?: string;
  recorded?: boolean;
  evalRef?: string;
  verified?: VerifiedCandidate[];
  constraintNote?: string;
};
/** rescued: this word already had its one cloud rescue. close: a guess the person marked as near the word. ctl: aborts its requests. */
export type Lookup = { parts: string[]; category?: Category; firstLetter?: string; syllables?: SyllableHint; rejected: string[]; close: string[]; rescued: boolean; ctl: AbortController };
export type Screen = "home" | "send" | "describe" | "tiles" | "settings" | "eval" | "demo" | "card" | "phrase-send" | "emergency" | "partner" | "board" | "practice" | "message" | "message-send" | "words" | "summary";
export type Tone = "" | "ok" | "warn";
export type HemianopiaMode = "off" | "left" | "right";
export type ThemePref = "auto" | "alabaster" | "obsidian" | "sepia" | "high-contrast";
export type FontPref = "atkinson" | "spaced" | "system";

export type Telemetry = {
  route: string;
  inferenceSource: string;
  modelVersion: string;
  ms: number;
  rawPayload: string;
  redactedPayload: string;
  redactedWords: string[];
  recorded: boolean;
  evalRef?: string;
};

export const CATEGORIES: Category[] = ["thing", "person", "place", "food", "action", "feeling", "medicine"];
export const CATEGORY_ICON: Record<Category, Icon> = {
  thing: "thing",
  person: "person",
  place: "mapPin",
  food: "utensils",
  action: "action",
  feeling: "feeling",
  medicine: "pill",
};
export const SFA_PROMPTS = [
  { label: "Found in…", stem: "you find it in " },
  { label: "Used for…", stem: "it is used for " },
  { label: "Looks like…", stem: "it looks like " },
  { label: "Goes with…", stem: "it goes with " },
  { label: "Sounds like…", stem: "it sounds like " },
] as const;
export const SYLLABLE_OPTIONS: { v: SyllableHint; label: string }[] = [
  { v: "1", label: "1 beat" },
  { v: "2", label: "2 beats" },
  { v: "3+", label: "3+ beats" },
];
export const REPAIR_PHRASES = tools.whenStuck;
export const TITLES: Record<Screen, string> = {
  home: "Wordbridge",
  send: "Ask Cloud help",
  "phrase-send": "Help me say it",
  describe: "Describe the word",
  tiles: "Is it one of these?",
  settings: "Settings",
  eval: "Evaluation",
  demo: "Interactive Demo",
  card: "Communication Card",
  emergency: "Emergency & Medical ID",
  partner: "How to talk with me",
  board: "Pictures",
  practice: "Practise my words",
  words: "My words",
  summary: "Practice summary",
  message: "Write a message",
  "message-send": "Write a message",
};
export const COPY = {
  cloud: "Cloud help sends what you said to Google's Gemini only when local guesses miss. Your saved words are never sent.",
  // Unpaid Gemini API tier (Spark plan) disclosure — concise first layer + expandable details.
  googleShort: "Free cloud tier: Google may review this text to improve its service. Don't send private IDs.",
  googleDetail: "Wordbridge currently runs on Firebase's free Spark tier (Gemini API unpaid terms). Google may use cloud-sent text to improve its products, and human reviewers may read it. Your saved My words are replaced with “…” before sending. So are names, phone numbers, medicines, allergies and conditions from your Emergency ID when Wordbridge spots them, but it can miss some, so check the text first. Voice and photos never leave your device.",
  offline: "You're offline, so Cloud help can't answer. Try describing it another way.",
  busy: "Cloud help is busy. Try again in a minute.",
  cloudFailed: "Cloud help couldn't answer this time. Try describing it another way.",
  empty: "No guesses found. Try another way to describe it.",
  again: "Try describing it another way, or pick what kind of word it is.",
  nothing: "Add words to My words, turn on Cloud help in Settings, or try the Interactive Demo.",
  declined: "Nothing was sent. Try describing it another way.",
  close: "Tap the word that is close to yours.",
};

const safeStorage = (() => {
  try { return localStorage; }
  catch {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
  }
})();
export const myWords = new MyWords(safeStorage);
export const emergencyStore = new EmergencyStore(safeStorage);

function readPref(key: string, fallback: string): string {
  try { return safeStorage.getItem(key) ?? fallback; }
  catch { return fallback; }
}
function writePref(key: string, value: string): void {
  try { safeStorage.setItem(key, value); }
  catch { /* private mode */ }
}
function readLanguagePref(): LanguagePref {
  const raw = readPref("wordbridge.language", "en");
  return LANGUAGE_OPTIONS.some((o) => o.code === raw) ? (raw as LanguagePref) : "en";
}
function readHemianopiaPref(): HemianopiaMode {
  const raw = readPref("wordbridge.hemianopia", "off");
  if (raw === "true" || raw === "left") return "left";
  if (raw === "right") return "right";
  return "off";
}
function readThemePref(): ThemePref {
  const raw = readPref("wordbridge.theme", "auto");
  if (raw === "alabaster" || raw === "obsidian" || raw === "sepia" || raw === "high-contrast") return raw;
  return "auto";
}
function readFontPref(): FontPref {
  const raw = readPref("wordbridge.font", "atkinson");
  if (raw === "spaced" || raw === "system") return raw;
  return "atkinson";
}

export const s = {
  screen: "home" as Screen,
  model: "unsupported" as ModelState,
  multimodal: false,
  speech: "unsupported" as SpeechState,
  progress: -1,
  ready: false,
  lookup: newLookup(),
  draft: "",
  interim: "",
  listening: false,
  shown: null as Shown | null,
  chosen: "",
  message: "",
  tone: "" as Tone,
  busy: "",
  holdingMessage: "",
  pending: null as RescueRequest | null,
  pendingPhrase: null as PhraseRequest | null,
  phrasePack: null as { word: string; pack: PhrasePack; ms: number; recorded: boolean; source?: Guess["source"] } | null,
  practice: null as { words: string[]; at: number; hints: number; shown: "" | "said" | "gave-up" } | null,
  /** Words found in this conversation. In memory only, given only to the on-device model, never part of a cloud request. */
  found: [] as string[],
  /** The word just saved: it completes the bridge on Home. */
  crossed: "",
  msg: "",
  msgOptions: null as { words: string; options: MessageOption[]; source: Guess["source"]; ms: number } | null,
  pendingMsg: null as MessageRequest | null,
  /** The message that was just copied. */
  copied: "",
  aiNote: readPref("wordbridge.aiNote", "false") === "true",
  closing: false,
  visualCue: null as LocalVisualCue | null,
  evalRows: { device: [] as EvalRow[], cloud: [] as EvalRow[], escalate: [] as EvalRow[] },
  evalRunning: "",
  // Evaluator /judge sandbox & Under the hood inspector state (isolated from patient screens unless opted in)
  demoId: "everyday-hit" as DemoScenarioId,
  demoMode: "replay" as "replay" | "live",
  demoStep: "initial" as "initial" | "close" | "preview" | "rescued",
  demoChosen: "",
  demoPhrasesOpen: false,
  demoEmergencyTest: false,
  inspectorOpen: false,
  showInspector: readPref("wordbridge.showInspector", "false") === "true",
  simulateOffline: false,
  /** Inspector-only policy; never stored, so exploring the demo can't change real consent. */
  simMode: null as CloudMode | null,
  partnerText: "",
  partnerFlipped: false,
  partnerHC: false,
  speechPace: (readPref("wordbridge.speechPace", "normal") === "slow" ? "slow" : "normal") as "normal" | "slow",
  voiceName: readPref("wordbridge.voiceName", ""),
  language: readLanguagePref(),
  pauseTolerant: readPref("wordbridge.pauseTolerant", "true") !== "false",
  autoSpeak: readPref("wordbridge.autoSpeak", "false") === "true",
  oneHanded: readPref("wordbridge.oneHanded", "false") === "true",
  hemianopia: readHemianopiaPref(),
  themePref: readThemePref(),
  fontPref: readFontPref(),
  earcons: readPref("wordbridge.earcons", "false") === "true",
  editingEmergency: false,
  quickReply: "",
  holdCode: "",
  boardPack: "core" as BoardPackId,
  boardPicked: "",
  painLevel: "" as PainLevel | "",
  painArea: "" as BodyAreaId | "",
  partnerSimplifyInput: "",
  hintMode: readPref("wordbridge.hintMode", "false") === "true",
  hintStep: {} as Record<string, number>,
  telemetry: null as Telemetry | null,
};
let listener: Listener | undefined;
let lastDebounceAt = 0;

function newLookup(): Lookup { return { parts: [], rejected: [], close: [], rescued: false, ctl: new AbortController() }; }
/** Leaving a word (home, settings, a new word, page hide) cancels its requests: a late answer or a 429 retry can't act. */
function abandon(): void {
  s.lookup.ctl.abort();
  s.lookup = newLookup();
  s.busy = "";
  s.holdingMessage = "";
  s.pending = null;
  s.pendingPhrase = null;
  s.phrasePack = null;
  s.pendingMsg = null;
  s.closing = false;
  s.visualCue = null;
}
export const cloudMode = (): CloudMode => s.simMode ?? getCloudMode();
export const isOnline = () => navigator.onLine && !s.simulateOffline;
const callOpts = (L: Lookup) => ({ signal: L.ctl.signal, timeout: getRuntimeConfig().cloudTimeoutMs || CLOUD_TIMEOUT_MS });
/** Every private word to hide before any cloud call: My words plus Emergency ID details. */
const privateWords = (): string[] => [...new Set([...myWords.list(), ...emergencyPrivateTerms(emergencyStore.get())])];
export const MODES: { v: CloudMode; t: string; d: string }[] = [
  { v: "ask", t: "Ask each time", d: "Show what would be sent. Send only when I tap." },
  { v: "always", t: "Always", d: "Use Cloud help automatically when local guesses miss." },
  { v: "never", t: "Never", d: "Nothing I say leaves this device." },
];

let version = 0;
const listeners = new Set<() => void>();
export const subscribe = (f: () => void) => { listeners.add(f); return () => void listeners.delete(f); };
export const getVersion = () => version;
/** Tells React that `s` changed. */
export function render(): void { version++; listeners.forEach((f) => f()); }
export function set(patch: Partial<typeof s>): void { Object.assign(s, patch); render(); }

/** One persistent live region: re-rendered role=status nodes aren't reliably announced. */
let liveTimer = 0;
function announce(t: string): void {
  const el = document.getElementById("live");
  if (!el) return;
  el.textContent = "";
  clearTimeout(liveTimer);
  liveTimer = window.setTimeout(() => { el.textContent = t; }, 100);
}

export function getSafety(cue: string, category?: Category): SafetyAssessment {
  return assessSafety(cue, category, getRuntimeConfig().extraMedicineKeywords);
}

function sourceText(g: Shown): string {
  const secs = `${(g.ms / 1000).toFixed(1)} s`;
  if (g.recorded) return `Recorded replay (${g.source === "on_device" ? "on this device" : "Cloud help"}, ${secs}).`;
  if (g.source === "mywords") return "From your saved words. Nothing was sent.";
  if (g.source === "on_device") return `On this device in ${secs}. Nothing was sent.`;
  return `Cloud help in ${secs}. Your saved words were not sent.`;
}

const THEME_META_COLOR: Record<Exclude<ThemePref, "auto">, string> = {
  alabaster: "#F1F3F8",
  obsidian: "#151821",
  sepia: "#ECE1CD",
  "high-contrast": "#1A1A1A",
};

function applyAccessibilityAttrs(): void {
  const root = document.documentElement;
  root.dataset.oneHanded = s.oneHanded ? "true" : "false";
  root.dataset.hemianopia = s.hemianopia;
  root.dataset.font = s.fontPref;
  if (s.themePref === "auto") {
    delete root.dataset.theme;
  } else {
    root.dataset.theme = s.themePref;
  }
  const metas = document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]');
  if (s.themePref !== "auto") {
    const col = THEME_META_COLOR[s.themePref];
    metas.forEach((m) => { m.content = col; });
  } else if (metas.length >= 2) {
    metas[0].content = "#F1F3F8";
    metas[1].content = "#151821";
  }
}

let earconCtx: AudioContext | null = null;
/** Opt-in, ultra-gentle Web Audio earcons (70–110ms soft sine, <=0.06 gain) + optional light haptic tap on Android. */
function playEarcon(kind: "start" | "stop" | "select"): void {
  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    try { navigator.vibrate(kind === "select" ? 12 : 16); } catch { /* ignore */ }
  }
  if (!s.earcons || typeof window === "undefined") return;
  const Ctor = (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext
    || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return;
  try {
    if (!earconCtx) earconCtx = new Ctor();
    if (earconCtx.state === "suspended") void earconCtx.resume();
    const now = earconCtx.currentTime;
    const osc = earconCtx.createOscillator();
    const gain = earconCtx.createGain();
    osc.type = "sine";
    const dur = kind === "select" ? 0.075 : 0.11;
    if (kind === "start") {
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.exponentialRampToValueAtTime(554, now + dur);
    } else if (kind === "stop") {
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.exponentialRampToValueAtTime(330, now + dur);
    } else {
      osc.frequency.setValueAtTime(523.25, now);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.055, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain);
    gain.connect(earconCtx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.01);
  } catch { /* audio blocked */ }
}

export function currentLangOption() {
  return LANGUAGE_OPTIONS.find((o) => o.code === s.language) ?? LANGUAGE_OPTIONS[0];
}

const SAMPLE_SIMPLIFY_TEXT = "Take 1 tablet 500 mg after meals twice a day for 5 days, and come back to Room 4 on Tuesday at 10:30 am. Do not drive if you feel dizzy.";
const related = (l: Lookup) => relatedWords(myWords.list(), l.parts.join(" "), (w) => myWords.getMeta(w), l.firstLetter, l.category);
export const saidAlone = (w: string) => (myWords.getMeta(w)?.practice?.known ?? 0) > 0;
export const messageText = (t: string) => (s.aiNote ? `${t}\n\n${AI_NOTE}` : t);

function go(screen: Screen, message = "", tone: Tone = ""): void {
  if (screen === "home" || screen === "settings") { abandon(); s.simMode = null; s.simulateOffline = false; }
  // One history entry above Home, so the phone's Back button goes Home instead of leaving the app.
  const leavingHome = s.screen === "home" && screen !== "home" && !history.state?.wordbridge;
  s.screen = screen; s.message = message; s.tone = tone; s.copied = "";
  const hashScreens: Partial<Record<Screen, string>> = { demo: "#/demo", card: "#/card", emergency: "#/emergency", partner: "#/partner", board: "#/board", practice: "#/practice", message: "#/message", words: "#/words" };
  const targetHash = hashScreens[screen];
  try {
    if (leavingHome) history.pushState({ ...history.state, wordbridge: true }, "", targetHash);
    if (targetHash && location.hash !== targetHash && !(screen === "demo" && location.pathname === "/judge")) {
      history.replaceState(history.state, "", targetHash);
    } else if (screen === "home" && ["#/demo", "#/judge", "#/card", "#/emergency", "#/partner", "#/board", "#/practice", "#/message", "#/words"].includes(location.hash.toLowerCase())) {
      history.replaceState(history.state, "", ["/judge", "/demo", "/card", "/emergency", "/partner", "/board", "/practice", "/message"].includes(location.pathname.toLowerCase()) ? "/" : location.pathname);
    }
  } catch { /* file:// or restricted origin */ }
  render();
  if (message) announce(message);
}

function show(g: Shown): void {
  const L = s.lookup;
  const check = verifyConstraints(g.cands, { firstLetter: L.firstLetter, category: L.category, syllables: L.syllables });
  s.shown = { ...g, cands: check.cands, verified: check.items, constraintNote: check.note };
  s.chosen = "";
  s.busy = "";
  s.holdingMessage = "";
  s.phrasePack = null;
  s.hintStep = {};
  const safety = getSafety(L.parts.join(" "), L.category);
  go("tiles");
  const safetyMsg = safety.level !== "none" ? ` Safety notice: ${safety.warning}` : "";
  announce(`${check.cands.length} guesses ready. ${sourceText(s.shown)}${safetyMsg}`);
}

/** label fits a half-width phone button; spoken says what is happening in full; holding shows a partner-readable card. */
function setBusy(label: string, spoken = label, holding = ""): void {
  s.busy = label;
  s.holdingMessage = holding;
  render();
  announce(spoken);
}

async function guess(): Promise<void> {
  if (s.busy) return;
  s.crossed = "";
  const L = s.lookup;
  const text = s.draft.trim();
  s.draft = text;
  const cue = composeCue({ text, category: L.category, firstLetter: L.firstLetter, syllables: L.syllables, language: s.language });
  if (!cue) return go(s.screen === "home" ? "home" : "describe", "Say or type a few words about it first.");
  if (L.parts.at(-1) !== cue) L.parts.push(cue);
  const online = isOnline();
  const plan = guessPlan({ consent: cloudMode() === "always", online, modelReady: s.model === "ready", hasMyWords: myWords.list().length > 0 });
  if (plan === "mywords-search") {
    const cands = searchMyWords(myWords.list(), cue, L.firstLetter);
    if (cands.length) {
      s.telemetry = {
        route: "MY_WORDS_ONLY", inferenceSource: "mywords", modelVersion: "local-storage", ms: 0,
        rawPayload: cue, redactedPayload: "(Nothing sent — matched local My words)", redactedWords: [], recorded: false,
      };
      return show({ cands, source: "mywords", ms: 0, route: "MY_WORDS_ONLY" });
    }
    if (cloudMode() === "ask" && online && !L.rescued) {
      const hidden = privateWords();
      s.pending = rescueRequest(tpl, L.parts, L.rejected, hidden, L.close);
      s.telemetry = {
        route: "ONLY_IN_CLOUD (awaiting consent)", inferenceSource: "pending", modelVersion: getRuntimeConfig().cloudModel, ms: 0,
        rawPayload: L.parts.join(" … "), redactedPayload: s.pending.prompt, redactedWords: hidden, recorded: false,
      };
      return go("send", "This device can't guess it, and your saved words don't have it.");
    }
    return go("describe", myWords.list().length ? COPY.empty : COPY.nothing);
  }
  const holding = plan.mode === "PREFER_ON_DEVICE" && s.model !== "ready"
    ? "Please give me a moment — asking Cloud help for my word."
    : "";
  setBusy("Thinking…", "Finding your word…", holding);
  try {
    // PREFER_ON_DEVICE can end up in the cloud with this same prompt, so it gets no saved words and no words found earlier.
    const mine = plan.mode === "PREFER_ON_DEVICE" ? privateWords() : [];
    const safeCue = redactMyWords(cue, mine);
    const prompt = fillPrompt(tpl, safeCue, { myWords: plan.includeMyWords ? related(L) : [], rejected: withoutMyWords(L.rejected, mine), close: withoutMyWords(L.close, mine), found: plan.mode === "ONLY_ON_DEVICE" ? s.found : [] });
    const g = await ask(guessModel(plan.mode), prompt, undefined, callOpts(L));
    if (s.lookup !== L) return;
    g.cands = g.cands.filter((c) => !L.rejected.includes(c) && !L.close.includes(c));
    s.telemetry = {
      route: plan.mode,
      inferenceSource: g.source,
      modelVersion: g.modelVersion ?? (g.source === "on_device" ? "gemini-nano" : getRuntimeConfig().cloudModel),
      ms: g.ms,
      rawPayload: cue,
      redactedPayload: g.source === "on_device" ? "(Nothing sent — stayed on device)" : prompt,
      redactedWords: mine,
      recorded: false,
    };
    s.busy = "";
    s.holdingMessage = "";
    return g.cands.length ? show({ ...g, route: plan.mode }) : go("describe", COPY.empty);
  } catch {
    if (s.lookup !== L) return;
    s.busy = "";
    s.holdingMessage = "";
    s.shown = null;
    return notIt(true);
  }
}

const FAILED = "Guessing didn't work this time.";
async function notIt(failed = false): Promise<void> {
  const L = s.lookup;
  L.rejected.push(...(s.shown?.cands ?? []).filter((c) => !L.close.includes(c)));
  s.closing = false;
  const next = nextAfterNotIt({ rescued: L.rescued, mode: cloudMode(), online: isOnline() });
  if (next === "offline") return go("describe", COPY.offline, "warn");
  if (next === "describe-again") return go("describe", failed ? `${FAILED} Try again, or describe it another way.` : COPY.again, failed ? "warn" : "");
  const hidden = privateWords();
  const req = rescueRequest(tpl, L.parts, L.rejected, hidden, L.close);
  s.telemetry = {
    route: "ONLY_IN_CLOUD",
    inferenceSource: "pending",
    modelVersion: getRuntimeConfig().cloudModel,
    ms: 0,
    rawPayload: L.parts.join(" … "),
    redactedPayload: req.prompt,
    redactedWords: hidden,
    recorded: false,
  };
  if (next === "confirm") { s.pending = req; return go("send", failed ? `${FAILED} You can ask Cloud help instead.` : ""); }
  return rescue(req);
}

/** The one cloud request for this word. In "ask" mode `req` is the object the send screen showed, so what's sent is what was shown. */
async function rescue(req: RescueRequest): Promise<void> {
  if (s.busy) return;
  s.crossed = "";
  const L = s.lookup;
  setBusy("Asking…", "Asking Cloud help…", "Please give me a moment — asking Cloud help for different guesses.");
  try {
    const g = await askCloudWithRetry(req.prompt, undefined, (p) => ask(cloudModel(), p, undefined, callOpts(L)), () => s.lookup === L && cloudMode() !== "never");
    L.rescued = true;
    if (s.lookup !== L) return;
    g.cands = g.cands.filter((c) => !L.rejected.includes(c) && !L.close.includes(c));
    s.telemetry = {
      route: "ONLY_IN_CLOUD",
      inferenceSource: g.source,
      modelVersion: g.modelVersion ?? getRuntimeConfig().cloudModel,
      ms: g.ms,
      rawPayload: L.parts.join(" … "),
      redactedPayload: req.prompt,
      redactedWords: privateWords(),
      recorded: false,
    };
    s.busy = ""; s.holdingMessage = ""; s.pending = null;
    return g.cands.length ? show({ ...g, route: "ONLY_IN_CLOUD" }) : go("describe", COPY.again);
  } catch (e) {
    if (s.lookup !== L) return;
    s.busy = ""; s.holdingMessage = ""; s.pending = null;
    const busy = (e as Error).message === "busy";
    return go("describe", busy ? COPY.busy : isOnline() ? COPY.cloudFailed : COPY.offline, "warn");
  }
}

/** Conversation Phrase Builder ("Help me say it"): tries on-device first, then consent-gated Cloud help with exact payload preview. */
/** Still where the sentences were asked for. If not, a late answer must not pull them away, least of all from Emergency ID. */
const onPhrases = (word: string) => s.chosen === word && (s.screen === "tiles" || s.screen === "phrase-send");
async function startPhraseBuilder(): Promise<void> {
  if (!s.chosen || s.busy) return;
  const L = s.lookup, word = s.chosen;
  let triedLocal = false;
  if (s.model === "ready") {
    triedLocal = true;
    const localReq = phraseBuilderRequest(word, L.parts.join(" … "), []);
    if (await runPhraseBuilder(localReq, word, false)) return;
    if (s.lookup !== L || !onPhrases(word)) return;
  }
  const mode = cloudMode();
  if (mode === "never") {
    if (triedLocal) go("tiles", "This device couldn't draft sentences this time, and Cloud help is set to Never in Settings.", "warn");
    return;
  }
  if (!isOnline()) {
    if (triedLocal) go("tiles", "This device couldn't draft sentences this time, and you're offline.", "warn");
    return;
  }
  const hidden = privateWords();
  const req = phraseBuilderRequest(word, L.parts.join(" … "), hidden);
  s.telemetry = {
    route: "ONLY_IN_CLOUD (Phrase Builder)",
    inferenceSource: "pending",
    modelVersion: getRuntimeConfig().cloudModel,
    ms: 0,
    rawPayload: `${word} | ${L.parts.join(" … ")}`,
    redactedPayload: req.prompt,
    redactedWords: hidden,
    recorded: false,
  };
  if (mode === "ask") {
    s.pendingPhrase = req;
    return go("phrase-send");
  }
  await runPhraseBuilder(req, word, true);
}

async function runPhraseBuilder(req: PhraseRequest, originalWord: string, cloud = true): Promise<boolean> {
  if (s.busy) return true;
  s.crossed = "";
  const L = s.lookup;
  setBusy("Drafting…", cloud ? "Asking Cloud help to draft sentences…" : "Drafting sentences on this device…", cloud ? `Please give me a moment — drafting sentences for “${originalWord}”.` : "");
  try {
    const call = (p: string) => askRawText(cloud ? cloudModel() : guessModel("ONLY_ON_DEVICE"), p, undefined, callOpts(L));
    const res = cloud
      ? await askCloudWithRetry(req.prompt, undefined, call, () => s.lookup === L && cloudMode() !== "never")
      : await call(req.prompt);
    if (s.lookup !== L) return true;
    if (!cloud && !res.text.trim()) {
      s.busy = "";
      s.holdingMessage = "";
      render();
      return false;
    }
    const pack = parsePhrasePack(res.text, originalWord, req.word !== originalWord.trim());
    s.phrasePack = { word: originalWord, pack, ms: res.ms, recorded: false, source: res.source };
    s.telemetry = {
      route: cloud ? "ONLY_IN_CLOUD (Phrase Builder)" : "ONLY_ON_DEVICE (Phrase Builder)",
      inferenceSource: res.source,
      modelVersion: res.modelVersion,
      ms: res.ms,
      rawPayload: `${originalWord} | ${L.parts.join(" … ")}`,
      redactedPayload: cloud ? req.prompt : "(Nothing sent — stayed on device)",
      redactedWords: cloud ? privateWords() : [],
      recorded: false,
    };
    s.busy = "";
    s.holdingMessage = "";
    s.pendingPhrase = null;
    if (!onPhrases(originalWord)) { render(); return true; } // kept with its word for when they come back
    go("tiles");
    announce(`Sentences ready for ${originalWord}.`);
    return true;
  } catch (e) {
    if (s.lookup !== L) return true;
    s.busy = "";
    s.holdingMessage = "";
    s.pendingPhrase = null;
    if (!cloud) { render(); return false; }
    if (!onPhrases(originalWord)) { render(); return true; }
    const busy = (e as Error).message === "busy";
    go("tiles", busy ? COPY.busy : isOnline() ? COPY.cloudFailed : COPY.offline, "warn");
    return true;
  }
}

function startPractice(): void {
  const words = practiceOrder(myWords.list(), (w) => myWords.getMeta(w)?.practice);
  s.practice = words.length ? { words, at: 0, hints: 0, shown: "" } : null;
}

/** On this device when it has a model (names stay in, nothing is sent). Otherwise Cloud help, with the same consent as guesses. */
async function writeMessage(): Promise<void> {
  if (s.busy) return;
  s.msgOptions = null;
  if (!s.msg.trim()) return go("message", "Write or say a few words first.");
  if (s.model === "ready" && await runMessage(messageRequest(messageTpl, s.msg, []), false)) return;
  if (s.screen !== "message") return;
  if (cloudMode() === "never") return go("message", "This needs Cloud help, and it is set to Never in Settings.", "warn");
  if (!isOnline()) return go("message", "You're offline, so Cloud help can't write this. Try again later.", "warn");
  const req = messageRequest(messageTpl, s.msg, privateWords());
  if (cloudMode() === "always") return void await runMessage(req, true);
  s.pendingMsg = req;
  go("message-send");
}

/** True when it is finished with (answered, or the person left). False means the on-device model had no usable answer. */
async function runMessage(req: MessageRequest, cloud: boolean): Promise<boolean> {
  const L = s.lookup;
  setBusy("Writing…", "Writing your message…", cloud ? "Please give me a moment. I'm writing a message." : "");
  let message = "", res: Awaited<ReturnType<typeof askRawText>> | undefined;
  try {
    const call = (p: string) => askRawText(cloud ? cloudModel() : guessModel("ONLY_ON_DEVICE"), p, undefined, callOpts(L));
    res = cloud ? await askCloudWithRetry(req.prompt, undefined, call, () => s.lookup === L && cloudMode() !== "never") : await call(req.prompt);
  } catch (e) {
    message = (e as Error).message === "busy" ? COPY.busy : "Cloud help couldn't write it this time. Try again.";
  }
  if (s.lookup !== L) return true;
  s.busy = "";
  s.holdingMessage = "";
  s.pendingMsg = null;
  const options = res ? parseMessages(res.text, req) : [];
  if (!options.length) {
    if (cloud) go("message", message || "Cloud help's answer didn't match your words. Try adding a word or two.", "warn");
    else render();
    return cloud;
  }
  s.msgOptions = { words: req.words, options, source: res!.source, ms: res!.ms };
  go("message");
  announce(`${options.length} messages ready.`);
  return true;
}

/** "One is close": ask again on this device only, near the guess they marked. */
async function closeTo(word: string): Promise<void> {
  if (s.busy) return;
  s.crossed = "";
  const L = s.lookup;
  s.closing = false;
  L.close = [word];
  L.rejected.push(...(s.shown?.cands ?? []).filter((c) => c !== word));
  setBusy("Thinking…", `Looking for words near ${word}…`);
  try {
    const prompt = fillPrompt(tpl, L.parts.join(" … "), { myWords: related(L), rejected: L.rejected, close: L.close, found: s.found });
    const g = await ask(guessModel("ONLY_ON_DEVICE"), prompt, undefined, callOpts(L));
    if (s.lookup !== L) return;
    g.cands = g.cands.filter((c) => !L.rejected.includes(c) && c !== word);
    s.telemetry = {
      route: "ONLY_ON_DEVICE",
      inferenceSource: g.source,
      modelVersion: g.modelVersion ?? "gemini-nano",
      ms: g.ms,
      rawPayload: `${L.parts.join(" … ")} (close to "${word}")`,
      redactedPayload: "(Nothing sent — stayed 100% on device)",
      redactedWords: [],
      recorded: false,
    };
    s.busy = "";
    return g.cands.length ? show({ ...g, route: "ONLY_ON_DEVICE" }) : go("describe", `No new guesses near “${word}”. Try describing it another way.`);
  } catch {
    if (s.lookup !== L) return;
    s.busy = "";
    return go("describe", `No new guesses near “${word}”. Try describing it another way.`);
  }
}

export function availableVoices(): SpeechSynthesisVoice[] {
  if (typeof speechSynthesis === "undefined") return [];
  try { return speechSynthesis.getVoices(); }
  catch { return []; }
}

function speakText(text: string, rateOverride?: number): void {
  const clean = text.trim();
  if (!clean) return;
  // Never let the mic transcribe Wordbridge's own spoken audio.
  if (s.listening) {
    listener?.release();
    s.listening = false;
    s.interim = "";
  }
  if (typeof speechSynthesis === "undefined") return;
  const doSpeak = (voices: SpeechSynthesisVoice[]) => {
    speechSynthesis.cancel();
    const lang = currentLangOption().speechLang;
    const voice = pickBestVoice(voices, lang, s.voiceName || undefined, !isOnline());
    const u = new SpeechSynthesisUtterance(clean);
    if (voice) u.voice = voice;
    u.lang = voice?.lang || lang;
    u.pitch = 1.0;
    u.rate = rateOverride ?? (s.speechPace === "slow" ? 0.75 : 0.95);
    speechSynthesis.speak(u);
  };
  const voices = availableVoices();
  if (voices.length) return doSpeak(voices);
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    speechSynthesis.removeEventListener?.("voiceschanged", finish);
    doSpeak(availableVoices());
  };
  speechSynthesis.addEventListener?.("voiceschanged", finish);
  window.setTimeout(finish, 250);
}

function speak(word: string): void {
  speakText(`I mean: ${word}`);
}

function speakRaw(sentence: string): void {
  speakText(sentence);
}

function downloadBlob(filename: string, content: string, type: string): void {
  const a = Object.assign(document.createElement("a"), {
    href: URL.createObjectURL(new Blob([content], { type })),
    download: filename,
  });
  a.click();
  URL.revokeObjectURL(a.href);
}

function toggleMic(): void {
  if (s.listening) { listener?.release(); s.listening = false; playEarcon("stop"); return render(); }
  if (typeof speechSynthesis !== "undefined") { try { speechSynthesis.cancel(); } catch { /* ignore */ } }
  const message = s.screen === "message";
  const before = (message ? s.msg : s.draft).trim();
  listener = new Listener(
    (text) => set({ interim: text, [message ? "msg" : "draft"]: [before, text].filter(Boolean).join(" ") }),
    (msg) => { s.listening = false; go(message ? "message" : s.screen === "home" ? "home" : "describe", msg, "warn"); },
    () => { s.listening = false; s.interim = ""; render(); },
    { lang: currentLangOption().speechLang, pauseTolerant: s.pauseTolerant },
  );
  s.listening = true; s.interim = ""; playEarcon("start"); render();
  listener.start();
}

const DEBOUNCED_ACTS = new Set(["tile", "audition-tile", "notit", "yes", "send-once", "phrase-send-once", "message-send-once", "practice-next", "practice-show", "quick-reply", "speak-word", "board-tile", "pain-level", "pain-area"]);

export async function act(act: string, v = ""): Promise<void> {
  // Stroke motor protection: ignore involuntary tremor/spastic repeat taps (<350 ms) in One-Handed mode.
  if (s.oneHanded && DEBOUNCED_ACTS.has(act)) {
    const now = Date.now();
    if (now - lastDebounceAt < 350) return;
    lastDebounceAt = now;
  }
  const L = s.lookup;
  switch (act) {
    case "find": abandon(); s.draft = ""; s.interim = ""; return go("describe");
    case "open-describe": return go("describe");
    case "cancel-wait": s.found = []; abandon(); return go("home", "Stopped waiting.");
    case "start-over": s.found = []; s.crossed = ""; s.draft = ""; return go("home", "Started over. The words you just found are still in My words.");
    case "demo": listener?.release(); s.listening = false; return go("demo");
    case "card": listener?.release(); s.listening = false; return go("card");
    case "emergency": listener?.release(); s.listening = false; s.editingEmergency = false; return go("emergency");
    case "partner": listener?.release(); s.listening = false; return go("partner");
    case "board": listener?.release(); s.listening = false; return go("board");
    case "practice": listener?.release(); s.listening = false; startPractice(); return go("practice");
    case "practice-stop": {
      const p = s.practice!;
      if (!p.at) return go("home");
      s.practice = { ...p, words: p.words.slice(0, p.at) };
      return go("practice");
    }
    case "practice-cue": return speakText(spokenCue(s.practice!.words[s.practice!.at], currentLangOption().speechLang.startsWith("en")), 0.75);
    case "practice-back": if (!s.practice) startPractice(); return go("practice");
    case "summary": return go("summary");
    case "words": return go("words");
    case "rm-photo": myWords.setMeta(v, { photo: undefined }); return go("words", `Removed the photo for “${v}”.`);
    case "practice-hint": s.practice!.hints++; return render();
    case "practice-show": s.practice!.shown = v as "said" | "gave-up"; return render();
    case "practice-next": {
      const p = s.practice!, word = p.words[p.at];
      const now = practised(myWords.getMeta(word)?.practice, v === "yes", p.hints, Date.now());
      myWords.setMeta(word, { practice: now });
      s.practice = { ...p, at: p.at + 1, hints: 0, shown: "" };
      return render();
    }
    case "message": listener?.release(); s.listening = false; s.interim = ""; return go("message");
    case "message-write": listener?.release(); s.listening = false; s.interim = ""; return writeMessage();
    case "message-send-once": return s.pendingMsg ? void await runMessage(s.pendingMsg, true) : undefined;
    case "message-send-no": s.pendingMsg = null; return go("message", "Nothing was sent.");
    case "message-copy":
      try { await navigator.clipboard.writeText(messageText(v)); return set({ copied: v }), announce("Copied."); }
      catch { return go("message", "Couldn't copy. Select the text and copy it yourself.", "warn"); }
    case "message-share": return navigator.share({ text: messageText(v) }).catch(() => {});
    case "toggle-ai-note": s.aiNote = !s.aiNote; writePref("wordbridge.aiNote", String(s.aiNote)); return render();
    case "board-pack": s.boardPack = v as BoardPackId; s.boardPicked = ""; render(); return announce(`Switched to ${getBoardPack(v).label}.`);
    case "board-tile": {
      const tile = getBoardPack(s.boardPack).tiles.find((t) => t.id === v);
      if (!tile) return;
      s.boardPicked = tile.id;
      playEarcon("select");
      speakRaw(tile.spoken);
      render();
      return announce(tile.spoken);
    }
    case "board-cue": {
      abandon();
      s.draft = v;
      s.interim = "";
      return go("describe", `Loaded “${v}” as a starting clue.`);
    }
    case "pain-level": {
      s.painLevel = s.painLevel === v ? "" : (v as PainLevel);
      if (s.painLevel === "none" || !s.painLevel) s.painArea = "";
      render();
      if (s.painLevel) announce(formatPainStatement(s.painLevel, s.painArea));
      return;
    }
    case "pain-area": {
      s.painArea = s.painArea === v ? "" : (v as BodyAreaId);
      render();
      if (s.painLevel) announce(formatPainStatement(s.painLevel, s.painArea));
      return;
    }
    case "pain-speak": {
      if (!s.painLevel) return;
      const st = formatPainStatement(s.painLevel, s.painArea);
      speakRaw(st);
      return announce(st);
    }
    case "pain-show": {
      if (!s.painLevel) return;
      const st = formatPainStatement(s.painLevel, s.painArea);
      s.partnerText = st;
      s.partnerFlipped = false;
      render();
      return announce(`Showing ${st} in large text.`);
    }
    case "pain-clear": {
      s.painLevel = "";
      s.painArea = "";
      render();
      return announce("Cleared pain check.");
    }
    case "simplify-sample": {
      s.partnerSimplifyInput = SAMPLE_SIMPLIFY_TEXT;
      render();
      return announce("Loaded example medical instructions.");
    }
    case "simplify-clear": {
      s.partnerSimplifyInput = "";
      render();
      return announce("Cleared instructions.");
    }
    case "speak-slow": {
      speakText(v, 0.75);
      return announce(v);
    }
    case "toggle-hint-mode": {
      s.hintMode = !s.hintMode;
      writePref("wordbridge.hintMode", String(s.hintMode));
      s.hintStep = {};
      if (s.hintMode) s.chosen = "";
      render();
      return announce(`Hint mode ${s.hintMode ? "enabled" : "disabled"}.`);
    }
    case "reveal-all-hints": {
      for (const word of s.shown?.cands ?? []) s.hintStep[word] = 2;
      render();
      return announce("All word guesses revealed.");
    }
    case "emg-speak": {
      const text = formatEmergencySpeech(emergencyStore.get());
      speakRaw(text);
      return announce(text);
    }
    case "emg-edit": s.editingEmergency = !s.editingEmergency; return render();
    case "emg-sample": {
      emergencyStore.save(SAMPLE_EMERGENCY_PROFILE);
      s.editingEmergency = false;
      return go("emergency", "Loaded sample Medical ID locally on this device (never sent).", "ok");
    }
    case "emg-clear": {
      if (!confirm("Clear your local Emergency & Medical ID from this device?")) return;
      emergencyStore.clear();
      s.editingEmergency = false;
      return go("emergency", "Cleared Emergency & Medical ID from this device.");
    }
    case "quick-reply": {
      const qr = QUICK_RESPONSES.find((q) => q.id === v);
      if (!qr) return;
      s.quickReply = qr.id;
      speakRaw(qr.spoken);
      render();
      return announce(qr.spoken);
    }
    case "hold-speak": {
      const spoken = formatDigitSpeech(s.holdCode);
      if (!spoken) return;
      speakRaw(spoken);
      return announce(spoken);
    }
    case "hold-show": {
      const spaced = formatSpacedCode(s.holdCode);
      if (!spaced) return;
      s.partnerText = spaced;
      s.partnerFlipped = false;
      render();
      return announce(`Showing ${spaced} in large text.`);
    }
    case "hold-clear": s.holdCode = ""; render(); return announce("Cleared held number.");
    case "set-lang": {
      if (!LANGUAGE_OPTIONS.some((o) => o.code === v)) return;
      s.language = v as LanguagePref;
      writePref("wordbridge.language", s.language);
      render();
      return announce(`Language set to ${currentLangOption().label}.`);
    }
    case "toggle-pause-tolerant": {
      s.pauseTolerant = !s.pauseTolerant;
      writePref("wordbridge.pauseTolerant", String(s.pauseTolerant));
      render();
      return announce(`Pause-tolerant listening ${s.pauseTolerant ? "enabled" : "disabled"}.`);
    }
    case "toggle-auto-speak": {
      s.autoSpeak = !s.autoSpeak;
      writePref("wordbridge.autoSpeak", String(s.autoSpeak));
      render();
      return announce(`Auto-speak on tile tap ${s.autoSpeak ? "enabled" : "disabled"}.`);
    }
    case "toggle-show-inspector": {
      s.showInspector = !s.showInspector;
      writePref("wordbridge.showInspector", String(s.showInspector));
      render();
      return announce(`Under-the-hood inspector on live screens ${s.showInspector ? "enabled" : "disabled"}.`);
    }
    case "toggle-one-handed": {
      s.oneHanded = !s.oneHanded;
      writePref("wordbridge.oneHanded", String(s.oneHanded));
      applyAccessibilityAttrs();
      render();
      return announce(`One-handed mode ${s.oneHanded ? "enabled" : "disabled"}.`);
    }
    case "set-hemianopia": {
      s.hemianopia = v === "left" || v === "right" ? v : "off";
      writePref("wordbridge.hemianopia", s.hemianopia);
      applyAccessibilityAttrs();
      render();
      return announce(`Visual anchor set to ${s.hemianopia}.`);
    }
    case "toggle-contrast": v = s.themePref === "high-contrast" ? "auto" : "high-contrast"; // falls through
    case "set-theme": {
      s.themePref = (v === "alabaster" || v === "obsidian" || v === "sepia" || v === "high-contrast") ? v : "auto";
      writePref("wordbridge.theme", s.themePref);
      applyAccessibilityAttrs();
      render();
      return announce(s.themePref === "high-contrast" ? "High contrast is on." : `Visual theme set to ${s.themePref}.`);
    }
    case "set-font": {
      s.fontPref = v === "system" ? "system" : v === "spaced" ? "spaced" : "atkinson";
      writePref("wordbridge.font", s.fontPref);
      applyAccessibilityAttrs();
      render();
      return announce(`Reading font set to ${s.fontPref === "system" ? "system sans-serif" : s.fontPref === "spaced" ? "extra-spaced anti-crowding" : "Atkinson Hyperlegible"}.`);
    }
    case "toggle-earcons": {
      s.earcons = !s.earcons;
      writePref("wordbridge.earcons", String(s.earcons));
      if (s.earcons) playEarcon("select");
      render();
      return announce(`Soft audio cues ${s.earcons ? "enabled" : "disabled"}.`);
    }
    case "toggle-inspector": s.inspectorOpen = !s.inspectorOpen; render(); return announce(s.inspectorOpen ? "Under the hood inspector opened." : "Under the hood inspector closed.");
    case "sim-mode": s.simMode = v as CloudMode; render(); return announce(`Cloud help policy set to ${v}.`);
    case "sim-offline": s.simulateOffline = !s.simulateOffline; render(); return announce(s.simulateOffline ? "Simulated offline mode enabled." : "Simulated offline mode disabled.");
    case "demo-mode": s.demoMode = v as "replay" | "live"; s.demoStep = "initial"; s.demoChosen = ""; s.demoPhrasesOpen = false; return render();
    case "demo-select": s.demoId = v as DemoScenarioId; s.demoStep = "initial"; s.demoChosen = ""; s.demoPhrasesOpen = false; s.demoEmergencyTest = false; s.message = ""; render(); return announce(`Selected demo scenario: ${getDemoScenario(v).title}.`);
    case "demo-emergency-toggle": s.demoEmergencyTest = !s.demoEmergencyTest; render(); return announce(s.demoEmergencyTest ? "Emergency and allergy safety gate triggered." : "Returned to medicine safety cue.");
    case "demo-step": s.demoStep = v as typeof s.demoStep; s.demoChosen = ""; render(); return announce(`Demo step updated.`);
    case "demo-send-once": s.demoStep = "rescued"; s.demoChosen = ""; render(); return announce("Recorded cloud rescue loaded.");
    case "demo-tile": {
      s.demoChosen = v;
      if (s.autoSpeak) speak(v);
      render();
      return announce(`Selected ${v}.`);
    }
    case "demo-phrases": s.demoPhrasesOpen = !s.demoPhrasesOpen; return render();
    case "demo-next": {
      const idx = DEMO_SCENARIOS.findIndex((x) => x.id === s.demoId);
      const next = DEMO_SCENARIOS[(idx + 1) % DEMO_SCENARIOS.length];
      s.demoId = next.id; s.demoStep = "initial"; s.demoChosen = ""; s.demoPhrasesOpen = false; s.demoEmergencyTest = false; s.message = "";
      render();
      return announce(`Scenario ${((idx + 1) % DEMO_SCENARIOS.length) + 1} of ${DEMO_SCENARIOS.length}: ${next.title}`);
    }
    case "show-partner": s.partnerText = v; s.partnerFlipped = false; render(); return announce(`Showing ${v} in large text for your partner.`);
    case "flip-partner": s.partnerFlipped = !s.partnerFlipped; render(); return announce(s.partnerFlipped ? "Flipped display 180 degrees for partner." : "Display orientation reset.");
    case "hc-partner": s.partnerHC = !s.partnerHC; render(); return announce(s.partnerHC ? "High contrast display enabled." : "Standard display enabled.");
    case "close-partner": s.partnerText = ""; s.partnerFlipped = false; render(); return;
    case "test-voice": {
      speakRaw("Hello, this is Wordbridge.");
      return;
    }
    case "speech-pace": {
      s.speechPace = v === "slow" ? "slow" : "normal";
      writePref("wordbridge.speechPace", s.speechPace);
      render();
      return announce(`Speaking pace set to ${s.speechPace === "slow" ? "slower and clearer" : "normal"}.`);
    }
    case "demo-run-live": {
      const sc = getDemoScenario(s.demoId);
      abandon();
      s.draft = sc.cue;
      s.lookup.category = sc.category;
      s.lookup.firstLetter = sc.firstLetter;
      for (const w of sc.savedWords) myWords.add(w);
      return go("describe", `Loaded “${sc.title}”. Tap Find my word to run.${sc.savedWords.length ? ` Sample words added to My words: ${sc.savedWords.join(", ")}. Remove them in Settings.` : ""}`);
    }
    case "send-once": return s.pending ? rescue(s.pending) : undefined;
    case "send-no": s.pending = null; return go("describe", COPY.declined);
    case "build-phrases": return startPhraseBuilder();
    case "phrase-send-once": return s.pendingPhrase ? void await runPhraseBuilder(s.pendingPhrase, s.chosen, true) : undefined;
    case "phrase-send-no": s.pendingPhrase = null; return go("tiles", COPY.declined);
    case "speak-word": speak(v); return announce(`I mean: ${v}`);
    case "audition-tile": {
      if (s.screen === "demo") s.demoChosen = v;
      else s.chosen = v;
      speak(v);
      render();
      return announce(`I mean: ${v}`);
    }
    case "speak-raw": speakRaw(v); return announce(v);
    case "save-phrases": {
      const pack = s.screen === "demo" ? getDemoScenario(s.demoId).phraseExample.pack : s.phrasePack?.pack;
      if (!pack) return;
      myWords.add(v, {
        category: s.screen === "demo" ? getDemoScenario(s.demoId).category : L.category,
        cue: s.screen === "demo" ? getDemoScenario(s.demoId).cue : ownWords(L.parts.at(-1) ?? ""),
        phrases: [pack.short, pack.polite, pack.backup].filter(Boolean),
      });
      s.message = `Saved “${v}” and its phrases to your Communication Card (on-device only).`;
      s.tone = "ok";
      render();
      return announce(s.message);
    }
    case "pick-saved": {
      const raw = s.draft.trim() || v;
      if (L.parts.at(-1) !== raw) L.parts.push(raw);
      s.telemetry = {
        route: "MY_WORDS_ONLY", inferenceSource: "mywords", modelVersion: "local-storage", ms: 0,
        rawPayload: raw, redactedPayload: "(Nothing sent — matched local My words)", redactedWords: [], recorded: false,
      };
      show({ cands: [v], source: "mywords", ms: 0, route: "MY_WORDS_ONLY" });
      s.chosen = v;
      if (s.autoSpeak) speak(v);
      render();
      return announce(`Selected ${v} from My words.`);
    }
    case "rm-word": {
      myWords.remove(v);
      s.message = `Removed “${v}” from My words.`;
      s.tone = "";
      render();
      return announce(s.message);
    }
    case "card-load-sample": {
      for (const item of SAMPLE_CARD_ENTRIES) myWords.add(item.word, item.meta);
      if (!myWords.getCaregiverNote()) myWords.setCaregiverNote(SAMPLE_CAREGIVER_NOTE);
      return go("card", "Loaded 3 local sample words onto your card (nothing sent).", "ok");
    }
    case "clear-photo": s.visualCue = null; return render();
    case "save-caregiver-note": {
      myWords.setCaregiverNote(v);
      return go("card", "Saved note locally on this device.", "ok");
    }
    case "card-print": window.print(); return;
    case "card-copy": {
      const card = buildCommunicationCard(myWords.list(), myWords.allMeta(), myWords.getCaregiverNote());
      try {
        await navigator.clipboard.writeText(formatCardPlainText(card));
        return go("card", "Copied Communication Card to clipboard.", "ok");
      } catch {
        return go("card", "Couldn't access clipboard. Use Export Markdown or Print instead.", "warn");
      }
    }
    case "card-md": {
      const card = buildCommunicationCard(myWords.list(), myWords.allMeta(), myWords.getCaregiverNote());
      downloadBlob(`wordbridge-card-${card.generatedAt}.md`, formatCardMarkdown(card), "text/markdown");
      return announce("Downloaded Communication Card as Markdown.");
    }
    case "card-json": {
      const card = buildCommunicationCard(myWords.list(), myWords.allMeta(), myWords.getCaregiverNote());
      downloadBlob(`wordbridge-card-${card.generatedAt}.json`, formatCardJSON(card), "application/json");
      return announce("Downloaded Communication Card as JSON.");
    }
    case "close-start": s.closing = true; s.chosen = ""; render(); return announce(COPY.close);
    case "close-cancel": s.closing = false; return render();
    case "home": listener?.release(); s.listening = false; s.draft = ""; s.msg = ""; s.msgOptions = null; s.interim = ""; return go("home");
    case "settings": listener?.release(); s.listening = false; return go("settings");
    case "describe": return go("describe");
    case "mic": return toggleMic();
    case "cat": L.category = L.category === v ? undefined : (v as Category); return render();
    case "letter": L.firstLetter = L.firstLetter === v ? undefined : v; return render();
    case "syl": L.syllables = L.syllables === v ? undefined : (v as SyllableHint); return render();
    case "sfa-stem": {
      const cur = s.draft.trimEnd();
      set({ draft: cur ? `${cur} ${v}` : v });
      requestAnimationFrame(() => {
        const ta = document.getElementById("cue") as HTMLTextAreaElement | null;
        ta?.focus();
        ta?.setSelectionRange(ta.value.length, ta.value.length);
      });
      return;
    }
    case "guess": if (s.listening) { listener?.release(); s.listening = false; } return guess();
    case "tile": {
      if (s.closing) return closeTo(v);
      if (s.hintMode) {
        const step = s.hintStep[v] ?? 0;
        if (step < 2) {
          s.hintStep[v] = step + 1;
          if (step + 1 === 2) {
            s.chosen = v;
            playEarcon("select");
            if (s.autoSpeak) speak(v);
            render();
            return announce(s.autoSpeak ? `I mean: ${v}` : `Revealed and selected ${v}.`);
          }
          playEarcon("select");
          render();
          return announce(buildWordHint(v).level2Text);
        }
      }
      s.chosen = v;
      playEarcon("select");
      if (s.autoSpeak) speak(v);
      render();
      return announce(s.autoSpeak ? `I mean: ${v}` : `Selected ${v}. Tap Speak to say it out loud.`);
    }
    case "yes": {
      myWords.add(s.chosen, {
        category: L.category,
        cue: ownWords(L.parts.at(-1) ?? ""),
        phrases: s.phrasePack?.word === s.chosen ? [s.phrasePack.pack.short, s.phrasePack.pack.polite] : undefined,
      });
      s.draft = ""; s.crossed = s.chosen; s.found = addFound(s.found, s.chosen);
      return go("home", `Saved “${s.chosen}” to My words and your Communication Card.`, "ok");
    }
    case "notit": return notIt();
    case "eval": return go("eval");
    case "eval-run": {
      const path = v as EvalPath;
      if (s.evalRunning || (path !== "device" && cloudMode() === "never")) return;
      const cues = (cueFile as { cues: Cue[] }).cues;
      s.evalRows[path] = [];
      s.evalRunning = `Running ${path}: 0/${cues.length}`; render();
      await runEval(path, cues, tpl, (r) => { s.evalRows[path].push(r); s.evalRunning = `Running ${path}: ${s.evalRows[path].length}/${cues.length}`; render(); });
      s.evalRunning = ""; render(); return announce(`Eval on ${path} finished.`);
    }
    case "eval-save": {
      const rows = s.evalRows[v as EvalPath];
      const json = JSON.stringify({ path: v, date: new Date().toISOString(), userAgent: navigator.userAgent, summary: summarize(rows), rows }, null, 1);
      return downloadBlob(`web-${v}-${new Date().toISOString().slice(0, 10)}.json`, json, "application/json");
    }
    case "clear-words": {
      const n = myWords.list().length;
      if (!confirm(`Delete all ${n} saved word${n === 1 ? "" : "s"} from this device? This can't be undone.`)) return;
      myWords.clear(); render(); return announce("My words cleared.");
    }
    case "get-model": {
      s.progress = 0; render();
      let ok = true;
      try {
        await downloadModel((f) => set({ progress: f }));
      } catch { ok = false; }
      s.progress = -1; await refresh();
      return ok ? undefined : announce("The on-device model didn't download. You can try again.");
    }
    case "install-speech": await installSpeech(); return refresh();
  }
}

export function saveEmergency(form: FormData): void {
  const field = (k: keyof EmergencyProfile) => String(form.get(k) ?? "");
  emergencyStore.save({
    name: field("name"), emergencyContact: field("emergencyContact"), bloodType: field("bloodType"), conditions: field("conditions"),
    allergies: field("allergies"), medications: field("medications"), notes: field("notes"),
  });
  s.editingEmergency = false;
  go("emergency", "Saved Emergency & Medical ID locally on this device (never sent).", "ok");
}

export function addWord(raw: string): void {
  const word = raw.trim();
  if (!word) return;
  const had = myWords.list().includes(word.toLowerCase());
  myWords.add(word);
  set({ message: had ? `“${word}” is already saved.` : `Added “${word}” locally on this device.`, tone: had ? "" : "ok" });
  announce(s.message);
}

export function chooseVoice(name: string): void {
  writePref("wordbridge.voiceName", name);
  set({ voiceName: name });
  announce(name ? `Voice set to ${name}.` : "Voice set to automatic natural voice.");
}

export function chooseCloud(mode: CloudMode): void {
  setCloudMode(mode);
  if (mode !== "never") initFirebase();
  render();
  announce(`Cloud help: ${MODES.find((m) => m.v === mode)?.t}.`);
}

export async function addWordPhoto(word: string, file: File): Promise<void> {
  try {
    myWords.setMeta(word, { photo: (await preprocessLocalImage(file, 360)).previewUrl });
    go("words", `Photo added for “${word}”. It stays on this device.`, "ok");
  } catch (e) {
    go("words", (e as Error).name === "QuotaExceededError" ? "This browser has no room for more photos. Remove one and try again." : "Couldn't use that picture. Try another one.", "warn");
  }
}

export async function addPhotoClue(file: File): Promise<void> {
  try {
    const cue = await describeImageLocally(file);
    set({ visualCue: cue, draft: cue.caption && !s.draft.trim() ? cue.caption : s.draft });
    announce(cue.note);
  } catch {
    go("describe", "Couldn't read that image locally.", "warn");
  }
}

export async function saveBackup(passphrase: string): Promise<void> {
  try {
    const file = await sealBackup(myWords.list().map((word) => ({ word, meta: myWords.getMeta(word) ?? {} })), passphrase);
    downloadBlob(`my-words-${localDay(Date.now())}.wordbridge`, file, "application/json");
    go("words", "Backup saved to your downloads. You need the passphrase to open it. Wordbridge can't recover it.", "ok");
  } catch (e) { go("words", (e as Error).message, "warn"); }
}

export async function restoreBackup(file: File, passphrase: string): Promise<void> {
  try {
    const entries = await openBackup(await file.text(), passphrase);
    myWords.restore(entries);
    go("words", `Restored ${entries.length} word${entries.length === 1 ? "" : "s"} on this device.`, "ok");
  } catch (e) {
    go("words", (e as Error).name === "QuotaExceededError" ? "This browser has no room for that backup. Nothing was changed." : (e as Error).message, "warn");
  }
}

export async function importCard(file: File): Promise<void> {
  try {
    const imported = parseCardImportJSON(await file.text());
    for (const item of imported.entries) myWords.add(item.word, item.meta);
    if (imported.caregiverNote) myWords.setCaregiverNote(imported.caregiverNote);
    go("card", `Imported ${imported.entries.length} word${imported.entries.length === 1 ? "" : "s"} locally on this device.`, "ok");
  } catch {
    go("card", "Couldn't import that file. Choose a Wordbridge Communication Card JSON export.", "warn");
  }
}

function checkInitialRoute(): void {
  const p = location.pathname.toLowerCase();
  const h = location.hash.toLowerCase();
  if (p === "/judge" || p === "/demo" || h === "#/judge" || h === "#/demo") {
    s.screen = "demo";
  } else if (p === "/card" || h === "#/card") {
    s.screen = "card";
  } else if (p === "/emergency" || h === "#/emergency") {
    s.screen = "emergency";
  } else if (p === "/partner" || h === "#/partner") {
    s.screen = "partner";
  } else if (p === "/board" || h === "#/board") {
    s.screen = "board";
  } else if (p === "/practice" || h === "#/practice") {
    startPractice();
    s.screen = "practice";
  } else if (h === "#/words") {
    s.screen = "words";
  } else if (p === "/message" || h === "#/message") {
    s.screen = "message";
  } else if (h === "" || h === "#/") {
    if (s.screen === "demo" || s.screen === "card" || s.screen === "emergency" || s.screen === "partner" || s.screen === "board" || s.screen === "practice" || s.screen === "message" || s.screen === "words") s.screen = "home";
  }
}

async function refresh(): Promise<void> {
  [s.model, s.speech, s.multimodal] = await Promise.all([modelState(), speechState(), hasLocalMultimodalNano()]);
  render();
  if (s.model === "ready" && !s.ready) { await warmUp(); s.ready = true; render(); }
}

let started = false;
/** Runs once, when the app first appears: page listeners, App Check, the offline worker, and what this device can do. */
export function start(): void {
  if (started) return;
  started = true;
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter" && (ev.metaKey || ev.ctrlKey) && (ev.target as HTMLElement).id === "cue") {
      ev.preventDefault();
      void act("guess");
    }
    if (ev.key === "Escape") {
      if (s.partnerText) { ev.preventDefault(); s.partnerText = ""; s.partnerFlipped = false; render(); return; }
      if (s.editingEmergency) { s.editingEmergency = false; render(); return; }
      if (s.closing) { s.closing = false; render(); return; }
      if (s.inspectorOpen) { s.inspectorOpen = false; render(); return; }
      if (s.screen === "send") { s.pending = null; go("describe", COPY.declined); return; }
      if (s.screen === "message-send") { s.pendingMsg = null; go("message", "Nothing was sent."); return; }
      if (s.screen === "phrase-send") { s.pendingPhrase = null; go("tiles", COPY.declined); return; }
    }
  });

  addEventListener("online", () => render());
  addEventListener("offline", () => render());
  addEventListener("popstate", () => {
    if (!["", "#/"].includes(location.hash)) return; // hashchange opens the screen it names
    s.partnerText = ""; s.partnerFlipped = false;
    void act("home"); checkInitialRoute(); render();
  });
  addEventListener("hashchange", () => { checkInitialRoute(); render(); });
  addEventListener("pagehide", () => { listener?.release(); s.listening = false; s.msg = ""; s.msgOptions = null; s.found = []; go("home"); });

  if (typeof speechSynthesis !== "undefined") {
    try {
      speechSynthesis.getVoices();
      speechSynthesis.addEventListener?.("voiceschanged", () => {
        if (s.screen === "settings") render();
      });
    } catch { /* ignore */ }
  }

  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    const isLocalDev = process.env.NODE_ENV !== "production" || location.hostname === "localhost" || location.hostname === "127.0.0.1" || location.hostname === "[::1]";
    if (isLocalDev) {
      const hadController = Boolean(navigator.serviceWorker.controller);
      navigator.serviceWorker.getRegistrations().then((regs) => Promise.all(regs.map((r) => r.unregister())))
        .then(() => typeof caches !== "undefined" ? caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith("wordbridge-")).map((k) => caches.delete(k)))) : undefined)
        .then(() => {
          if (hadController && !sessionStorage.getItem("wordbridge.swCleared")) {
            sessionStorage.setItem("wordbridge.swCleared", "1");
            location.reload();
          }
        })
        .catch(() => {});
    } else {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }

  setAppCheckOptions(appCheckOptions());
  if (cloudMode() !== "never") initFirebase(); // Never: nothing contacts Google, not even App Check
  applyAccessibilityAttrs();
  checkInitialRoute();
  render();
  refresh();
}
