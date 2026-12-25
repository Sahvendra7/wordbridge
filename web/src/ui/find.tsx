"use client";
import { buildWordHint } from "../cueing.ts";
import { ownWords } from "../prompt.ts";
import { guessPlan, nextAfterNotIt } from "../route.ts";
import { addPhotoClue, CATEGORIES, CATEGORY_ICON, cloudMode, COPY, currentLangOption, getSafety, isOnline, myWords, s, SFA_PROMPTS, SYLLABLE_OPTIONS, type Shown } from "../store.ts";
import { ActionBar, Back, Button, Card, cx, Fact, Icon, Note, Pill, Row, Small, Title, type IconName } from "./kit.tsx";
import { Bridge } from "./bridge.tsx";
import { Holding, Inspector, LiveMatches, Message, Mic, Phrases, Redacted, SafetyNote, seconds, SendPreview, Tile, WordsBox, WordShelf } from "./shared.tsx";

const TOOLS: { act: string; icon: IconName; label: string; hue: string; wide?: boolean }[] = [
  { act: "message", icon: "message", label: "Write a message", hue: "--blue", wide: true },
  { act: "practice", icon: "practice", label: "Practise my words", hue: "--green", wide: true },
  { act: "board", icon: "pictures", label: "Pictures", hue: "--plum" },
  { act: "partner", icon: "talk", label: "Talk with me", hue: "--teal" },
  { act: "card", icon: "card", label: "My card", hue: "--violet" },
];

export function Home() {
  const words = myWords.list();
  return (
    <>
      <section className="hero bg-panel text-on-panel" aria-labelledby="h-home">
        <div className="wrap flex flex-col items-center pt-26 sm:pt-32">
          <h1 id="h-home" tabIndex={-1} className="text-center sm:text-[3.4rem]!">Find the word you mean</h1>
          <Bridge scene planks={["said", "said", s.crossed ? "said" : "gap", "said", "said"]} word={s.crossed} className="mt-1 max-w-[42rem]" />
        </div>
      </section>
      <div className="wrap -mt-8 flex flex-col gap-6 pb-12 max-[17em]:mt-4 sm:-mt-10">
        {s.holdingMessage ? <Holding /> : <>
          <Card aria-label="Describe a word" className="relative">
            <Message />
            <Mic id="cue" />
            <div className="flex flex-col gap-2"><label htmlFor="cue" className="text-lg!">What is it like? What is it for?</label><WordsBox rows={2} /></div>
            <LiveMatches />
            <div className="flex flex-col gap-1">
              <Button act="guess" tone="find" size="lg" icon="search" busy={s.busy} className="w-full">Find my word</Button>
              <Button act="open-describe" tone="link" className="text-accent!">Add a hint</Button>
            </div>
            {s.found.length > 0 && (
              <Row className="justify-between border-t border-line pt-3">
                <Small className="min-w-0 flex-1 wrap-anywhere">Found so far: <b className="text-ink">{s.found.join(", ")}</b>. These help this device guess your next word. They are never sent.</Small>
                <Button act="start-over" icon="undo">Start over</Button>
              </Row>
            )}
          </Card>

          <Button act="emergency" tone="danger" size="lg" icon="emergency" iconWeight="fill" className="w-full">Emergency ID</Button>

          <details className="group card rounded-[20px] border-[1.5px] border-line bg-surface">
            <summary className="flex min-h-14 flex-wrap items-center justify-between gap-2 rounded-[20px] px-4 py-3 text-base font-bold hover:bg-sunk">
              <span className="flex items-center gap-2"><Icon name="chevron" className="transition-transform group-open:rotate-90" />More tools</span>
              <span className="text-sm font-normal text-muted">Messages, practice, pictures, talk with me, my card</span>
            </summary>
            <section className="cols grid grid-cols-6 gap-3 border-t border-line p-4" aria-label="Tools">
              {TOOLS.map((t) => (
                <Button key={t.act} act={t.act} tone="bare" size="none" style={{ "--hue": `var(${t.hue})` } as React.CSSProperties}
                  className={cx("hue rounded-[20px] border-[1.5px] leading-tight max-[17em]:col-span-full", t.wide ? "col-span-3 min-h-28 flex-col items-start! justify-between! p-4 text-left! text-lg" : "col-span-2 min-h-28 flex-col p-3")}>
                  <Icon name={t.icon} weight="duotone" className="text-[1.7rem]" /><span>{t.label}</span>
                </Button>
              ))}
            </section>
          </details>

          <section className="flex flex-col gap-3" aria-labelledby="h-shelf">
            <Row className="justify-between"><h2 id="h-shelf">My words</h2><Button act="words" tone="link" size="sm" className="text-accent!">{words.length ? "See all and add photos" : "Add a word"}</Button></Row>
            {words.length ? <WordShelf words={words.slice(-6).reverse()} /> : <Small>Names, places and things you often need. Words you find are kept here too, on this device.</Small>}
          </section>

          <Readiness />
          <Inspector />
          <Row className="justify-between border-t border-line pt-3 text-sm text-muted"><span>Just looking? Replay five real examples.</span><Button act="demo" tone="quiet" size="sm" icon="play" className="text-ink">Open the demo</Button></Row>
        </>}
      </div>
    </>
  );
}

/** One line about what works right now, with the details folded away. */
function Readiness() {
  const mode = cloudMode(), n = myWords.list().length, downloading = s.model === "downloading" || s.progress >= 0, preparing = downloading && s.progress >= 1;
  let line = "Uses Cloud help", warn = false;
  if (downloading) { line = preparing ? "Preparing on-device AI…" : `Downloading on-device AI (${Math.round(Math.max(0, s.progress) * 100)}%)`; warn = true; }
  else if (!isOnline()) { line = s.model === "ready" ? "Offline. This device can still find words." : "Offline. My words and the tools above still work."; warn = true; }
  else if (s.model === "ready") line = "Finds words on this device";
  else if (s.model === "download") { line = "This device can find words after one download"; warn = true; }
  else if (mode === "never") line = "Nothing leaves this device. Only My words are searched.";
  else if (mode === "ask") line = "Uses Cloud help, and asks you first";

  const item = (icon: IconName, title: string, text: string, extra?: React.ReactNode) => (
    <li className="flex gap-3 border-t border-line py-3 first:border-0"><Icon name={icon} className="mt-1 text-accent" /><div className="flex flex-1 flex-col items-start gap-1"><b>{title}</b><span className="text-sm text-muted">{text}</span>{extra}</div></li>
  );
  return (
    <details className="card rounded-[20px] border-[1.5px] border-line bg-surface" open={downloading || undefined}>
      <summary className="flex min-h-13 flex-wrap items-center justify-between gap-2 rounded-[20px] px-4 py-3 text-sm font-semibold hover:bg-sunk">
        <span className="flex items-center gap-2"><span aria-hidden="true" className={cx("size-2.5 rounded-full", warn ? "bg-warn-edge" : "bg-ok-dot")} />{line}</span><span className="text-muted">Details</span>
      </summary>
      <ul className="border-t border-line px-4 py-1">
        {!isOnline() && item("offline", s.simulateOffline ? "Simulated offline" : "You're offline", "Cloud help pauses until you're back online. All local tools work offline.")}
        {downloading ? item("device", preparing ? "Preparing on-device helper…" : "Downloading on-device helper…", "One time only.",
            // With no value the bar shows "working": Chrome reports 1 while it loads the model into memory.
            preparing ? <progress aria-label="Preparing on-device helper" /> : <progress aria-label="Downloading on-device helper" max={1} value={Math.max(s.progress, 0)} />)
          : s.model === "ready" ? item("device", "On-device AI ready", s.ready ? "Guesses run privately on this device." : "Warming up…")
          : s.model === "download" ? item("device", "On-device AI available to download", "One-time Chrome download so guesses run offline.", <Button act="get-model" className="mt-1">Download on-device AI</Button>)
          : item("device", "Private local workspace ready", mode === "always" ? "My words run locally; Cloud help answers new descriptions." : mode === "ask" ? "My words run locally. Cloud help asks before sending." : "Only your saved My words are searched on this device.")}
        {mode === "always" ? item("cloud", "Cloud help: always", "Used when local guesses miss. Your saved words are never sent.")
          : mode === "ask" ? item("cloud", "Cloud help: ask each time", "You preview the exact text before anything is sent.")
          : item("cloudOff", "Cloud help: never", "Nothing you say leaves this device.")}
        {s.speech === "ready" ? item("mic", "On-device voice ready", "Talk or type. Speech stays on this device.")
          : s.speech === "install" ? item("mic", "On-device voice pack available", "Speech stays on this device.", <Button act="install-speech" className="mt-1">Install voice pack</Button>)
          : item("mic", "Type input ready", "Describe words by typing in any language.")}
        {n ? item("book", `My words: ${n} saved`, "Kept on this device and never sent.") : item("book", "No saved words yet", "Words you confirm with “That's it” are saved locally here.")}
      </ul>
    </details>
  );
}

function RouteNote() {
  const mode = cloudMode(), online = isOnline();
  const plan = guessPlan({ consent: mode === "always", online, modelReady: s.model === "ready", hasMyWords: myWords.list().length > 0 });
  if (plan === "mywords-search") {
    if (mode === "ask" && online) return <Fact icon="cloud">Checks <b>My words</b> first. If needed, you&apos;ll preview before sending to Cloud help.</Fact>;
    if (!myWords.list().length && s.message !== COPY.nothing) return <Note tone="warn" icon="alert"><span>{COPY.nothing}</span><Row><Button act="settings" size="sm">Open settings</Button><Button act="demo" size="sm">Interactive Demo</Button></Row></Note>;
    return <Fact icon="book">Searches <b>My words</b> on this device. Nothing is sent.</Fact>;
  }
  return plan.mode === "ONLY_ON_DEVICE" ? <Fact icon="device">Runs <b>on this device</b>. Nothing is sent.</Fact> : <Fact icon="cloud">Runs <b>on this device</b> first. Cloud help is used only if needed.</Fact>;
}

export function Describe() {
  if (s.holdingMessage) return <Holding />;
  const L = s.lookup;
  const hints = [L.category ? L.category : "", L.firstLetter ? `Starts with ${L.firstLetter}` : "", L.syllables ? `${L.syllables} beat${L.syllables === "1" ? "" : "s"}` : "", s.visualCue ? "Photo cue" : ""].filter(Boolean);
  return (
    <>
      <Back />
      <Title>Describe the word</Title>
      <RouteNote />
      <Message />
      <Card aria-label="Describe the word">
        <Row>
          <Pill icon="globe">{currentLangOption().label}</Pill>
          {s.speech === "ready" && s.pauseTolerant && <Pill tone="ok">Waits while you pause</Pill>}
          <Button act="settings" tone="quiet" size="sm" className="ml-auto">Language &amp; voice</Button>
        </Row>
        <Mic id="cue" />
        {s.speech !== "ready" && <Small>{s.speech === "install" ? "Voice pack available on Home. You can type below." : "Type in any language, or mix them."}</Small>}
        <div className="flex flex-col gap-2"><label htmlFor="cue">What you mean <span className="font-normal text-muted">(speak or type)</span></label><WordsBox rows={3} /></div>
        <Row role="group" aria-label="Guided description starters">{SFA_PROMPTS.map((p) => <Button key={p.label} act="sfa-stem" v={p.stem} tone="chip">{p.label}</Button>)}</Row>
        <LiveMatches letter={L.firstLetter} />
      </Card>
      <details className="card rounded-card border-[1.5px] border-line bg-surface" open={hints.length > 0 || undefined}>
        <summary className="flex min-h-14 flex-wrap items-center justify-between gap-2 rounded-card px-5 py-3 font-bold hover:bg-sunk">
          <span className="flex flex-wrap items-center gap-2">Optional hints {hints.length ? hints.map((h) => <Pill key={h}>{h}</Pill>) : <span className="text-sm font-normal text-muted">{s.multimodal || s.visualCue ? "Category, first letter, beats, photo" : "Category, first letter, beats"}</span>}</span>
          <span className="text-sm font-normal text-muted">{hints.length ? "Edit" : "Add"}</span>
        </summary>
        <div className="flex flex-col gap-5 border-t border-line p-5">
          <div role="group" aria-labelledby="l-cat" className="flex flex-col gap-2"><p className="label" id="l-cat">It&apos;s a…</p><Row>{CATEGORIES.map((c) => <Button key={c} act="cat" v={c} tone="chip" pressed={L.category === c}><Icon name={CATEGORY_ICON[c]} weight={L.category === c ? "fill" : "regular"} />{c}</Button>)}</Row></div>
          <div role="group" aria-labelledby="l-letter" className="flex flex-col gap-2"><p className="label" id="l-letter">It starts with…</p><div className="letters grid grid-cols-[repeat(auto-fill,minmax(52px,1fr))] gap-2">{[..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].map((l) => <Button key={l} act="letter" v={l} tone="chip" size="none" pressed={L.firstLetter === l} className="min-h-13 rounded-xl">{l}</Button>)}</div></div>
          <div role="group" aria-labelledby="l-syl" className="flex flex-col gap-2"><p className="label" id="l-syl">Syllable beats…</p><Row>{SYLLABLE_OPTIONS.map((o) => <Button key={o.v} act="syl" v={o.v} tone="chip" pressed={L.syllables === o.v}>{o.label}</Button>)}</Row></div>
          {(s.multimodal || s.visualCue) && (
            <div className="flex flex-col items-start gap-2">
              <label htmlFor="visual-cue-input" className="big-target inline-flex! min-h-13 cursor-pointer items-center gap-2 rounded-control border-[1.5px] border-dashed border-edge bg-sunk px-4 py-2"><Icon name="camera" />Add a local photo cue <span className="font-normal text-muted">(never uploaded)</span></label>
              <input id="visual-cue-input" type="file" accept="image/*" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void addPhotoClue(f); }} />
              {s.visualCue && (
                <div className="flex w-full items-start gap-3 rounded-control bg-sunk p-3">
                  {/* eslint-disable-next-line @next/next/no-img-element -- a local picture that never leaves this device */}
                  <img src={s.visualCue.previewUrl} alt="Local visual cue preview" width={Math.min(120, s.visualCue.width)} className="max-h-24 rounded-control object-cover" />
                  <div className="flex min-w-0 flex-col items-start gap-1 text-sm text-muted"><span>{s.visualCue.note}</span>{s.visualCue.caption && <span><b>Local caption:</b> {s.visualCue.caption}</span>}<Button act="clear-photo" tone="quiet" size="sm">Remove photo</Button></div>
                </div>
              )}
            </div>
          )}
        </div>
      </details>
      <Inspector />
      <ActionBar><Button act="guess" tone="find" size="lg" busy={s.busy}>Find my word</Button></ActionBar>
    </>
  );
}

function Source({ g }: { g: Shown }) {
  if (g.recorded) return <Pill tone="warn" icon={g.source === "on_device" ? "device" : "cloud"}>Recorded replay, {g.source === "on_device" ? "On this device" : "Cloud help"}, {seconds(g.ms)}</Pill>;
  if (g.source === "mywords") return <Pill tone="ok" icon="book" weight="fill">From My words. Nothing sent.</Pill>;
  if (g.source === "on_device") return <Pill tone="ok" icon="shield" weight="fill">On this device in {seconds(g.ms)}. Nothing sent.</Pill>;
  return <Pill tone="hybrid" icon="cloud">Cloud help, sent once ({seconds(g.ms)})</Pill>;
}

export function Guesses() {
  if (s.holdingMessage) return <Holding />;
  const L = s.lookup, g = s.shown!, items = g.verified ?? [];
  const next = nextAfterNotIt({ rescued: L.rescued, mode: cloudMode(), online: isOnline() });
  const covered = (w: string) => s.hintMode && !s.closing && (s.hintStep[w] ?? 0) < 2;
  return (
    <>
      <Back to="describe">Change what I said</Back>
      <div className="on-panel cols grid items-center gap-x-6 gap-y-3 rounded-card bg-panel p-5 text-on-panel sm:grid-cols-[1fr_15rem] sm:p-6">
        <div className="flex min-w-0 flex-col gap-2"><h1 tabIndex={-1}>Is it one of these?</h1><p className="text-lg wrap-anywhere">“{ownWords(L.parts.at(-1) ?? "")}”</p></div>
        <Bridge planks={["said", "said", s.chosen ? "said" : "gap", "said", "said"]} word={s.chosen} className="mx-auto max-w-60" />
      </div>
      <div><Source g={g} /></div>
      <Message />
      <SafetyNote safety={getSafety(L.parts.join(" "), L.category)} />
      {g.constraintNote && <Fact icon="shield">{g.constraintNote}</Fact>}
      {s.closing ? <Note icon="alert">{COPY.close}</Note> : (
        <Row className="justify-between">
          <p className="text-sm text-muted">{s.hintMode ? "Tap a card for its first sound, then its letters, then the word." : s.autoSpeak ? "Tap a word to hear it." : "Tap your word. Tap the speaker to hear it."}</p>
          <Row>
            <Button act="toggle-hint-mode" tone="chip" icon="lightbulb" pressed={s.hintMode}>{s.hintMode ? "Show the words" : "Give me clues instead"}</Button>
            {items.some((i) => covered(i.word)) && <Button act="reveal-all-hints" tone="quiet" size="sm">Reveal all</Button>}
          </Row>
        </Row>
      )}
      <div className="cols grid gap-3 sm:grid-cols-2">
        {items.map((item, i) => {
          if (!covered(item.word)) return <Tile key={item.word} item={item} chosen={s.chosen === item.word} act="tile" closing={s.closing} firstLetter={L.firstLetter} syllables={L.syllables} />;
          const step = s.hintStep[item.word] ?? 0, hint = buildWordHint(item.word), clue = step ? hint.level2Text : hint.level1Text, label = step ? "Tap to reveal word" : "Tap for letter clue";
          return (
            <Button key={item.word} act="tile" v={item.word} tone="bare" size="none" aria-label={`Option ${i + 1}: ${clue}. ${label}`} className="tile min-h-21 justify-between! rounded-[18px] border-[1.5px] border-dashed border-accent bg-accent-soft px-4 py-3 text-left! text-lg">
              <span>{clue}<small className="block text-xs">{label}</small></span><Icon name="lightbulb" weight="duotone" />
            </Button>
          );
        })}
      </div>
      {s.chosen && !s.closing && (
        <Card tone="chosen" role="group" aria-label={`Actions for ${s.chosen}`} className="flex-row! flex-wrap gap-2! p-3!">
          <Button act="speak-word" v={s.chosen} tone="primary" icon="speaker" className="min-w-36 flex-1 wrap-anywhere">Speak “{s.chosen}”</Button>
          <Button act="speak-slow" v={s.chosen} icon="speaker" className="min-w-36 flex-1">Speak slowly</Button>
          <Button act="show-partner" v={s.chosen} icon="eye" className="min-w-36 flex-1">Show large</Button>
          <Button act="build-phrases" icon="sentence" className="min-w-36 flex-1" disabled={(s.model !== "ready" && (cloudMode() === "never" || !isOnline())) || Boolean(s.busy)}>{s.model !== "ready" && !isOnline() ? "Phrases (offline)" : s.model !== "ready" && cloudMode() === "never" ? "Phrases (Cloud off)" : "Help me say it"}</Button>
        </Card>
      )}
      {s.phrasePack?.word === s.chosen && s.phrasePack && <Phrases {...s.phrasePack} />}
      {!s.closing && next === "escalate" && <Small>“Not it” asks Cloud help once.</Small>}
      {!s.closing && next === "confirm" && <Small>“Not it” lets you preview before asking Cloud help.</Small>}
      <Inspector />
      {s.closing ? <ActionBar><Button act="close-cancel">Cancel</Button></ActionBar> : <>
        <ActionBar><Button act="yes" tone="primary" disabled={!s.chosen}>That&apos;s it</Button><Button act="notit" busy={s.busy}>Not it</Button></ActionBar>
        {s.model === "ready" && g.cands.length > 1 && <Button act="close-start" tone="quiet" disabled={Boolean(s.busy)}>One is close (stay on device)</Button>}
      </>}
    </>
  );
}

export function Send() {
  const r = s.pending!;
  const rows: [string, React.ReactNode][] = [["What you said", <>“<Redacted text={r.said} />”</>]];
  if (r.turnedDown.length) rows.push(["Turned down", r.turnedDown.join(", ")]);
  if (r.close.length) rows.push(["Close to your word", r.close.join(", ")]);
  return <><SendPreview title="Ask Cloud help once?" lede="Sends this text once to Google's Gemini for new guesses." icon="cloud" rows={rows} hidden={r.hidden ? "Private words hidden as “…”" : ""} prompt={r.prompt} send="send-once" no="send-no" never /><Inspector /></>;
}

export function PhraseSend() {
  const r = s.pendingPhrase!;
  const rows: [string, React.ReactNode][] = [["Word", <>“<Redacted text={r.word} />”</>]];
  if (r.context) rows.push(["Context", <>“<Redacted text={r.context} />”</>]);
  const hidden = !r.hidden ? "" : r.word === s.chosen ? "Private words hidden as “…”" : "Your word stays here. This device puts it back in the sentences.";
  return <SendPreview title="Draft sentences with Cloud help?" lede="Sends this once to Google's Gemini to draft 3 ready-to-say sentences." icon="sentence" rows={rows} hidden={hidden} prompt={r.prompt} send="phrase-send-once" no="phrase-send-no" never />;
}
