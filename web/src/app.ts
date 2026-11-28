// Wordbridge web app: describe a word → five guesses (on-device first) → tap to speak → "That's it" / "Not it".
import "./style.css";
import tpl from "../../shared/prompt.txt?raw";
import { fillPrompt, composeCue, type Category } from "./prompt.ts";
import { guessPlan, nextAfterNotIt } from "./route.ts";
import { isMedicineCue } from "./safety.ts";
import { MyWords, searchMyWords, withoutMyWords, redactMyWords } from "./mywords.ts";
import { ask, askCloudWithRetry, guessModel, initFirebase, warmUp, type Guess } from "./ai.ts";
import { Listener } from "./speech.ts";
import { modelState, speechState, installSpeech, downloadModel, type ModelState, type SpeechState } from "./availability.ts";
import { getConsent, setConsent, consentAsked } from "./consent.ts";
import { appCheckOptions } from "./appcheck.ts";
import { runEval, summarize, type EvalRow, type Cue } from "./eval.ts";
import cueFile from "../../eval/cues-v1.json";

type Shown = Omit<Guess, "source"> & { source: Guess["source"] | "mywords" };
type Lookup = { parts: string[]; category?: Category; firstLetter?: string; rejected: string[]; notItCount: number };
type Screen = "home" | "consent" | "describe" | "tiles" | "settings" | "eval";

const CATEGORIES: Category[] = ["thing", "person", "place", "food", "action", "feeling", "medicine"];
const COPY = {
  consent: "Send what you said to Google's Gemini to get better guesses? Your saved words are never sent.",
  offline: "No connection, so cloud help can't answer. Try describing it another way.",
  busy: "Cloud help is busy. Try again in a minute.",
  medicine: "Check with your doctor or pharmacist",
  empty: "No guesses. Try another way to describe it.",
  again: "Try describing it another way, or pick what kind of word it is.",
};

const myWords = new MyWords(localStorage);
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
  busy: "",
  evalRows: { device: [] as EvalRow[], cloud: [] as EvalRow[] },
  evalRunning: "",
};
let listener: Listener | undefined;

function newLookup(): Lookup { return { parts: [], rejected: [], notItCount: 0 }; }
const esc = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const $ = (sel: string) => document.querySelector(sel) as HTMLElement;

function badge(g: Shown): string {
  if (g.source === "mywords") return "From My words";
  return `${g.source === "on_device" ? "On this device" : "Cloud"} · ${(g.ms / 1000).toFixed(1)} s`;
}

function banner(): string {
  const parts: string[] = [];
  if (s.model === "download") parts.push(`<p>Guesses run on this computer, using the AI model built into Chrome. Chrome needs to download it once. It is large and can take a while.</p><button data-act="get-model">Get the on-device model</button>`);
  if (s.model === "downloading" || s.progress >= 0) parts.push(`<label>Downloading the on-device model <progress max="1" value="${Math.max(s.progress, 0)}"></progress></label>`);
  if (s.model === "unsupported") parts.push(`<p>This browser can't run the on-device model.${getConsent() ? " Cloud help will answer instead." : " You can still search your saved words."}</p>`);
  if (s.speech === "install") parts.push(`<p>To talk instead of type, Chrome needs its speech pack. Speech stays on this computer.</p><button data-act="install-speech">Install speech pack</button>`);
  if (s.model === "ready" && !s.ready) parts.push(`<p>Getting ready…</p>`);
  return parts.length ? `<div class="banner" role="status">${parts.join("")}</div>` : "";
}

function render(): void {
  const L = s.lookup;
  const views: Record<Screen, () => string> = {
    home: () => `
      <h1 tabindex="-1">Wordbridge</h1>
      ${banner()}
      ${s.message ? `<p class="note" role="status">${esc(s.message)}</p>` : ""}
      <button class="primary huge" data-act="find">Find a word</button>
      <p class="status">Cloud help: <b>${getConsent() ? "on" : "off"}</b> · <button class="link" data-act="settings">My words and settings</button></p>`,
    consent: () => `
      <h1 tabindex="-1">Cloud help</h1>
      <p class="big">${esc(COPY.consent)}</p>
      <div class="row"><button class="primary" data-act="consent-yes">Yes</button><button data-act="consent-no">Not now</button></div>
      <p class="small">You can change this any time in Settings. Without it, everything stays on this device.</p>`,
    describe: () => `
      <div class="row top"><button data-act="home">Back</button></div>
      <h1 tabindex="-1">Describe the word</h1>
      ${s.message ? `<p class="note" role="status">${esc(s.message)}</p>` : ""}
      ${s.speech === "ready" ? `<button class="mic ${s.listening ? "on" : ""}" data-act="mic" aria-pressed="${s.listening}">${s.listening ? "Stop" : "Tap and talk"}</button>
        <p class="interim" aria-live="polite">${esc(s.interim)}</p>` : `<p class="small">${s.speech === "install" ? "Speech input needs Chrome's speech pack. Install it from the home screen, or type." : "Speech input isn't available in this browser. You can type."}</p>`}
      <label for="cue">What you said (you can change it)</label>
      <textarea id="cue" rows="3" placeholder="the thing… you cut bread with">${esc(s.draft)}</textarea>
      <p class="label">It's a…</p>
      <div class="chips">${CATEGORIES.map((c) => `<button data-act="cat" data-v="${c}" aria-pressed="${L.category === c}">${c}</button>`).join("")}</div>
      <p class="label">It starts with…</p>
      <div class="letters">${[..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].map((l) => `<button data-act="letter" data-v="${l}" aria-pressed="${L.firstLetter === l}">${l}</button>`).join("")}</div>
      <button class="primary huge" data-act="guess" ${s.busy ? "disabled" : ""}>${s.busy ? esc(s.busy) : "Find it"}</button>`,
    tiles: () => {
      const g = s.shown!;
      const med = isMedicineCue(L.parts.join(" "), L.category);
      return `
      <div class="row top"><button data-act="describe">Change what I said</button></div>
      <h1 tabindex="-1" class="sr">Is it one of these?</h1>
      <p class="cue">“${esc(L.parts.at(-1) ?? "")}”</p>
      <p class="badge">${badge(g)}</p>
      <p class="small">Tap a word to say it out loud. Then tap “That's it”.</p>
      ${med ? `<p class="warn" role="note">${COPY.medicine}</p>` : ""}
      <div class="tiles">${g.cands.map((w) => `<button class="tile ${s.chosen === w ? "chosen" : ""}" aria-pressed="${s.chosen === w}" data-act="tile" data-v="${esc(w)}">${esc(w)}${med ? `<small>${COPY.medicine}</small>` : ""}</button>`).join("")}</div>
      <div class="row answer">
        <button class="primary" data-act="yes" ${s.chosen ? "" : "disabled"}>That's it</button>
        <button data-act="notit" ${s.busy ? "disabled" : ""}>${s.busy ? esc(s.busy) : "Not it"}</button>
      </div>`;
    },
    settings: () => `
      <div class="row top"><button data-act="home">Back</button></div>
      <h1 tabindex="-1">My words and settings</h1>
      <label class="switch"><input type="checkbox" data-act="consent-toggle" ${getConsent() ? "checked" : ""}> Cloud help</label>
      <p class="small">${esc(COPY.consent)}</p>
      <h2>My words</h2>
      <p class="small">Names, places and medicines you often need. They stay on this device.</p>
      <div class="row"><input id="newword" aria-label="Add a word" placeholder="Meera"><button data-act="add-word">Add</button></div>
      <ul class="words">${myWords.list().map((w) => `<li>${esc(w)}</li>`).join("") || "<li>None yet</li>"}</ul>
      <button data-act="clear-words">Clear My words</button>
      <h2>About</h2>
      <p class="small">Wordbridge is a word-finding aid for conversation, not therapy. Guesses run on this device first; cloud help is used only if you turn it on.</p>
      <button data-act="eval">Run the 40-cue eval (for judges)</button>`,
    eval: () => {
      const row = (name: string, rows: EvalRow[]) => {
        if (!rows.length) return `<tr><th>${name}</th><td colspan="4">not run</td></tr>`;
        const m = summarize(rows);
        return `<tr><th>${name}</th><td>${m.hits}/${m.n}</td><td>${(m.top5 * 100).toFixed(1)}%</td><td>${(m.medianMs / 1000).toFixed(2)} s</td><td>${esc(Object.entries(m.sources).map(([k, v]) => `${k} ${v}`).join(", "))}</td></tr>`;
      };
      return `
      <div class="row top"><button data-act="settings">Back</button></div>
      <h1 tabindex="-1">Eval: 40 cues</h1>
      <p class="small">The published set (eval/cues-v1.json): synthetic cues written by the team, not from people with aphasia. A hit means a correct word is in the top 5. Bare v1 prompt, no My words. Source comes from the SDK's <code>inferenceSource</code>.</p>
      <div class="row"><button data-act="eval-run" data-v="device" ${s.evalRunning ? "disabled" : ""}>Run on this device</button>
      <button data-act="eval-run" data-v="cloud" ${s.evalRunning ? "disabled" : ""}>Run in the cloud (about 3 min)</button></div>
      ${s.evalRunning ? `<p role="status">${esc(s.evalRunning)}</p>` : ""}
      <table class="eval"><thead><tr><th>Path</th><th>Hits</th><th>Top-5</th><th>Median</th><th>Source</th></tr></thead>
      <tbody>${row("On this device", s.evalRows.device)}${row("Cloud", s.evalRows.cloud)}</tbody></table>`;
    },
  };
  const f = document.activeElement as HTMLElement | null;
  const key = f?.dataset.act ? `[data-act="${f.dataset.act}"]${f.dataset.v ? `[data-v="${CSS.escape(f.dataset.v)}"]` : ""}` : f?.id ? `#${f.id}` : "";
  const sameScreen = $("#app").dataset.screen === s.screen;
  const ta = $("#cue") as HTMLTextAreaElement | null;
  if (ta && sameScreen) s.draft = ta.value; // a background re-render (model warm-up) must not wipe what they typed
  $("#app").innerHTML = views[s.screen]();
  $("#app").dataset.screen = s.screen;
  // Re-rendering replaces every element, so put keyboard focus back (or on the new screen's heading).
  const el = ((sameScreen && key && document.querySelector(key)) || (!sameScreen && document.querySelector("h1")) || null) as HTMLElement | null;
  el?.focus();
  if (el instanceof HTMLTextAreaElement) el.selectionStart = el.value.length;
}

function go(screen: Screen, message = ""): void { s.screen = screen; s.message = message; render(); }
function show(g: Shown): void { s.shown = g; s.chosen = ""; s.busy = ""; go("tiles"); }

async function guess(): Promise<void> {
  const L = s.lookup;
  const text = ($("#cue") as HTMLTextAreaElement | null)?.value.trim() ?? s.draft;
  s.draft = text;
  const cue = composeCue({ text, category: L.category, firstLetter: L.firstLetter });
  if (!cue) return go("describe", "Say or type a few words about it first.");
  L.parts.push(cue);
  const plan = guessPlan({ consent: getConsent(), online: navigator.onLine, modelReady: s.model === "ready", hasMyWords: myWords.list().length > 0 });
  if (plan === "mywords-search") {
    const cands = searchMyWords(myWords.list(), cue, L.firstLetter);
    return cands.length ? show({ cands, source: "mywords", ms: 0 }) : go("describe", COPY.empty);
  }
  s.busy = "Thinking…"; render();
  try {
    // PREFER_ON_DEVICE may fall back to the cloud, so it never carries saved words (guessPlan keeps My words out of its prompt).
    const mine = plan.mode === "PREFER_ON_DEVICE" ? myWords.list() : [];
    const prompt = fillPrompt(tpl, redactMyWords(cue, mine), { myWords: plan.includeMyWords ? myWords.list() : [], rejected: withoutMyWords(L.rejected, mine) });
    const g = await ask(guessModel(plan.mode), prompt);
    g.cands = g.cands.filter((c) => !L.rejected.includes(c));
    s.busy = "";
    return g.cands.length ? show(g) : go("describe", COPY.empty);
  } catch {
    s.busy = "";
    L.notItCount = 0;
    s.shown = null; // nothing was shown, so nothing is rejected
    return notIt(); // a local failure counts as a miss
  }
}

async function notIt(): Promise<void> {
  const L = s.lookup;
  L.rejected.push(...(s.shown?.cands ?? []));
  L.notItCount += 1;
  const next = nextAfterNotIt({ notItCount: L.notItCount, consent: getConsent(), online: navigator.onLine });
  if (next === "offline") return go("describe", COPY.offline);
  if (next === "describe-again") return go("describe", COPY.again);
  s.busy = "Asking a bigger model…"; render();
  try {
    // Escalation sends the cue history and rejected words only, with saved words removed from both (Nano's guesses can echo them).
    const mine = myWords.list();
    const g = await askCloudWithRetry(fillPrompt(tpl, redactMyWords(L.parts.join(" … "), mine), { rejected: withoutMyWords(L.rejected, mine) }));
    g.cands = g.cands.filter((c) => !L.rejected.includes(c));
    s.busy = "";
    return g.cands.length ? show(g) : go("describe", COPY.again);
  } catch (e) {
    s.busy = "";
    return go("describe", (e as Error).message === "busy" ? COPY.busy : navigator.onLine ? COPY.again : COPY.offline);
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
    (msg) => { s.listening = false; go("describe", msg); },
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
    case "find": s.lookup = newLookup(); s.draft = ""; s.interim = ""; return go(consentAsked() ? "describe" : "consent");
    case "consent-yes": setConsent(true); return go("describe");
    case "consent-no": setConsent(false); return go("describe");
    case "home": listener?.release(); s.listening = false; return go("home");
    case "settings": return go("settings");
    case "describe": return go("describe");
    case "mic": return toggleMic();
    case "cat": s.draft = ($("#cue") as HTMLTextAreaElement).value; L.category = L.category === v ? undefined : (v as Category); return render();
    case "letter": s.draft = ($("#cue") as HTMLTextAreaElement).value; L.firstLetter = L.firstLetter === v ? undefined : v; return render();
    case "guess": if (s.listening) { listener?.release(); s.listening = false; } return guess();
    case "tile": s.chosen = v; speak(v); return render();
    case "yes": myWords.add(s.chosen); return go("home", `Saved “${s.chosen}” to My words.`);
    case "notit": return notIt();
    case "eval": return go("eval");
    case "eval-run": {
      const path = v as "device" | "cloud";
      const cues = (cueFile as { cues: Cue[] }).cues;
      s.evalRows[path] = [];
      s.evalRunning = `Running ${path}: 0/${cues.length}`; render();
      await runEval(path, cues, tpl, (r) => { s.evalRows[path].push(r); s.evalRunning = `Running ${path}: ${s.evalRows[path].length}/${cues.length}`; render(); });
      s.evalRunning = ""; return render();
    }
    case "add-word": myWords.add(($("#newword") as HTMLInputElement).value); return render();
    case "clear-words": myWords.clear(); return render();
    case "get-model": s.progress = 0; render(); await downloadModel((f) => { s.progress = f; const p = document.querySelector("progress"); if (p) p.value = f; }); s.progress = -1; return refresh();
    case "install-speech": await installSpeech(); return refresh();
  }
});
document.addEventListener("change", (ev) => {
  const el = ev.target as HTMLInputElement;
  if (el.dataset.act === "consent-toggle") { setConsent(el.checked); render(); }
});

async function refresh(): Promise<void> {
  [s.model, s.speech] = await Promise.all([modelState(), speechState()]);
  render();
  if (s.model === "ready" && !s.ready) { await warmUp(); s.ready = true; render(); }
}

initFirebase(appCheckOptions());
render();
refresh();
