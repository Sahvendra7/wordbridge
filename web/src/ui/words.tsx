"use client";
import { useRef, useState } from "react";
import { practiceCard, practiceClue, practiceHints, practiceSummary, localDay } from "../practice.ts";
import { AI_NOTE } from "../message.ts";
import type { Plank } from "../bridge.ts";
import { addWord, addWordPhoto, getSafety, myWords, restoreBackup, s, saidAlone, saveBackup, set } from "../store.ts";
import { ActionBar, Back, Button, Card, cx, Field, Icon, Note, Row, Small, Title } from "./kit.tsx";
import { Bridge } from "./bridge.tsx";
import { Holding, Message, Mic, Redacted, SafetyNote, SendPreview, Sentence, WordFace, WordShelf } from "./shared.tsx";

export function AddWord({ id, label, placeholder, className }: { id: string; label: string; placeholder: string; className?: string }) {
  return (
    <form className={cx("flex flex-col gap-2", className)} onSubmit={(e) => { e.preventDefault(); const box = e.currentTarget.elements.namedItem("word") as HTMLInputElement; addWord(box.value); box.value = ""; }}>
      <label htmlFor={id}>{label}</label>
      <Row className="flex-nowrap! max-[17em]:flex-wrap!"><input id={id} name="word" type="text" className={cx(Field, "min-w-0")} placeholder={placeholder} required autoComplete="off" enterKeyHint="done" /><Button type="submit" tone="primary">Add</Button></Row>
    </form>
  );
}

export function Words() {
  const words = [...myWords.list()].reverse();
  return (
    <>
      <Back />
      <Title lede="Names, places and things you often need. A photo makes a word easier to find. Everything here stays on this device.">My words</Title>
      <Message />
      <Card><AddWord id="newword" label="Add a word" placeholder="Meera" /></Card>
      {!words.length ? <p className="text-muted">No saved words yet.</p> : <>
        <ul className="cols grid gap-3 sm:grid-cols-2" aria-label="Saved words">
          {words.map((w, i) => {
            const meta = myWords.getMeta(w), clue = practiceClue(w, meta?.cue);
            return (
              <li key={w} className="card flex flex-col gap-3 rounded-card border-[1.5px] border-line bg-surface p-3 shadow-card">
                <div className="flex items-center gap-4 max-[17em]:flex-wrap"><WordFace word={w} className="w-28!" /><div className="min-w-0 flex-1 wrap-anywhere"><b className="text-xl leading-tight">{w}</b>{clue && <Small>{clue}</Small>}</div></div>
                <Row>
                  <Button act="speak-raw" v={w} icon="speaker" aria-label={`Hear ${w}`}>Hear</Button>
                  <span className="contents">
                    <label htmlFor={`photo-${i}`} className="big-target inline-flex! min-h-13 cursor-pointer items-center gap-2 rounded-control border-[1.5px] border-edge px-4 py-2 font-semibold! hover:border-accent"><Icon name="camera" />{meta?.photo ? "Change photo" : "Add photo"}<span className="sr-only"> for {w}</span></label>
                    <input id={`photo-${i}`} className="sr-only" type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void addWordPhoto(w, f); }} />
                  </span>
                  {meta?.photo && <Button act="rm-photo" v={w} tone="quiet">Remove photo</Button>}
                  <Button act="rm-word" v={w} tone="quiet" aria-label={`Remove ${w}`}>Remove word</Button>
                </Row>
              </li>
            );
          })}
        </ul>
        <Row><Button act="practice" icon="practice" tone="primary">Practise these</Button><Button act="clear-words" tone="quiet">Clear all My words</Button></Row>
      </>}
      <Backup any={words.length > 0} />
    </>
  );
}

/** One locked file with the words, clues, photos and practice. The passphrase is shown while typing: a typing slip would lock the backup for good. */
function Backup({ any }: { any: boolean }) {
  const box = useRef<HTMLInputElement>(null), [busy, setBusy] = useState("");
  const run = async (label: string, job: (passphrase: string) => Promise<void>) => {
    const b = box.current!;
    if (!b.reportValidity()) return;
    setBusy(label);
    await job(b.value);
    b.value = ""; setBusy("");
  };
  return (
    <details className="card rounded-card border-[1.5px] border-line bg-surface">
      <summary className="flex min-h-14 items-center gap-2 rounded-card px-5 py-3 font-bold hover:bg-sunk"><Icon name="shield" className="text-accent" />Back up or move my words</summary>
      <form className="flex flex-col gap-4 border-t border-line p-5" onSubmit={(e) => { e.preventDefault(); void run("save", saveBackup); }}>
        <Small>Saves your words, clues, photos and practice in one locked file. Nothing is sent. Write the passphrase down: without it, nobody can open the file.</Small>
        <div className="flex flex-col gap-2"><label htmlFor="passphrase">Passphrase, 8 letters or more</label><input ref={box} id="passphrase" type="text" minLength={8} required autoComplete="off" autoCapitalize="none" spellCheck={false} className={Field} /></div>
        <Row>
          {any && <Button icon="download" tone="primary" busy={busy === "save" ? "Locking…" : ""} disabled={Boolean(busy)} type="submit">Save a backup</Button>}
          <span className="contents">
            <label htmlFor="restore" className="big-target inline-flex! min-h-13 cursor-pointer items-center gap-2 rounded-control border-[1.5px] border-edge px-4 py-2 font-semibold! hover:border-accent">{busy === "open" ? "Opening…" : "Restore a backup"}</label>
            <input id="restore" className="sr-only" type="file" accept=".wordbridge,application/json" disabled={Boolean(busy)} onClick={(e) => { if (!box.current!.reportValidity()) e.preventDefault(); }}
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void run("open", (p) => restoreBackup(f, p)); }} />
          </span>
        </Row>
      </form>
    </details>
  );
}

const day = (d: string) => new Date(`${d}T12:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

/** For a speech therapist. Made and printed on this device. */
export function PracticeSummary() {
  const { rows, days } = practiceSummary(myWords.list(), (w) => myWords.getMeta(w)?.practice);
  return (
    <>
      <div className="no-print contents"><Back to="practice-back" /></div>
      <Title lede="Made on this device. Nothing is sent. You choose who sees it.">Practice summary</Title>
      {!rows.length ? <p className="text-lg">Nothing to show yet. Practise a word first.</p> : <>
        <div className="card overflow-x-auto rounded-card border-[1.5px] border-line bg-surface p-2 sm:p-4" tabIndex={0} role="region" aria-label="Practice counts">
          <table className="w-full text-left tabular-nums">
            <thead><tr>{["Word", "Said alone", "With a hint", "Not yet", "Last day"].map((h) => <th key={h} scope="col" className="p-2 align-bottom text-sm sm:p-3">{h}</th>)}</tr></thead>
            <tbody>{rows.map((r) => <tr key={r.word} className="border-t border-line"><th scope="row" className="min-w-20 p-2 wrap-break-word sm:p-3">{r.word}</th><td className="p-2 sm:p-3">{r.alone}</td><td className="p-2 sm:p-3">{r.helped}</td><td className="p-2 sm:p-3">{r.missed}</td><td className="p-2 text-sm sm:p-3">{day(r.last)}</td></tr>)}</tbody>
          </table>
        </div>
        <section className="flex flex-col gap-2" aria-labelledby="h-days"><h2 id="h-days">Recent practice days</h2><p>{days.map(day).join("; ")}</p></section>
        <Small>The person marks each word themselves. This is a record of practice at home, not a test or a diagnosis. Printed {day(localDay(Date.now()))}.</Small>
        <ActionBar><Button act="card-print" tone="primary" icon="print">Print or save as PDF</Button></ActionBar>
      </>}
    </>
  );
}

export function Practice() {
  const p = s.practice;
  const top = <><Back /><Title>Practise my words</Title><Message /></>;
  if (!p) return <>{top}<p className="text-lg">Words you save show up here to practise.</p><ActionBar><Button act="find" tone="primary">Find a word</Button><Button act="words">Add my words</Button></ActionBar></>;

  const crossed = p.words.map((w, i): Plank => (i >= p.at ? "gap" : saidAlone(w) ? "said" : "helped"));
  if (p.at >= p.words.length) {
    const all = myWords.list(), known = all.filter(saidAlone).length;
    const groups: [string, string[]][] = [["Said with no hint", p.words.filter(saidAlone)], ["Coming back next time", p.words.filter((w) => !saidAlone(w))]];
    return (
      <>
        {top}
        <Card className="gap-2!"><Bridge planks={crossed} className="mx-auto max-w-lg" /><p className="text-center text-lg font-bold">You practised {p.words.length} word{p.words.length === 1 ? "" : "s"}.</p></Card>
        {groups.map(([title, words]) => words.length > 0 && <section key={title} className="flex flex-col gap-3"><h2>{title}</h2><WordShelf words={words} /></section>)}
        <section className="flex flex-col gap-3" aria-labelledby="h-all">
          <h2 id="h-all">All my words</h2>
          <div aria-hidden="true" className="h-5 overflow-hidden rounded-full border-[1.5px] border-edge bg-sunk"><i className="block h-full bg-find" style={{ width: `${Math.round((known / Math.max(1, all.length)) * 100)}%` }} /></div>
          <p>{known} of {all.length} said with no hint the last time you practised them.</p>
        </section>
        <Button act="summary" icon="print" className="self-start">Print or save a summary</Button>
        <Small>This is practice, not speech therapy.</Small>
        <ActionBar><Button act="practice" tone="primary">Practise again</Button><Button act="home">Done</Button></ActionBar>
      </>
    );
  }
  const word = p.words[p.at], meta = myWords.getMeta(word), { clue, hints } = practiceCard(word, meta?.cue, Boolean(meta?.photo));
  return (
    <>
      {top}
      <div className="text-center"><Bridge planks={crossed} className="mx-auto max-w-lg" /><p className="text-sm text-muted">Word {p.at + 1} of {p.words.length}</p></div>
      <Card aria-label="Clue" aria-live="polite">
        {/* eslint-disable-next-line @next/next/no-img-element -- their own photo, kept in this browser */}
        {meta?.photo && <img className="max-h-72 w-full rounded-control bg-sunk object-contain" src={meta.photo} alt="Your photo for this word" />}
        <Small>What is this word?</Small>
        {clue && <p className="text-xl font-bold wrap-anywhere">{clue}</p>}
        {hints.slice(0, p.hints).map((h) => <p key={h} className="flex items-center gap-2 text-lg"><Icon name="lightbulb" weight="duotone" className="text-accent" />{h}</p>)}
        {!p.shown && (p.hints > 0 || clue === practiceHints(word)[0]) && <Button act="practice-cue" icon="speaker" className="self-start">Hear the first sound</Button>}
      </Card>
      {p.shown ? <>
        <section className="card flex flex-col gap-3 rounded-card border-[1.5px] border-chosen-edge bg-chosen-soft p-5" aria-live="polite">
          <p className="text-h1 leading-tight font-extrabold text-chosen wrap-anywhere">{word}</p>
          <Row><Button act="speak-raw" v={word} icon="speaker">Hear it</Button><Button act="speak-slow" v={word} icon="speaker">Hear it slowly</Button></Row>
          <p>Now say it in a sentence.</p>
          {(meta?.phrases ?? []).slice(0, 2).map((t) => <Sentence key={t} text={t} show={false} />)}
        </section>
        <ActionBar>{p.shown === "said" ? <><Button act="practice-next" v="yes" tone="primary">Yes, I said it</Button><Button act="practice-next" v="no">Not quite</Button></> : <Button act="practice-next" v="no" tone="primary">Next</Button>}</ActionBar>
      </> : (
        <ActionBar>
          <Button act="practice-show" v="said" tone="primary">I said it</Button>
          {p.hints < hints.length ? <Button act="practice-hint">Give me a hint</Button> : <Button act="practice-show" v="gave-up">Show the word</Button>}
        </ActionBar>
      )}
      <Row className="justify-between"><Button act="practice-stop" tone="quiet">Stop here</Button><Button act="summary" tone="quiet">Print or save a summary</Button></Row>
    </>
  );
}

/** Rough words in, three short messages out. The person's own words stay on screen above the answers. */
export function WriteMessage() {
  if (s.holdingMessage) return <Holding />;
  const got = s.msgOptions;
  return (
    <>
      <Back />
      <Title lede="Put down any words you have. Order and spelling don't matter.">Write a message</Title>
      <Message />
      <Card aria-label="Your words">
        <Mic id="msg" />
        <div className="flex flex-col gap-2"><label htmlFor="msg" className="text-lg!">Your words</label><textarea id="msg" rows={3} className={cx(Field, "text-lg")} placeholder="doctor tomorrow late bus sorry" value={s.msg} onChange={(e) => set({ msg: e.target.value })} /></div>
        <Button act="message-write" tone="find" size="lg" icon="message" busy={s.busy}>Write it for me</Button>
      </Card>
      {got && <>
        <SafetyNote safety={getSafety([got.words, ...got.options.map((o) => o.text)].join(" "))} />
        <section className="flex flex-col gap-3" aria-labelledby="h-msgs">
          <h2 id="h-msgs">Is one of these right?</h2>
          <p>You wrote: “{got.words}”</p>
          <Small>{got.source === "on_device" ? "Written on this device. Nothing was sent." : "Written by Cloud help."} Read it before you send it. AI can get it wrong.</Small>
          {got.options.map((o) => (
            <Card key={o.label} aria-label={`${o.label} message`}>
              <Small>{o.label}</Small>
              <p className="text-lg wrap-anywhere">{o.text}</p>
              {o.addedNumber && <Note tone="warn" icon="alert">This has a number you didn&apos;t write. Check it.</Note>}
              <Row>
                <Button act="message-copy" v={o.text} tone="primary" icon={s.copied === o.text ? "check" : "copy"}>{s.copied === o.text ? "Copied" : "Copy"}</Button>
                {"share" in navigator && <Button act="message-share" v={o.text}>Share</Button>}
                <Button act="speak-raw" v={o.text} icon="speaker">Hear it</Button>
                <Button act="show-partner" v={o.text} icon="eye">Show large</Button>
              </Row>
            </Card>
          ))}
          <Button act="toggle-ai-note" pressed={s.aiNote} icon={s.aiNote ? "check" : "pencil"} className="self-start">{s.aiNote ? "Adding" : "Add"} “{AI_NOTE}”</Button>
        </section>
      </>}
    </>
  );
}

export function MessageSend() {
  const r = s.pendingMsg!;
  return <SendPreview title="Ask Cloud help to write it?" lede="Sends this once to Google's Gemini to write three short messages." icon="cloud" rows={[["Your words", <>“<Redacted text={r.said} />”</>]]}
    hidden={r.names.length ? "Private words hidden. This device puts them back." : ""} prompt={r.prompt} send="message-send-once" no="message-send-no" />;
}
