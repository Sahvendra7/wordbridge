"use client";
import { summarize, type EvalPath, type EvalRow } from "../eval.ts";
import { LANGUAGE_OPTIONS } from "../prompt.ts";
import { listCleanVoices, pickBestVoice } from "../voice.ts";
import { availableVoices, chooseCloud, chooseVoice, cloudMode, COPY, currentLangOption, isOnline, MODES, myWords, s } from "../store.ts";
import { Back, Button, Card, Fact, Field, H2, Options, Row, Small, Switch, Title } from "./kit.tsx";
import { Inspector, Message } from "./shared.tsx";

const Swatch = ({ bg, edge }: { bg: string; edge: string }) => <span aria-hidden="true" className="size-4 rounded-full border-2" style={{ background: bg, borderColor: edge }} />;
const THEMES = [
  { v: "auto", label: "Match my device" },
  { v: "alabaster", label: <><Swatch bg="#F1F3F8" edge="#2B3A67" />Light</> },
  { v: "obsidian", label: <><Swatch bg="#151821" edge="#9DB4EE" />Dark</> },
  { v: "sepia", label: <><Swatch bg="#ECE1CD" edge="#254C6E" />Warm Sepia</> },
] as const;

export function Settings() {
  const count = myWords.list().length, lang = currentLangOption().speechLang, offline = !isOnline();
  const voices = listCleanVoices(availableVoices(), lang, offline), auto = pickBestVoice(voices, lang, undefined, offline);
  return (
    <>
      <Back />
      <Title>Settings</Title>
      <Message />
      <Card aria-labelledby="h-cloud">
        <H2 id="h-cloud" icon="cloud">Cloud help</H2>
        <Small id="d-cloud">{COPY.cloud} {COPY.googleShort}</Small>
        <fieldset className="flex flex-col gap-2" aria-describedby="d-cloud"><legend className="sr-only">Cloud help</legend>
          {MODES.map((m) => (
            <label key={m.v} className="big-target flex! cursor-pointer items-start gap-3 rounded-control border-[1.5px] border-edge px-4 py-3 text-base! font-normal! hover:border-accent has-checked:border-accent has-checked:bg-accent-soft">
              <input type="radio" name="cloud" value={m.v} checked={cloudMode() === m.v} onChange={() => chooseCloud(m.v)} className="mt-1 size-5 flex-none accent-(--accent)" />
              <span className="flex flex-col"><b>{m.t}</b><span className="text-sm text-muted">{m.d}</span></span>
            </label>
          ))}
        </fieldset>
      </Card>
      <Card aria-labelledby="h-words">
        <H2 id="h-words" icon="book">My words</H2>
        <Small>Names, places, and medicines you often need. Kept on this device and never sent.</Small>
        <Button act="words" className="self-start">Open My words{count ? ` (${count})` : ""}</Button>
      </Card>
      <Card aria-labelledby="h-voice">
        <H2 id="h-voice" icon="speaker">Speaking and listening</H2>
        <div className="flex flex-col gap-2"><p className="label">Language</p><Small>Describe words in the language you like, or mix them.</Small><Options label="Preferred language" act="set-lang" value={s.language} options={LANGUAGE_OPTIONS.map((o) => ({ v: o.code, label: o.label }))} /></div>
        <div className="flex flex-col gap-2">
          <label htmlFor="voice-select">Speaking voice</label>
          <Row><select id="voice-select" className={`${Field} min-h-13 min-w-0 flex-1 basis-56 cursor-pointer`} value={s.voiceName} onChange={(e) => chooseVoice(e.target.value)}>
            <option value="">Automatic ({auto ? `${auto.name}, ${auto.lang}` : "best natural voice"})</option>
            {voices.map((v) => <option key={v.name + v.lang} value={v.name}>{v.name} ({v.lang})</option>)}
          </select><Button act="test-voice" icon="speaker">Test voice</Button></Row>
        </div>
        <div className="flex flex-col gap-2"><p className="label">Speed</p><Options label="Speaking voice pace" act="speech-pace" value={s.speechPace} options={[{ v: "normal", label: "Normal" }, { v: "slow", label: "Slower" }]} /></div>
        <div className="-mx-3 flex flex-col">
          <Switch act="toggle-auto-speak" on={s.autoSpeak} label="Speak a word when I tap it">Off by default, so it doesn&apos;t speak by surprise in public.</Switch>
          <Switch act="toggle-pause-tolerant" on={s.pauseTolerant} label="Wait while I pause">Keeps listening when you stop to think.</Switch>
        </div>
      </Card>
      <Card aria-labelledby="h-access">
        <H2 id="h-access" icon="palette">Looks and comfort</H2>
        <div className="-mx-3"><Switch act="toggle-contrast" on={s.themePref === "high-contrast"} icon="contrast" label="High contrast">The strongest colours, for text that is hard to see.</Switch></div>
        <div className="flex flex-col gap-2"><p className="label">Colours</p><Options label="Visual theme" act="set-theme" value={s.themePref} options={THEMES} /></div>
        <div className="flex flex-col gap-2"><p className="label">Letters</p><Options label="Reading font" act="set-font" value={s.fontPref} options={[{ v: "atkinson", label: "Easy to read" }, { v: "spaced", label: "Extra space" }, { v: "system", label: "My device's font" }]} /></div>
        <div className="flex flex-col gap-2"><p className="label">If I miss things on one side</p><Small>Puts everything in one narrow column beside a red line.</Small><Options label="Red edge line" act="set-hemianopia" value={s.hemianopia} options={[{ v: "off", label: "Off" }, { v: "left", label: "Red line on the left" }, { v: "right", label: "Red line on the right" }]} /></div>
        <div className="-mx-3 flex flex-col">
          <Switch act="toggle-one-handed" on={s.oneHanded} label="One-handed mode">Bigger buttons, and repeat taps are ignored.</Switch>
          <Switch act="toggle-earcons" on={s.earcons} label="Soft sounds">A quiet tone when you tap.</Switch>
        </div>
      </Card>
      <Card aria-labelledby="h-about">
        <H2 id="h-about" icon="shield">About Wordbridge</H2>
        <Small>Wordbridge helps you find words. It is not a medical device or speech therapy. AI can be wrong: check medicines and health questions with a doctor or pharmacist.</Small>
        <p><a href="/privacy.html" className="inline-flex min-h-13 items-center">Privacy policy</a></p>
        <p><a href="https://github.com/Sahvendra7/wordbridge/issues/new" target="_blank" rel="noopener" className="inline-flex min-h-13 items-center">Report a wrong or upsetting answer</a> <span className="text-sm text-muted">(opens a public page on GitHub, so leave out names and health details)</span></p>
        <div className="-mx-3"><Switch act="toggle-show-inspector" on={s.showInspector} label="Show “Under the hood”">For testers: see the route and exact payload on every screen.</Switch></div>
        <Row><Button act="demo" icon="play">Interactive Demo</Button><Button act="eval">Open evaluation (40 cues)</Button></Row>
      </Card>
    </>
  );
}

const PATHS: { path: EvalPath; name: string }[] = [{ path: "device", name: "On this device" }, { path: "cloud", name: "Cloud" }, { path: "escalate", name: "Device, then cloud on a miss" }];

export function Evaluation() {
  const never = cloudMode() === "never", running = Boolean(s.evalRunning);
  const cells = (rows: EvalRow[]) => {
    if (!rows.length) return <td colSpan={4} className="p-3 text-muted">not run</td>;
    const m = summarize(rows);
    return [`${m.hits}/${m.n}`, `${(m.top5 * 100).toFixed(1)}%`, `${(m.medianMs / 1000).toFixed(2)} s`, Object.entries(m.sources).map(([k, v]) => `${k} ${v}`).join(", ")].map((c, i) => <td key={i} className="p-3">{c}</td>);
  };
  return (
    <>
      <Back to="settings" />
      <Title>Evaluation: 40 cues</Title>
      <Small>Published synthetic set (eval/cues-v1.json). A hit means a correct word is in the top 5. The source comes from the SDK&apos;s <code>inferenceSource</code>.</Small>
      <Fact icon={never ? "cloudOff" : "cloud"}>{never ? "Cloud help is set to Never, so cloud runs are off." : `Cloud runs send the 40 published test cues (no saved words) to Google's Gemini. ${COPY.googleShort}`}</Fact>
      <Row><Button act="eval-run" v="device" disabled={running}>Run on this device</Button><Button act="eval-run" v="cloud" disabled={running || never}>Run in the cloud (about 3 min)</Button><Button act="eval-run" v="escalate" disabled={running || never}>Device, then Cloud help on a miss</Button></Row>
      {running && <Fact icon="loader" spin>{s.evalRunning}</Fact>}
      <div className="card overflow-x-auto rounded-card border-[1.5px] border-line bg-surface p-2" tabIndex={0} role="region" aria-label="Results"><table className="w-full text-left text-sm whitespace-nowrap tabular-nums"><thead><tr>{["Path", "Hits", "Top 5", "Median", "Source"].map((h) => <th key={h} className="p-3">{h}</th>)}</tr></thead>
        <tbody>{PATHS.map(({ path, name }) => <tr key={path} className="border-t border-line"><th className="p-3">{name}</th>{cells(s.evalRows[path])}</tr>)}</tbody></table></div>
      {!running && PATHS.filter(({ path }) => s.evalRows[path].length).map(({ path }) => <Button key={path} act="eval-save" v={path} tone="quiet">Download {path} results (JSON)</Button>)}
      <Inspector force />
    </>
  );
}
