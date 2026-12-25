"use client";
import { Fragment, useEffect, useRef, type ReactNode } from "react";
import { matchMyWordsLive } from "../mywords.ts";
import { guessPlan } from "../route.ts";
import { splitLetters } from "../cueing.ts";
import { getRuntimeConfig } from "../remoteConfig.ts";
import { DEMO_RUN_LABEL } from "../demo.ts";
import type { PhrasePack } from "../phrases.ts";
import type { SafetyAssessment } from "../safety.ts";
import type { VerifiedCandidate } from "../parse.ts";
import type { SyllableHint } from "../prompt.ts";
import { act, cloudMode, COPY, isOnline, MODES, myWords, s, set, type Telemetry } from "../store.ts";
import { ActionBar, Button, Card, cx, Fact, Field, H2, Icon, Note, Pill, Row, Small, Title, type IconName } from "./kit.tsx";
import { Bridge } from "./bridge.tsx";

export const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

export function Message() {
  if (!s.message) return null;
  return <Note tone={s.tone} icon={s.tone === "ok" ? "check" : s.tone === "warn" ? (isOnline() ? "alert" : "offline") : undefined} role={s.tone === "warn" ? "alert" : "status"}>{s.message}</Note>;
}

/** Marks each place where a saved word was taken out before sending. */
export function Redacted({ text }: { text: string }) {
  return text.split(/(…|\[word\d*\])/).map((part, i) => i % 2 ? <mark key={i} className="redacted" title="Saved personal word hidden">{part}</mark> : <Fragment key={i}>{part}</Fragment>);
}

export function SafetyNote({ safety, technical }: { safety: SafetyAssessment; technical?: boolean }) {
  if (safety.level === "none") return null;
  const emergency = safety.level === "emergency";
  return (
    <Note tone={emergency ? "danger" : "warn"} icon="alert" role="alert">
      <span>
        {technical && <b>Safety rule in the code ({safety.level}): </b>}{safety.warning}
        {technical && safety.matchedKeywords.length > 0 && <span className="text-sm"> (matched: {safety.matchedKeywords.join(", ")})</span>}
      </span>
      {emergency && <Button act="emergency" tone="danger" icon="emergency">Open Emergency &amp; Medical ID</Button>}
    </Note>
  );
}

/** Shown while Cloud help works, so the person beside them knows to wait. */
export function Holding() {
  return (
    <Card tone="accent" className="on-panel items-center bg-panel! py-8 text-center text-on-panel" role="status" aria-live="polite">
      <Bridge planks={["said", "said", "said", "said", "said"]} waiting className="max-w-md" />
      <h2>{s.screen.startsWith("message") ? "Writing my message…" : "Finding my word…"}</h2>
      <p className="text-lg">{s.holdingMessage}</p>
      <Button act="cancel-wait" tone="link">Start over</Button>
    </Card>
  );
}

export function Mic({ id }: { id: "cue" | "msg" }) {
  if (s.speech !== "ready") return null;
  const waiting = s.listening && id === "cue" ? (s.pauseTolerant ? "Listening… take your time between words." : "Listening…") : "";
  return (
    <div>
      <Button act="mic" tone={s.listening ? "find" : "plain"} size="lg" icon={s.listening ? "stop" : "mic"} className={cx("w-full", s.listening && "mic-on")}>{s.listening ? "Stop listening" : "Tap and talk"}</Button>
      <p aria-live="polite" className={cx("text-sm text-muted", (s.interim || waiting) && "mt-2")}>{s.interim || waiting}</p>
    </div>
  );
}

export function WordsBox({ rows }: { rows: number }) {
  return <textarea id="cue" rows={rows} className={cx(Field, "text-lg")} placeholder="the thing… you cut bread with" value={s.draft} onChange={(e) => set({ draft: e.target.value })} />;
}

/** Saved words that fit what is being typed. */
export function LiveMatches({ letter }: { letter?: string }) {
  const words = matchMyWordsLive(myWords.list(), s.draft, myWords.allMeta(), letter);
  return (
    <div aria-live="polite" className={cx(words.length > 0 && "flex flex-col gap-2 rounded-control border-[1.5px] border-ok-dot bg-ok-soft p-3")}>
      {words.length > 0 && <>
        <span className="flex items-center gap-2 text-sm font-bold text-ok"><Icon name="book" />From My words, on this device</span>
        <Row>{words.map((w) => <Button key={w} act="pick-saved" v={w} tone="chip" icon="speaker">{w}</Button>)}</Row>
      </>}
    </div>
  );
}

export function Tile({ item, chosen, act: name, closing, firstLetter, syllables }: { item: VerifiedCandidate; chosen: boolean; act: string; closing?: boolean; firstLetter?: string; syllables?: SyllableHint }) {
  return (
    <div className={cx("tile flex min-h-21 items-stretch rounded-[18px]", chosen ? "chosen border-[3px] border-chosen-edge bg-chosen-soft text-chosen shadow-plank" : "border-[1.5px] border-edge bg-surface hover:border-accent")}>
      <Button act={name} v={item.word} tone="bare" size="none" pressed={chosen} aria-label={closing ? `${item.word}: mark as close` : undefined} className="min-w-0 flex-1 justify-between! rounded-[16px] px-4 py-3 text-left! text-xl font-bold!">
        <span className="min-w-0 flex-1 wrap-anywhere">
          {item.word}
          {firstLetter && !item.matchesLetter && <small className="block text-xs text-warn">Doesn&apos;t start with {firstLetter}</small>}
          {syllables && item.matchesSyllables === false && <small className="block text-xs text-warn">Not {syllables} beat{syllables === "1" ? "" : "s"}</small>}
        </span>
        {chosen && <span aria-hidden="true" className="flex items-center gap-1 text-xs"><Icon name="check" weight="fill" />Selected</span>}
      </Button>
      {!closing && <Button act="audition-tile" v={item.word} tone="bare" size="none" aria-label={`Hear ${item.word}`} className="w-16 flex-none rounded-[16px] border-l border-line enabled:hover:bg-sunk"><Icon name="speaker" weight={chosen ? "fill" : "regular"} /></Button>}
    </div>
  );
}

/** A saved word's own photo, or its first letter on amber. */
export function WordFace({ word, className }: { word: string; className?: string }) {
  const photo = myWords.getMeta(word)?.photo, box = cx("aspect-4/3 w-full flex-none rounded-[14px]", className);
  // eslint-disable-next-line @next/next/no-img-element -- a small picture kept in this browser, with nothing to optimise
  return photo ? <img className={cx(box, "object-cover")} src={photo} alt="" />
    : <span aria-hidden="true" className={cx(box, "grid place-items-center bg-chosen-soft text-[2.4rem] font-extrabold text-chosen")}>{splitLetters(word)[0]?.toUpperCase()}</span>;
}

export function WordShelf({ words }: { words: string[] }) {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,6rem),1fr))] gap-3">
      {words.map((w) => (
        <Button key={w} act="speak-raw" v={w} size="none" aria-label={`Hear ${w}`} className="flex-col justify-start! rounded-[20px] p-2 pb-3">
          <WordFace word={w} /><span className="wrap-anywhere">{w}</span>
        </Button>
      ))}
    </div>
  );
}

/** A sentence to hear, or to show large. */
export function Sentence({ text, label, show = true, className }: { text: string; label?: string; show?: boolean; className?: string }) {
  return (
    <div className={cx("flex items-stretch gap-2 max-[17em]:flex-col", className)}>
      <Button act="speak-raw" v={text} className="min-w-0 flex-1 justify-between! text-left!">
        <span className="flex min-w-0 flex-col">{label && <small className="text-xs text-muted">{label}</small>}<b>{text}</b></span><Icon name="speaker" />
      </Button>
      {show && <Button act="show-partner" v={text} icon="eye" aria-label={`Show ${label ? `${label} sentence` : "phrase"} large`} className="no-print text-sm">Show</Button>}
    </div>
  );
}

export function Phrases({ word, pack, ms, recorded, source }: { word: string; pack: PhrasePack; ms: number; recorded: boolean; source?: "on_device" | "in_cloud" }) {
  const rows: [string, string][] = [["Short", pack.short], ["Polite", pack.polite], ["Detailed", pack.detailed], ["Plain-language backup", pack.backup]];
  const badge = recorded ? "Recorded replay" : source === "on_device" ? `On this device, ${seconds(ms)}` : `Cloud help, ${seconds(ms)}`;
  return (
    <Card aria-labelledby="h-phrases">
      <Row className="justify-between"><H2 id="h-phrases" icon="sentence">Help me say “{word}”</H2><Pill tone={source === "on_device" ? "ok" : undefined}>{badge}</Pill></Row>
      <Small>Check that a sentence is true for you before you use it. Tap it to speak it aloud, or tap Show to display it large.</Small>
      <div className="flex flex-col gap-2">{rows.filter(([, t]) => t).map(([label, text]) => <Sentence key={label} label={label} text={text} />)}</div>
      {pack.followUps.length > 0 && <div className="flex flex-col gap-2"><Small>Words you may need next. Tap to hear.</Small><Row>{pack.followUps.map((w) => <Button key={w} act="speak-raw" v={w} tone="chip" icon="speaker">{w}</Button>)}</Row></div>}
      <Button act="save-phrases" v={word} tone="quiet" icon="card" className="self-start">Save phrases to Communication Card</Button>
    </Card>
  );
}

/** The whole question, on one screen: what leaves this device, what never does, and one button that sends it once. */
export function SendPreview({ title, lede, icon: i, rows, hidden, prompt, send, no, never }: {
  title: string; lede: string; icon: IconName; rows: [string, ReactNode][]; hidden: string; prompt: string; send: string; no: string; never?: boolean;
}) {
  if (s.holdingMessage) return <Holding />;
  return (
    <>
      <Title lede={lede}>{title}</Title>
      <Message />
      <Card tone="accent" aria-labelledby="h-sent">
        <H2 id="h-sent" icon={i}>What will be sent</H2>
        <dl className="flex flex-col gap-3">{rows.map(([k, v]) => <div key={k}><dt className="text-sm font-bold text-muted">{k}</dt><dd className="text-lg wrap-anywhere">{v}</dd></div>)}</dl>
        {hidden && <div><Pill tone="ok" icon="shield">{hidden}</Pill></div>}
        <details><summary className="flex min-h-13 items-center text-sm font-bold text-accent">See full text</summary><pre className="rounded-control bg-sunk p-3"><Redacted text={prompt} /></pre></details>
      </Card>
      {never && <Fact icon="shield">Never sent: <b>My words</b>, your voice, or your photos.</Fact>}
      <Fact icon="alert">Details from your <b>Emergency ID</b> are hidden when Wordbridge spots them. It can miss some, so check the text above.</Fact>
      <div className="rounded-control bg-sunk px-4 py-3 text-sm text-muted">
        <p>{COPY.googleShort}</p>
        <details><summary className="flex min-h-13 items-center font-bold text-ink">Data details</summary><p>{COPY.googleDetail}</p></details>
      </div>
      <ActionBar>
        <Button act={send} tone="primary" busy={s.busy}>Send this once</Button>
        <Button act={no} disabled={Boolean(s.busy)}>Not now</Button>
      </ActionBar>
    </>
  );
}

/** What the app did under the hood. Only in the demo and the evaluation, unless turned on in Settings. */
export function Inspector({ force, telemetry: t = s.telemetry }: { force?: boolean; telemetry?: Telemetry | null }) {
  if (!force && !s.showInspector) return null;
  const mode = cloudMode(), rc = getRuntimeConfig();
  const plan = guessPlan({ consent: mode === "always", online: isOnline(), modelReady: s.model === "ready", hasMyWords: myWords.list().length > 0 });
  const route = t?.route ?? (plan === "mywords-search" ? "MY_WORDS_ONLY" : plan.mode);
  const facts: [string, string][] = [
    ["Active route", route],
    ["Answer came from", t ? `${t.inferenceSource}, ${t.modelVersion}` : s.model === "ready" ? "on_device, gemini-nano (ready)" : "no local model detected"],
    ["Time taken", t ? `${t.ms} ms (${(t.ms / 1000).toFixed(2)} s)` : "not run"],
    ["Settings from", `${rc.source} (${rc.cloudModel})`],
  ];
  const local = t?.inferenceSource === "on_device" || t?.inferenceSource === "mywords" || Boolean(t?.route.startsWith("ONLY_ON_DEVICE"));
  return (
    <Card aria-labelledby="h-inspector" className="gap-0! p-0!">
      <button type="button" data-act="toggle-inspector" aria-expanded={s.inspectorOpen} onClick={() => void act("toggle-inspector")} className="flex min-h-13 cursor-pointer flex-wrap items-center justify-between gap-2 rounded-card px-5 py-3 text-left hover:bg-sunk">
        <span className="flex min-w-0 flex-wrap items-center gap-2"><Icon name="eye" /><b id="h-inspector">Under the hood</b><Pill>{route}</Pill></span>
        <span className="text-sm text-muted">{s.inspectorOpen ? "Hide" : "See route and payload"}</span>
      </button>
      {s.inspectorOpen && (
        <div className="flex flex-col gap-4 border-t border-line p-5">
          <dl className="cols grid gap-3 sm:grid-cols-2">{facts.map(([k, v]) => <div key={k} className="rounded-control bg-sunk px-4 py-3"><dt className="text-xs text-muted">{k}</dt><dd className="text-sm font-bold tabular-nums wrap-anywhere">{v}</dd></div>)}</dl>
          {t ? (
            <div className="cols grid gap-3 sm:grid-cols-2">
              <div className="min-w-0"><p className="text-sm font-bold">What you wrote</p><pre className="mt-1 rounded-control bg-sunk p-3">{t.rawPayload}</pre></div>
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 text-sm font-bold">What leaves this device {local ? <Pill tone="ok">0 bytes sent</Pill> : t.rawPayload !== t.redactedPayload && <Pill tone="ok">My words redacted</Pill>}</p>
                <pre className="mt-1 rounded-control bg-sunk p-3">{local ? "Nothing. It stayed on this device." : <Redacted text={t.redactedPayload} />}</pre>
              </div>
            </div>
          ) : <Small>Look for a word or choose a demo scenario to see its route, time and exact payload.</Small>}
          {t?.recorded && <Small>Recorded replay ({t.evalRef ?? DEMO_RUN_LABEL}).</Small>}
          <div className="flex flex-col gap-2">
            <Small>Try other settings. This visit only: your saved setting doesn&apos;t change.</Small>
            <Row role="group" aria-label="Simulate cloud policy">
              {MODES.map((m) => <Button key={m.v} act="sim-mode" v={m.v} tone="chip" pressed={mode === m.v}>{m.t}</Button>)}
              <Button act="sim-offline" tone="chip" pressed={s.simulateOffline} icon="offline">Pretend to be offline</Button>
            </Row>
          </div>
        </div>
      )}
    </Card>
  );
}

/** Full screen, for the person across the table. */
export function PartnerDisplay() {
  const ref = useRef<HTMLDialogElement>(null), open = Boolean(s.partnerText);
  useEffect(() => {
    // The browser puts focus back on the button that opened it.
    if (open) ref.current?.showModal(); else ref.current?.close();
  }, [open]);
  return (
    <dialog ref={ref} className={cx("partner", s.partnerHC && "hc")} aria-label="Large word display for conversation partner" onCancel={(e) => { e.preventDefault(); void act("close-partner"); }}>
      <div className={cx("flex flex-1 flex-col items-center justify-center gap-4 transition-[rotate]", s.partnerFlipped && "rotate-180")}>
        <p className="text-center text-sm font-bold">Show this screen to your conversation partner</p>
        <p className="partner-word">{s.partnerText}</p>
      </div>
      <Row className="justify-center gap-3">
        <Button act="speak-raw" v={s.partnerText} tone="find" size="lg" icon="speaker">Speak</Button>
        <Button act="flip-partner" size="lg" icon="rotate" pressed={s.partnerFlipped}>Turn it around</Button>
        <Button act="hc-partner" size="lg" icon="contrast" pressed={s.partnerHC}>{s.partnerHC ? "Standard" : "High contrast"}</Button>
        <Button act="close-partner" size="lg">Close</Button>
      </Row>
    </dialog>
  );
}
