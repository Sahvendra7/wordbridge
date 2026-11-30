// Wordbridge web app: describe a word → five guesses (on-device first) → tap to speak → "That's it" / "Not it".
import "./style.css";
import tpl from "../../shared/prompt.txt?raw";
import { fillPrompt, composeCue, rescueRequest, type Category, type RescueRequest } from "./prompt.ts";
import { guessPlan, nextAfterNotIt, type CloudMode } from "./route.ts";
import { isMedicineCue } from "./safety.ts";
import { MyWords, searchMyWords, withoutMyWords, redactMyWords } from "./mywords.ts";
import { ask, askCloudWithRetry, guessModel, cloudModel, initFirebase, warmUp, CLOUD_TIMEOUT_MS, type Guess } from "./ai.ts";
import { Listener } from "./speech.ts";
import { modelState, speechState, installSpeech, downloadModel, type ModelState, type SpeechState } from "./availability.ts";
import { getCloudMode, setCloudMode } from "./consent.ts";
import { appCheckOptions } from "./appcheck.ts";
import { runEval, summarize, type EvalRow, type EvalPath, type Cue } from "./eval.ts";
import { icon, type Icon } from "./icons.ts";
import cueFile from "../../eval/cues-v1.json";

type Shown = Omit<Guess, "source"> & { source: Guess["source"] | "mywords" };
/** rescued: this word already had its one cloud rescue. close: a guess the person marked as near the word. ctl: aborts its requests. */
type Lookup = { parts: string[]; category?: Category; firstLetter?: string; rejected: string[]; close: string[]; rescued: boolean; ctl: AbortController };
type Screen = "home" | "send" | "describe" | "tiles" | "settings" | "eval";
type Tone = "" | "ok" | "warn";

const CATEGORIES: Category[] = ["thing", "person", "place", "food", "action", "feeling", "medicine"];
const TITLES: Record<Screen, string> = { home: "Wordbridge", send: "Ask Cloud help", describe: "Describe the word", tiles: "Is it one of these?", settings: "Settings", eval: "Eval" };
const COPY = {
  cloud: "Cloud help sends what you said to Google's Gemini when the guesses on this device are wrong. Your saved words are never sent.",
  // The project uses the Gemini API's unpaid tier (Spark plan); its terms allow this use of what is sent.
  google: "Cloud help uses Google's free Gemini service. Google may use what is sent to improve its products, and people at Google may read it.",
  offline: "No connection, so cloud help can't answer. Try describing it another way.",
  busy: "Cloud help is busy. Try again in a minute.",
  cloudFailed: "Cloud help couldn't answer this time. Try describing it another way.",
  medicine: "Check with your doctor or pharmacist",
  empty: "No guesses. Try another way to describe it.",
  again: "Try describing it another way, or pick what kind of word it is.",
  nothing: "Wordbridge can't guess yet: the on-device model isn't ready and Cloud help can't be used (it's set to Never, or you're offline). Add words to My words, or change Cloud help in Settings.",
  declined: "Nothing was sent. Try describing it another way.",
  close: "Tap the guess that's close to your word.",
};
const LOGO = `<svg viewBox="0 0 32 32" aria-hidden="true" focusable="false"><rect x="3" y="8" width="11" height="11" rx="2.5" style="fill:var(--accent)"/><rect x="18" y="8" width="11" height="11" rx="2.5" style="fill:var(--chosen)"/><rect x="1" y="22" width="30" height="3.5" rx="1.75" style="fill:var(--accent)"/></svg>`;

// Blocked site data makes reading `localStorage` throw; the app must still load, keeping saved words in memory only.
const myWords = new MyWords((() => { try { return localStorage; } catch { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }; } })());
const s = {
  screen: "home" as Screen,
  model: "unsupported" as ModelState,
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
  pending: null as RescueRequest | null,
  closing: false,
  evalRows: { device: [] as EvalRow[], cloud: [] as EvalRow[], escalate: [] as EvalRow[] },
  evalRunning: "",
};
let listener: Listener | undefined;

function newLookup(): Lookup { return { parts: [], rejected: [], close: [], rescued: false, ctl: new AbortController() }; }
/** Leaving a word (home, settings, a new word, page hide) cancels its requests: a late answer or a 429 retry can't act. */
function abandon(): void { s.lookup.ctl.abort(); s.lookup = newLookup(); s.busy = ""; s.pending = null; s.closing = false; }
const callOpts = (L: Lookup) => ({ signal: L.ctl.signal, timeout: CLOUD_TIMEOUT_MS });
const esc = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const $ = (sel: string) => document.querySelector(sel) as HTMLElement;
const line = (i: Icon, t: string) => `<p class="route">${icon(i)}<span>${t}</span></p>`;
const MODES: { v: CloudMode; t: string; d: string }[] = [
  { v: "ask", t: "Ask each time", d: "Show me what would be sent, and send it only when I tap." },
  { v: "always", t: "Always", d: "Send without asking when the guesses are wrong or this device can't guess." },
  { v: "never", t: "Never", d: "Nothing I say leaves this device." },
];
const back = (act: string, label: string) => `<button class="quiet back" data-act="${act}">${icon("back")}${label}</button>`;

/** One persistent live region: re-rendered role=status nodes aren't reliably announced. */
let liveTimer = 0;
function announce(t: string): void {
  const el = $("#live");
  el.textContent = "";
  clearTimeout(liveTimer); // only the latest message is read, never a stale one
  liveTimer = window.setTimeout(() => { el.textContent = t; }, 100); // a timer, not rAF: rAF stalls when the page isn't painting
}

/** Where the guess came from and what left the device, in words (the person must never have to guess). */
function sourceText(g: Shown): string {
  const secs = `${(g.ms / 1000).toFixed(1)} s`;
  if (g.source === "mywords") return "From your saved words. Nothing you said was sent.";
  if (g.source === "on_device") return `Guessed on this device in ${secs}. Nothing you said was sent.`;
  return `Guessed by Cloud help (Google's Gemini) in ${secs}. Your saved words were not sent.`;
}

/** Before asking: where this guess will run, from the same guessPlan the guess uses. */
function routeNote(): string {
  const mode = getCloudMode(), consent = mode !== "never";
  const plan = guessPlan({ consent: mode === "always", online: navigator.onLine, modelReady: s.model === "ready", hasMyWords: myWords.list().length > 0 });
  if (plan === "mywords-search") {
    if (mode === "ask" && navigator.onLine) return line("cloud", "This browser can't guess on the device. If your saved words don't have it, you'll see what would be sent to Cloud help, and nothing goes until you tap Send.");
    if (!myWords.list().length && s.message !== COPY.nothing) return `<div class="note warn">${icon("alert")}<div class="grow"><span>${COPY.nothing}</span><button data-act="settings">Open settings</button></div></div>`;
    return line("book", consent ? "You're offline, so only your saved words are searched. Nothing you said is sent." : "Only your saved words are searched. Nothing you said leaves this device.");
  }
  if (plan.mode === "ONLY_ON_DEVICE") return line("device", mode === "ask" ? "Guesses run on this device. If they're wrong, you can ask Cloud help: you'll see exactly what would be sent first." : "Guesses run on this device. Nothing you said is sent.");
  return s.model === "ready"
    ? line("cloud", `Guesses run on this device first. If it can't answer, Cloud help sends what you said to Google's Gemini. ${COPY.google}`)
    : line("cloud", `Cloud help answers: what you said is sent to Google's Gemini. Your saved words are not. ${COPY.google}`);
}

function note(): string {
  if (!s.message) return "";
  const i = s.tone === "ok" ? icon("check") : s.tone === "warn" ? icon(navigator.onLine ? "alert" : "offline") : "";
  return `<p class="note ${s.tone}">${i}<span>${esc(s.message)}</span></p>`;
}

function readiness(): string {
  const mode = getCloudMode();
  const n = myWords.list().length;
  const row = (i: Icon, body: string) => `<li>${icon(i)}<div class="body">${body}</div></li>`;
  const model = s.model === "downloading" || s.progress >= 0
    ? `<label class="small"><b>Downloading the on-device model</b><progress max="1" value="${Math.max(s.progress, 0)}"></progress></label>`
    : s.model === "ready" ? `<b>On-device model ready</b><span class="small">${s.ready ? "Guesses run on this device." : "Getting ready…"}</span>`
    : s.model === "download" ? `<b>On-device model needs a one-time download</b><span class="small">Chrome downloads its built-in AI model once. It is large and can take a while.</span><button data-act="get-model">Get the on-device model</button>`
    : `<b>On-device model not available</b><span class="small">This browser can't run it. ${mode === "always" ? "Cloud help answers instead." : mode === "ask" ? "You can ask Cloud help for each word." : "With Cloud help set to Never, only your saved words can be searched."}</span>`;
  const speech = s.speech === "ready" ? `<b>Speech input ready</b><span class="small">Talk or type. Speech is recognised on this device.</span>`
    : s.speech === "install" ? `<b>Speech input needs Chrome's speech pack</b><span class="small">Speech stays on this device.</span><button data-act="install-speech">Install speech pack</button>`
    : `<b>Speech input not available</b><span class="small">This browser can't recognise speech on the device. You can type.</span>`;
  return `
    <section class="status" aria-labelledby="h-status">
      <h2 id="h-status">How guesses are made</h2>
      <ul>
        ${navigator.onLine ? "" : row("offline", `<b>You're offline</b><span class="small">Cloud help can't answer until you're back online.</span>`)}
        ${row("device", model)}
        ${row(mode === "never" ? "cloudOff" : "cloud", mode === "always"
          ? `<b>Cloud help: always</b><span class="small">When needed, what you said is sent to Google's Gemini. Your saved words never are. ${COPY.google}</span>`
          : mode === "ask" ? `<b>Cloud help: ask each time</b><span class="small">If the guesses are wrong, you'll see exactly what would be sent to Google's Gemini. Nothing goes until you tap Send.</span>`
          : `<b>Cloud help: never</b><span class="small">Nothing you say leaves this device.</span>`)}
        ${row("mic", speech)}
        ${row("book", n ? `<b>My words: ${n} saved</b><span class="small">Kept on this device and never sent.</span>` : `<b>No saved words yet</b><span class="small">Words you pick with “That's it” are saved here, on this device.</span>`)}
      </ul>
    </section>`;
}

function header(): string {
  const mode = getCloudMode();
  const state = !navigator.onLine ? `${icon("offline")}Offline` : `${icon(mode === "never" ? "cloudOff" : "cloud")}Cloud help: ${mode === "always" ? "always" : mode === "ask" ? "ask" : "never"}`;
  const tools = s.screen === "settings" || s.screen === "eval" ? (navigator.onLine ? "" : `<span class="route">${icon("offline")}Offline</span>`)
    : `<button class="quiet" data-act="settings"><span class="sr">Settings: </span>${state}${icon("settings", "wide")}</button>`;
  return `<button class="quiet brand" data-act="home">${LOGO}Wordbridge</button><div class="end">${tools}</div>`;
}

function render(): void {
  const L = s.lookup;
  const views: Record<Screen, () => string> = {
    home: () => `
      <div class="stack">
        <h1 tabindex="-1">Find the word you mean</h1>
        <p class="lede muted">Describe it in your own words. Wordbridge suggests up to five, and says the one you pick out loud.</p>
      </div>
      ${note()}
      <button class="primary huge" data-act="find">Find a word</button>
      ${readiness()}`,
    send: () => {
      const r = s.pending!;
      const busy = s.busy ? `disabled aria-busy="true"` : "";
      return `
      <div class="stack">
        <h1 tabindex="-1">Ask Cloud help for this word?</h1>
        <p class="lede">Cloud help sends this to Google's Gemini once, to get different guesses.</p>
      </div>
      ${note()}
      <section class="payload" aria-labelledby="h-sent">
        <h2 id="h-sent">${icon("cloud")}What will be sent</h2>
        <dl>
          <dt>What you said</dt><dd>“${esc(r.said)}”</dd>
          ${r.turnedDown.length ? `<dt>Guesses you turned down</dt><dd>${esc(r.turnedDown.join(", "))}</dd>` : ""}
          ${r.close.length ? `<dt>Close to your word</dt><dd>${esc(r.close.join(", "))}</dd>` : ""}
        </dl>
        ${r.hidden ? `<p class="small">A saved word was taken out and is shown as “…”.</p>` : ""}
        <details><summary>See the full text</summary><pre>${esc(r.prompt)}</pre></details>
      </section>
      <p class="route">${icon("shield")}<span>Never sent: your saved words, your voice, and your other lookups.</span></p>
      <p class="route">${icon("alert")}<span>${COPY.google}</span></p>
      <div class="actionbar">
        <button class="primary" data-act="send-once" ${busy}>${s.busy ? `${icon("loader", "spin")}${esc(s.busy)}` : "Send this once"}</button>
        <button data-act="send-no" ${busy}>Not now</button>
      </div>
      <p class="small">Change how Cloud help asks in Settings: Ask each time, Always, or Never.</p>`;
    },
    describe: () => `
      ${back("home", "Back")}
      <h1 tabindex="-1">Describe the word</h1>
      ${note()}
      ${routeNote()}
      ${s.speech === "ready" ? `<div><button class="mic ${s.listening ? "on" : ""}" data-act="mic">${icon(s.listening ? "stop" : "mic")}${s.listening ? "Stop listening" : "Tap and talk"}</button>
        <p class="interim" aria-live="polite">${esc(s.interim)}</p></div>` : `<p class="small">${s.speech === "install" ? "Speech input needs Chrome's speech pack. Install it from the home screen, or type." : "Speech input isn't available in this browser. You can type."}</p>`}
      <div>
        <label for="cue">What you said <span class="hint">(you can change it)</span></label>
        <textarea id="cue" rows="3" placeholder="the thing… you cut bread with">${esc(s.draft)}</textarea>
      </div>
      <div role="group" aria-labelledby="l-cat">
        <p class="label" id="l-cat">It's a… <span class="hint">(optional)</span></p>
        <div class="chips">${CATEGORIES.map((c) => `<button data-act="cat" data-v="${c}" aria-pressed="${L.category === c}">${c}</button>`).join("")}</div>
      </div>
      <div role="group" aria-labelledby="l-letter">
        <p class="label" id="l-letter">It starts with… <span class="hint">(optional)</span></p>
        <div class="letters">${[..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].map((l) => `<button data-act="letter" data-v="${l}" aria-pressed="${L.firstLetter === l}">${l}</button>`).join("")}</div>
      </div>
      <div class="actionbar"><button class="primary huge" data-act="guess" ${s.busy ? `disabled aria-busy="true"` : ""}>${s.busy ? `${icon("loader", "spin")}${esc(s.busy)}` : "Find it"}</button></div>`,
    tiles: () => {
      const g = s.shown!;
      const med = isMedicineCue(L.parts.join(" "), L.category);
      const next = nextAfterNotIt({ rescued: L.rescued, mode: getCloudMode(), online: navigator.onLine });
      const canClose = s.model === "ready" && g.cands.length > 1;
      return `
      ${back("describe", "Change what I said")}
      <div class="stack">
        <h1 tabindex="-1">Is it one of these?</h1>
        <p class="cue">You said “${esc(L.parts.at(-1) ?? "")}”</p>
        ${line(g.source === "in_cloud" ? "cloud" : g.source === "mywords" ? "book" : "device", sourceText(g))}
      </div>
      ${med ? `<p class="note warn" role="note">${icon("alert")}<span>${COPY.medicine}</span></p>` : ""}
      ${s.closing ? `<p class="note">${icon("alert")}<span>${COPY.close}</span></p>` : `<p class="small">Tap a word to hear it. Then tap “That's it”.</p>`}
      <div class="tiles">${g.cands.map((w, i) => `<button class="tile ${s.chosen === w ? "chosen" : ""}" style="--i:${i}" aria-pressed="${s.chosen === w}" data-act="tile" data-v="${esc(w)}" ${s.closing ? `aria-label="${esc(w)}: mark as close"` : ""}><span>${esc(w)}${med ? `<small>${COPY.medicine}</small>` : ""}</span>${s.chosen === w ? `<span class="tag" aria-hidden="true">${icon("check")}Chosen</span>` : icon("speaker")}</button>`).join("")}</div>
      ${s.closing ? "" : next === "escalate" ? `<p class="small">“Not it” asks Cloud help, which sends what you said to Google's Gemini.</p>`
        : next === "confirm" ? `<p class="small">“Not it” lets you ask Cloud help. You'll see exactly what would be sent first.</p>` : ""}
      ${s.closing ? `<div class="actionbar"><button data-act="close-cancel">Cancel</button></div>` : `
      <div class="actionbar">
        <button class="primary" data-act="yes" ${s.chosen ? "" : "disabled"}>That's it</button>
        <button data-act="notit" ${s.busy ? `disabled aria-busy="true"` : ""}>${s.busy ? `${icon("loader", "spin")}${esc(s.busy)}` : "Not it"}</button>
      </div>
      ${canClose ? `<button class="quiet" data-act="close-start" ${s.busy ? "disabled" : ""}>One is close</button>` : ""}`}`;
    },
    settings: () => {
      const words = myWords.list();
      return `
      ${back("home", "Back")}
      <h1 tabindex="-1">Settings</h1>
      <section aria-labelledby="h-cloud">
        <h2 id="h-cloud">Cloud help</h2>
        <p class="small" id="d-cloud">${esc(COPY.cloud)} ${esc(COPY.google)}</p>
        <fieldset class="choices" aria-describedby="d-cloud"><legend class="sr">Cloud help</legend>
          ${MODES.map((m) => `<label class="choice"><input type="radio" name="cloud" value="${m.v}" data-act="cloud-mode" data-v="${m.v}" ${getCloudMode() === m.v ? "checked" : ""}><span><b>${m.t}</b><span class="small">${m.d}</span></span></label>`).join("")}
        </fieldset>
      </section>
      <section aria-labelledby="h-words">
        <h2 id="h-words">My words</h2>
        <p class="small">Names, places and medicines you often need. They stay on this device and are never sent.</p>
        <form class="inline" data-form="add-word"><label class="sr" for="newword">Add a word</label><input type="text" id="newword" placeholder="Meera" required autocomplete="off" enterkeyhint="done"><button type="submit" id="add-word">Add</button></form>
        ${words.length ? `<ul class="words" aria-label="Saved words">${words.map((w) => `<li>${esc(w)}</li>`).join("")}</ul>
        <button data-act="clear-words">Clear all My words</button>` : `<p class="empty">No saved words yet.</p>`}
      </section>
      <section aria-labelledby="h-about">
        <h2 id="h-about">About</h2>
        <p class="small">Wordbridge is a word-finding aid for conversation, not therapy. Guesses run on this device first; Cloud help is used only as you set it here.</p>
        <button data-act="eval">Run the 40-cue eval (for judges)</button>
      </section>`;
    },
    eval: () => {
      const never = getCloudMode() === "never";
      const row = (name: string, rows: EvalRow[]) => {
        if (!rows.length) return `<tr><th>${name}</th><td colspan="4">not run</td></tr>`;
        const m = summarize(rows);
        return `<tr><th>${name}</th><td>${m.hits}/${m.n}</td><td>${(m.top5 * 100).toFixed(1)}%</td><td>${(m.medianMs / 1000).toFixed(2)} s</td><td>${esc(Object.entries(m.sources).map(([k, v]) => `${k} ${v}`).join(", "))}</td></tr>`;
      };
      return `
      ${back("settings", "Back")}
      <h1 tabindex="-1">Eval: 40 cues</h1>
      <p class="small">The published set (eval/cues-v1.json): synthetic cues written by the team, not from people with aphasia. A hit means a correct word is in the top 5. Bare v1 prompt, no My words. Source comes from the SDK's <code>inferenceSource</code>.</p>
      <p class="route">${icon(never ? "cloudOff" : "cloud")}<span>${never ? "Cloud help is set to Never, so the cloud runs are off." : `The cloud runs send the 40 published test cues (nothing you said, no saved words) to Google's Gemini. ${COPY.google}`}</span></p>
      <div class="inline"><button data-act="eval-run" data-v="device" ${s.evalRunning ? "disabled" : ""}>Run on this device</button>
      <button data-act="eval-run" data-v="cloud" ${s.evalRunning || never ? "disabled" : ""}>Run in the cloud (about 3 min)</button>
      <button data-act="eval-run" data-v="escalate" ${s.evalRunning || never ? "disabled" : ""}>Device, then Cloud help on a miss</button></div>
      <p class="small">“Device, then Cloud help on a miss” replays the app: on-device first; when the right word isn't in the five, it acts as if the person tapped “Not it” and asks the cloud once with the words they turned down. <code>on_device</code> rows were answered without anything leaving this device.</p>
      ${s.evalRunning ? `<p class="route">${icon("loader", "spin")}<span>${esc(s.evalRunning)}</span></p>` : ""}
      <div class="scroll"><table class="eval"><thead><tr><th>Path</th><th>Hits</th><th>Top-5</th><th>Median</th><th>Source</th></tr></thead>
      <tbody>${row("On this device", s.evalRows.device)}${row("Cloud", s.evalRows.cloud)}${row("Device, then cloud on a miss", s.evalRows.escalate)}</tbody></table></div>
      ${s.evalRunning ? "" : (["device", "cloud", "escalate"] as const).filter((p) => s.evalRows[p].length).map((p) => `<button class="quiet" data-act="eval-save" data-v="${p}">Download ${p} results (JSON)</button>`).join("")}`;
    },
  };
  const f = document.activeElement as HTMLElement | null;
  const key = f?.dataset.act ? `[data-act="${f.dataset.act}"]${f.dataset.v ? `[data-v="${CSS.escape(f.dataset.v)}"]` : ""}` : f?.id ? `#${f.id}` : "";
  const app = $("#app");
  const sameScreen = app.dataset.screen === s.screen;
  const ta = $("#cue") as HTMLTextAreaElement | null;
  if (ta && sameScreen) s.draft = ta.value; // a background re-render (model warm-up) must not wipe what they typed
  $("#bar").innerHTML = header();
  app.innerHTML = views[s.screen]();
  app.dataset.screen = s.screen;
  app.classList.toggle("entering", !sameScreen); // tiles animate in once, not on every tap
  document.title = s.screen === "home" ? "Wordbridge" : `${TITLES[s.screen]} · Wordbridge`;
  if (!sameScreen) window.scrollTo(0, 0);
  // Re-rendering replaces every element, so put keyboard focus back (or on the new screen's heading).
  const el = ((sameScreen && key && document.querySelector(key)) || (!sameScreen && app.querySelector("h1")) || null) as HTMLElement | null;
  el?.focus();
  if (el instanceof HTMLTextAreaElement) el.selectionStart = el.value.length;
}

function go(screen: Screen, message = "", tone: Tone = ""): void {
  if (screen === "home" || screen === "settings") abandon(); // neither screen leads back into the word, so drop it
  s.screen = screen; s.message = message; s.tone = tone; render();
  if (message) announce(message);
}
function show(g: Shown): void { s.shown = g; s.chosen = ""; s.busy = ""; go("tiles"); }
/** label fits a half-width phone button; spoken says what is happening in full. */
function setBusy(label: string, spoken = label): void { s.busy = label; render(); announce(spoken); }

async function guess(): Promise<void> {
  if (s.busy) return; // Enter repeat or double tap: one request at a time
  const L = s.lookup;
  const text = ($("#cue") as HTMLTextAreaElement | null)?.value.trim() ?? s.draft;
  s.draft = text;
  const cue = composeCue({ text, category: L.category, firstLetter: L.firstLetter });
  if (!cue) return go("describe", "Say or type a few words about it first.");
  if (L.parts.at(-1) !== cue) L.parts.push(cue); // tapping Find it again with the same words must not repeat them in what's sent
  const plan = guessPlan({ consent: getCloudMode() === "always", online: navigator.onLine, modelReady: s.model === "ready", hasMyWords: myWords.list().length > 0 });
  if (plan === "mywords-search") {
    const cands = searchMyWords(myWords.list(), cue, L.firstLetter);
    if (cands.length) return show({ cands, source: "mywords", ms: 0 });
    if (getCloudMode() === "ask" && navigator.onLine && !L.rescued) {
      s.pending = rescueRequest(tpl, L.parts, L.rejected, myWords.list(), L.close);
      return go("send", "This device can't guess it, and your saved words don't have it.");
    }
    return go("describe", myWords.list().length ? COPY.empty : COPY.nothing);
  }
  setBusy("Thinking…");
  try {
    // PREFER_ON_DEVICE may fall back to the cloud, so it never carries saved words (guessPlan keeps My words out of its prompt).
    const mine = plan.mode === "PREFER_ON_DEVICE" ? myWords.list() : [];
    const prompt = fillPrompt(tpl, redactMyWords(cue, mine), { myWords: plan.includeMyWords ? myWords.list() : [], rejected: withoutMyWords(L.rejected, mine), close: withoutMyWords(L.close, mine) });
    const g = await ask(guessModel(plan.mode), prompt, undefined, callOpts(L));
    if (s.lookup !== L) return; // they started another word meanwhile: drop this answer
    g.cands = g.cands.filter((c) => !L.rejected.includes(c) && !L.close.includes(c));
    s.busy = "";
    return g.cands.length ? show(g) : go("describe", COPY.empty);
  } catch {
    if (s.lookup !== L) return; // a stale failure must not start a cloud rescue for a newer word
    s.busy = "";
    s.shown = null; // nothing was shown, so nothing is rejected
    return notIt(true); // a failure counts as a miss, but must not read as "your description was wrong"
  }
}

const FAILED = "Guessing didn't work this time.";
async function notIt(failed = false): Promise<void> {
  const L = s.lookup;
  L.rejected.push(...(s.shown?.cands ?? []).filter((c) => !L.close.includes(c)));
  s.closing = false;
  const next = nextAfterNotIt({ rescued: L.rescued, mode: getCloudMode(), online: navigator.onLine });
  if (next === "offline") return go("describe", COPY.offline, "warn");
  if (next === "describe-again") return go("describe", failed ? `${FAILED} Try again, or describe it another way.` : COPY.again, failed ? "warn" : "");
  // The cue history, turned-down and close guesses, with saved words removed (Nano's guesses can echo them).
  const req = rescueRequest(tpl, L.parts, L.rejected, myWords.list(), L.close);
  if (next === "confirm") { s.pending = req; return go("send", failed ? `${FAILED} You can ask Cloud help instead.` : ""); }
  return rescue(req);
}

/** The one cloud request for this word. In "ask" mode `req` is the object the send screen showed, so what's sent is what was shown. */
async function rescue(req: RescueRequest): Promise<void> {
  if (s.busy) return; // Send this once: never a second request from a repeat tap or key press
  const L = s.lookup;
  setBusy("Asking…", "Asking Cloud help…");
  try {
    // A 429 retry goes only if this word is still current and Cloud help wasn't switched to Never meanwhile.
    const g = await askCloudWithRetry(req.prompt, undefined, (p) => ask(cloudModel(), p, undefined, callOpts(L)), () => s.lookup === L && getCloudMode() !== "never");
    L.rescued = true;
    if (s.lookup !== L) return;
    g.cands = g.cands.filter((c) => !L.rejected.includes(c) && !L.close.includes(c));
    s.busy = ""; s.pending = null;
    return g.cands.length ? show(g) : go("describe", COPY.again);
  } catch (e) {
    if (s.lookup !== L) return;
    s.busy = ""; s.pending = null;
    const busy = (e as Error).message === "busy";
    return go("describe", busy ? COPY.busy : navigator.onLine ? COPY.cloudFailed : COPY.offline, "warn");
  }
}

/** "One is close": ask again on this device only, near the guess they marked. The other guesses count as turned down. */
async function closeTo(word: string): Promise<void> {
  if (s.busy) return;
  const L = s.lookup;
  s.closing = false;
  L.close = [word];
  L.rejected.push(...(s.shown?.cands ?? []).filter((c) => c !== word));
  setBusy("Thinking…", `Looking for words near ${word}…`);
  try {
    const prompt = fillPrompt(tpl, L.parts.join(" … "), { myWords: myWords.list(), rejected: L.rejected, close: L.close });
    const g = await ask(guessModel("ONLY_ON_DEVICE"), prompt);
    if (s.lookup !== L) return;
    g.cands = g.cands.filter((c) => !L.rejected.includes(c) && c !== word);
    s.busy = "";
    return g.cands.length ? show(g) : go("describe", `No new guesses near “${word}”. Try describing it another way.`);
  } catch {
    if (s.lookup !== L) return;
    s.busy = "";
    return go("describe", `No new guesses near “${word}”. Try describing it another way.`);
  }
}

function speak(word: string): void {
  speechSynthesis.cancel();
  speechSynthesis.speak(new SpeechSynthesisUtterance(`I mean: ${word}`));
}

function toggleMic(): void {
  if (s.listening) { listener?.release(); s.listening = false; return render(); }
  const before = (($("#cue") as HTMLTextAreaElement | null)?.value ?? s.draft).trim();
  listener = new Listener(
    (text) => { s.interim = text; s.draft = [before, text].filter(Boolean).join(" "); const ta = $("#cue") as HTMLTextAreaElement | null; if (ta) ta.value = s.draft; $(".interim") && ($(".interim").textContent = text); },
    (msg) => { s.listening = false; go("describe", msg, "warn"); },
    () => { s.listening = false; s.interim = ""; render(); }, // Chrome stopped by itself: show "Tap and talk" again, keep the text
  );
  s.listening = true; s.interim = ""; render();
  listener.start();
}

document.addEventListener("click", async (ev) => {
  const el = (ev.target as HTMLElement).closest("[data-act]") as HTMLElement | null;
  if (!el) return;
  const v = el.dataset.v ?? "";
  const L = s.lookup;
  switch (el.dataset.act) {
    case "find": abandon(); s.draft = ""; s.interim = ""; return go("describe");
    case "send-once": return s.pending ? rescue(s.pending) : undefined;
    case "send-no": s.pending = null; return go("describe", COPY.declined);
    case "close-start": s.closing = true; s.chosen = ""; render(); return announce(COPY.close);
    case "close-cancel": s.closing = false; return render();
    case "home": listener?.release(); s.listening = false; return go("home");
    case "settings": listener?.release(); s.listening = false; return go("settings");
    case "describe": return go("describe");
    case "mic": return toggleMic();
    case "cat": s.draft = ($("#cue") as HTMLTextAreaElement).value; L.category = L.category === v ? undefined : (v as Category); return render();
    case "letter": s.draft = ($("#cue") as HTMLTextAreaElement).value; L.firstLetter = L.firstLetter === v ? undefined : v; return render();
    case "guess": if (s.listening) { listener?.release(); s.listening = false; } return guess();
    case "tile": if (s.closing) return closeTo(v); s.chosen = v; speak(v); return render();
    case "yes": myWords.add(s.chosen); return go("home", `Saved “${s.chosen}” to My words.`, "ok");
    case "notit": return notIt();
    case "eval": return go("eval");
    case "eval-run": {
      const path = v as EvalPath;
      if (s.evalRunning || (path !== "device" && getCloudMode() === "never")) return; // Never means no cloud request, benchmarks included
      const cues = (cueFile as { cues: Cue[] }).cues;
      s.evalRows[path] = [];
      s.evalRunning = `Running ${path}: 0/${cues.length}`; render();
      await runEval(path, cues, tpl, (r) => { s.evalRows[path].push(r); s.evalRunning = `Running ${path}: ${s.evalRows[path].length}/${cues.length}`; render(); });
      s.evalRunning = ""; render(); return announce(`Eval on ${path} finished.`);
    }
    case "eval-save": {
      // Same shape as eval/results/*.json, plus the run's context so a committed file can be checked.
      const rows = s.evalRows[v as EvalPath];
      const json = JSON.stringify({ path: v, date: new Date().toISOString(), userAgent: navigator.userAgent, summary: summarize(rows), rows }, null, 1);
      const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([json], { type: "application/json" })), download: `web-${v}-${new Date().toISOString().slice(0, 10)}.json` });
      a.click(); return URL.revokeObjectURL(a.href);
    }
    case "clear-words": {
      const n = myWords.list().length;
      if (!confirm(`Delete all ${n} saved word${n === 1 ? "" : "s"} from this device? This can't be undone.`)) return;
      myWords.clear(); render(); return announce("My words cleared.");
    }
    case "get-model": {
      s.progress = 0; render();
      let ok = true;
      try { await downloadModel((f) => { s.progress = f; const p = document.querySelector("progress"); if (p) p.value = f; }); } catch { ok = false; }
      s.progress = -1; await refresh();
      return ok ? undefined : announce("The on-device model didn't download. You can try again.");
    }
    case "install-speech": await installSpeech(); return refresh();
  }
});
document.addEventListener("submit", (ev) => {
  const form = ev.target as HTMLFormElement;
  if (form.dataset.form !== "add-word") return;
  ev.preventDefault();
  const word = ($("#newword") as HTMLInputElement).value.trim();
  const had = myWords.list().includes(word.toLowerCase());
  myWords.add(word);
  render();
  announce(had ? `“${word}” is already saved.` : `Added “${word}”.`);
});
document.addEventListener("change", (ev) => {
  const el = ev.target as HTMLInputElement;
  if (el.dataset.act === "cloud-mode") { setCloudMode(el.value as CloudMode); render(); announce(`Cloud help: ${MODES.find((m) => m.v === el.value)?.t}.`); }
});
document.addEventListener("keydown", (ev) => {
  // Ctrl/Cmd+Enter in the description asks for guesses, so keyboard users needn't tab past 33 buttons.
  if (ev.key === "Enter" && (ev.metaKey || ev.ctrlKey) && (ev.target as HTMLElement).id === "cue") { ev.preventDefault(); ($('[data-act="guess"]') as HTMLButtonElement | null)?.click(); }
});
addEventListener("online", () => render());
addEventListener("pagehide", () => { listener?.release(); s.listening = false; go("home"); }); // also covers a back/forward-cache restore
addEventListener("offline", () => render());

async function refresh(): Promise<void> {
  [s.model, s.speech] = await Promise.all([modelState(), speechState()]);
  render();
  if (s.model === "ready" && !s.ready) { await warmUp(); s.ready = true; render(); }
}

initFirebase(appCheckOptions());
render();
refresh();
