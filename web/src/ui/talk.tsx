"use client";
import { BOARD_PACKS, BODY_AREAS, formatPainStatement, getBoardPack, PAIN_LEVELS } from "../board.ts";
import { buildCommunicationCard } from "../card.ts";
import { formatEmergencySpeech, formatSpacedCode, hasEmergencyData, PARTNER_COACHING_RULES, QUICK_RESPONSES } from "../emergency.ts";
import { highlightSimplifyText, simplifyForPartner } from "../simplify.ts";
import { act, emergencyStore, importCard, myWords, REPAIR_PHRASES, s, saveEmergency, set } from "../store.ts";
import { Back, Button, Card, cx, Field, H2, Icon, Pill, Row, Small, Title } from "./kit.tsx";
import { Message, Sentence } from "./shared.tsx";
import { AddWord } from "./words.tsx";

const CHOSEN = "chosen border-[3px] border-chosen-edge bg-chosen-soft text-chosen shadow-plank";

/** A small figure with a mark on the part that hurts. */
const BodyMark = ({ at: [x, y] }: { at: readonly [number, number] }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" className="size-7 flex-none">
    <g fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="3.8" r="2.4" /><path d="M9.4 14.5V22M14.6 14.5V22M9.4 8.4h5.2M9.4 8.4 6.2 13M14.6 8.4 17.8 13M9.4 8.4v6.1h5.2V8.4" />
    </g>
    <circle cx={x} cy={y} r="2.9" className="fill-find stroke-surface" strokeWidth="1" />
  </svg>
);

export function Board() {
  const pack = getBoardPack(s.boardPack), picked = pack.tiles.find((t) => t.id === s.boardPicked);
  const pain = s.painLevel ? formatPainStatement(s.painLevel, s.painArea) : "";
  return (
    <>
      <Back />
      <Title lede="Tap a picture to say it out loud. Works offline.">Pictures</Title>
      <Message />
      <Row role="group" aria-label="Situation packs">{BOARD_PACKS.map((p) => <Button key={p.id} act="board-pack" v={p.id} tone="chip" icon={p.icon} iconWeight={p.id === pack.id ? "fill" : "regular"} pressed={p.id === pack.id}>{p.label}</Button>)}</Row>
      <section className="cols grid grid-cols-2 gap-3 sm:grid-cols-3" aria-label={`${pack.label} symbols`}>
        {pack.tiles.map((t) => {
          const on = s.boardPicked === t.id;
          return (
            <Button key={t.id} act="board-tile" v={t.id} tone="bare" size="none" pressed={on}
              className={cx("tile min-h-33 flex-col rounded-[20px] p-4", on ? CHOSEN : t.urgent ? "border-2 border-danger-edge bg-surface enabled:hover:bg-danger-soft" : "border-[1.5px] border-line bg-surface enabled:hover:border-accent")}>
              <Icon name={t.icon} weight={on ? "fill" : "duotone"} className={cx("text-[2.4rem]", !on && (t.urgent ? "text-danger" : "text-accent"))} />
              <span className="flex items-center gap-2 leading-tight font-bold">{t.label}<Icon name="speaker" className="text-sm" /></span>
            </Button>
          );
        })}
      </section>
      {picked && <Row><Button act="show-partner" v={picked.spoken} icon="eye">Show “{picked.label}” large</Button>{picked.cue && <Button act="board-cue" v={picked.cue} tone="quiet" icon="search">Find a related word</Button>}</Row>}
      <Card aria-labelledby="h-pain">
        <H2 id="h-pain" icon="pain" weight="duotone">How bad is the pain?</H2>
        <Small>Tap how it feels, then where. Wordbridge makes a sentence for the nurse or doctor.</Small>
        <div className="cols grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label="Pain level">
          {PAIN_LEVELS.map((l) => <Button key={l.id} act="pain-level" v={l.id} tone="chip" size="none" pressed={s.painLevel === l.id} className="min-h-20 flex-col gap-1! rounded-control p-2 text-sm"><Icon name={l.icon} weight={s.painLevel === l.id ? "fill" : "duotone"} className="text-[1.9rem]" /><span>{l.label} <span className="font-normal tabular-nums">{l.scale}</span></span></Button>)}
        </div>
        {s.painLevel && s.painLevel !== "none" && <div className="flex flex-col gap-2"><p className="label">Where is it?</p><Row role="group" aria-label="Body area">{BODY_AREAS.map((b) => <Button key={b.id} act="pain-area" v={b.id} tone="chip" pressed={s.painArea === b.id}><BodyMark at={b.at} />{b.label}</Button>)}</Row></div>}
        {pain && <div className="flex flex-col gap-3 rounded-control bg-chosen-soft p-4 text-chosen"><b className="text-lg">“{pain}”</b><Row><Button act="pain-speak" tone="primary" icon="speaker">Speak</Button><Button act="pain-show" icon="eye">Show large</Button><Button act="pain-clear">Clear</Button></Row></div>}
      </Card>
    </>
  );
}

export function Partner() {
  const spaced = formatSpacedCode(s.holdCode), typed = Boolean(s.holdCode.trim()), simple = simplifyForPartner(s.partnerSimplifyInput);
  return (
    <>
      <Back />
      <Title lede="Show this screen to a doctor, clerk, or family member. Works offline.">How to talk with me</Title>
      <Message />
      <section className="flex flex-col gap-3" aria-labelledby="h-quick">
        <H2 id="h-quick">Tap to answer</H2>
        <div className="grid grid-cols-2 gap-3" role="group" aria-label="Quick yes or no answers">
          {QUICK_RESPONSES.map((q) => <Button key={q.id} act="quick-reply" v={q.id} tone="bare" size="none" pressed={s.quickReply === q.id} className={cx("tile min-h-20 justify-between! rounded-[20px] px-5 text-xl font-extrabold! last:col-span-full", s.quickReply === q.id ? CHOSEN : "border-[1.5px] border-edge bg-surface enabled:hover:border-accent")}>{q.label}<Icon name="speaker" /></Button>)}
        </div>
      </section>
      <section className="flex flex-col gap-3" aria-labelledby="h-sca">
        <H2 id="h-sca" icon="users">Three ways to help</H2>
        <ol className="flex flex-col gap-3">{PARTNER_COACHING_RULES.map((r, i) => <li key={r.title} className="card flex items-start gap-4 rounded-[20px] border-[1.5px] border-line bg-surface p-4"><span aria-hidden="true" className="grid size-9 flex-none place-items-center rounded-full bg-accent font-extrabold text-on-accent">{i + 1}</span><div><b>{r.title}</b><Small>{r.detail}</Small></div></li>)}</ol>
      </section>
      <Card aria-labelledby="h-simplify">
        <H2 id="h-simplify" icon="list">Write it down for me</H2>
        <Small>Type or paste instructions here. Wordbridge splits them into short points on this device.</Small>
        <label className="sr-only" htmlFor="partner-simplify-input">Instructions to simplify</label>
        <textarea id="partner-simplify-input" rows={3} className={Field} placeholder="Medicine dose, clinic room, follow-up time…" value={s.partnerSimplifyInput} onChange={(e) => set({ partnerSimplifyInput: e.target.value })} />
        <Row><Button act="simplify-sample" tone="quiet" icon="fileText">Load example</Button><Button act="simplify-clear" tone="quiet" disabled={!s.partnerSimplifyInput}>Clear</Button></Row>
        <div aria-live="polite" className="flex flex-col gap-3">
          {!simple.bullets.length ? <Small>Short visual points appear here as they type.</Small> : <>
            {simple.keyFacts.length > 0 && <Row aria-label="Key facts">{simple.keyFacts.map((f) => <Pill key={f.icon + f.label} icon={f.icon}>{f.label}</Pill>)}</Row>}
            <div className="flex flex-col gap-2">{simple.bullets.map((b, i) => (
              <Button key={i} act="speak-slow" v={b.text} className="min-h-15 justify-start! gap-3! text-left!">
                <Icon name={b.icon} weight="duotone" className="text-[1.6rem]" />
                {/* highlightSimplifyText escapes the typed text and only adds <mark>. */}
                <span className="min-w-0 flex-1" dangerouslySetInnerHTML={{ __html: highlightSimplifyText(b.text, b.highlights) }} /><Icon name="speaker" />
              </Button>))}</div>
            {simple.truncated && <Small>Showing the first 8 points. Split very long instructions into two parts to see the rest.</Small>}
            <Small>Tap any point above to hear it read slowly.</Small>
          </>}
        </div>
      </Card>
      <Card aria-labelledby="h-otp">
        <H2 id="h-otp" icon="hash">Hold a number</H2>
        <Small>Type a phone number, code or address. See it large, or hear it one digit at a time.</Small>
        <label className="sr-only" htmlFor="hold-code">Number, code, or address to hold</label>
        <input id="hold-code" type="text" className={Field} placeholder="e.g. 482910 or 555-0192" autoComplete="off" value={s.holdCode} onChange={(e) => set({ holdCode: e.target.value })} />
        <div aria-live="polite" className="grid min-h-20 place-items-center rounded-control border-[1.5px] border-dashed border-edge bg-sunk p-4 text-center font-mono text-[clamp(1.75rem,5vw,2.65rem)] leading-tight font-extrabold tracking-widest wrap-anywhere">{spaced || <span className="font-sans text-sm font-normal tracking-normal text-muted">Spaced digits appear here</span>}</div>
        <Row><Button act="hold-speak" icon="speaker" disabled={!typed}>Read digit by digit</Button><Button act="hold-show" icon="eye" disabled={!typed}>Show large</Button><Button act="hold-clear" tone="quiet" disabled={!s.holdCode}>Clear</Button></Row>
      </Card>
      <Button act="emergency" tone="danger" icon="emergency" className="self-start">Open Emergency &amp; Medical ID</Button>
    </>
  );
}

const FIELDS = [
  ["name", "Your name", "e.g. Asha Rao"],
  ["emergencyContact", "Emergency contact and phone", "e.g. Meera Rao, +91 98000 00000"],
  ["bloodType", "Blood type", "e.g. O+"],
  ["conditions", "Medical conditions", "e.g. Post-stroke aphasia, hypertension"],
  ["allergies", "Allergies", "e.g. Penicillin"],
  ["medications", "Key medications", "e.g. Aspirin 75 mg, Metformin 500 mg"],
  ["notes", "How to help me", "I understand more than I can say. Please ask yes/no questions."],
] as const;
const SHOWN = { name: "Name", emergencyContact: "Emergency contact", bloodType: "Blood type", conditions: "Medical conditions", allergies: "Allergies", medications: "Key medications", notes: "How to help me" };

export function Emergency() {
  const p = emergencyStore.get(), filled = hasEmergencyData(p);
  return (
    <>
      <div className="no-print flex flex-col gap-6"><Back /><Title lede="Works offline. Kept on this device and never sent.">Emergency &amp; Medical ID</Title><Message /></div>
      <Card as="article" tone="danger" aria-label="Offline Emergency Medical ID Card" className="overflow-hidden">
        <header className="-m-4 mb-0 flex items-start gap-4 bg-danger-soft p-5 text-danger sm:-m-6 sm:mb-0 sm:p-6"><Icon name="emergency" weight="fill" className="mt-1 text-[1.8rem]" /><div className="flex flex-col gap-2"><h2>I have aphasia. My thinking is intact.</h2><p className="font-semibold">I have trouble speaking or finding words. Please stay calm, give me extra time, and ask yes/no questions.</p></div></header>
        <div className="no-print grid grid-cols-2 gap-3">
          <Button act="emg-speak" tone="primary" size="lg" icon="speaker" className="col-span-full">Speak my message</Button>
          <Button act="show-partner" v={formatEmergencySpeech(p)} icon="eye">Show large</Button>
          <Button act="card-print" icon="print">Print</Button>
          <Button act="partner" icon="talk" className="col-span-full">How to talk with me</Button>
        </div>
        {filled ? (
          <dl className="cols grid gap-3 sm:grid-cols-2">{FIELDS.map(([k]) => p[k] && <div key={k} className={cx("rounded-control px-4 py-3", k === "allergies" ? "border-2 border-danger-edge bg-danger-soft text-danger" : "bg-sunk", k === "notes" && "sm:col-span-full")}><dt className="text-sm font-bold opacity-85">{SHOWN[k]}</dt><dd className="font-bold wrap-anywhere">{p[k]}</dd></div>)}</dl>
        ) : <>
          <Small>No personal medical details saved yet. Add your emergency contact, allergies or medications. They stay on this device.</Small>
          <Row className="no-print"><Button act="emg-edit">Fill in my Medical ID</Button><Button act="emg-sample" tone="quiet" icon="fileText">Load a sample</Button></Row>
        </>}
      </Card>
      {filled && !s.editingEmergency && <Row className="no-print"><Button act="emg-edit">Edit Medical ID</Button><Button act="emg-clear" tone="quiet">Clear Medical ID</Button></Row>}
      {s.editingEmergency && (
        <form className="no-print card flex flex-col gap-4 rounded-card border-[1.5px] border-line bg-surface p-5 shadow-card" onSubmit={(e) => { e.preventDefault(); saveEmergency(new FormData(e.currentTarget)); }}>
          <h2>Edit Medical ID</h2><Small>Saved on this device only.</Small>
          {FIELDS.map(([k, label, hint]) => <div key={k} className="flex flex-col gap-2"><label htmlFor={`emg-${k}`}>{label}</label>{k === "notes" ? <textarea id={`emg-${k}`} name={k} rows={2} className={Field} placeholder={hint} defaultValue={p[k]} /> : <input id={`emg-${k}`} name={k} type="text" className={Field} placeholder={hint} defaultValue={p[k]} autoComplete={k === "name" ? "name" : undefined} />}</div>)}
          <Row><Button type="submit" tone="primary">Save on this device</Button><Button act="emg-edit">Cancel</Button></Row>
        </form>
      )}
    </>
  );
}

export function MyCard() {
  const card = buildCommunicationCard(myWords.list(), myWords.allMeta(), myWords.getCaregiverNote());
  return (
    <>
      <div className="no-print flex flex-col gap-6">
        <Back />
        <Title lede="Kept on this device and never sent. Print it or save a PDF for appointments.">Personal Communication Card</Title>
        <Message />
      </div>
      <Card as="article" aria-label="Printable Personal Communication Card">
        <header className="flex flex-wrap items-start justify-between gap-2 border-b border-line pb-4"><div className="min-w-0 wrap-anywhere"><h2>Personal Communication Card</h2><Small>Made on this device with Wordbridge, {card.generatedAt}</Small></div><Pill tone="ok">On this device</Pill></header>
        {card.caregiverNote && <p className="rounded-control border-[1.5px] border-warn-edge bg-warn-soft px-4 py-3 text-warn"><b>Note for conversation partners:</b> {card.caregiverNote}</p>}
        {card.entries.length ? (
          <ul className="cols grid gap-3 sm:grid-cols-2">{card.entries.map((e) => (
            <li key={e.word} className="flex min-w-0 break-inside-avoid flex-col gap-1 rounded-control bg-sunk p-4">
              <div className="flex flex-wrap items-center gap-2"><b className="text-lg wrap-anywhere">{e.word}</b>{e.category && <Pill>{e.category}</Pill>}<span className="no-print ml-auto flex max-w-full flex-wrap"><Button act="speak-raw" v={e.word} tone="quiet" size="sm" aria-label={`Say ${e.word}`}><Icon name="speaker" /></Button><Button act="rm-word" v={e.word} tone="quiet" size="sm" aria-label={`Remove ${e.word}`}>Remove</Button></span></div>
              {e.cue && <Small>Cue: “{e.cue}”</Small>}
              {e.phrases.length > 0 && <ul className="list-disc pl-5 text-sm">{e.phrases.map((t) => <li key={t}>“{t}”</li>)}</ul>}
            </li>))}</ul>
        ) : <><p className="text-muted">No saved words yet. Find a word and tap “That&apos;s it”, or add one below.</p><Row className="no-print"><Button act="card-load-sample" icon="fileText">Load a sample card</Button></Row></>}
        <section className="flex flex-col gap-3 border-t border-line pt-4" aria-labelledby="h-repair"><h3 id="h-repair">When a conversation gets stuck</h3>{REPAIR_PHRASES.map((t) => <Sentence key={t} text={t} />)}</section>
      </Card>
      <Row className="no-print">
        <Button act="card-print" tone="primary" icon="print">Print or save as PDF</Button>
        <Button act="card-copy" icon="copy">Copy text</Button>
        <Button act="card-md" icon="download">Export Markdown</Button>
        <Button act="card-json" icon="download">Export JSON</Button>
        <span className="contents"><label htmlFor="card-import-input" className="big-target inline-flex! min-h-13 cursor-pointer items-center gap-2 rounded-control border-[1.5px] border-edge bg-surface px-4 py-2 font-semibold! hover:border-accent"><Icon name="book" />Import JSON</label>
          <input id="card-import-input" type="file" accept="application/json,.json" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void importCard(f); }} /></span>
      </Row>
      <Card className="no-print">
        <AddWord id="card-newword" label="Add a word to your card" placeholder="e.g. paracetamol, Meera, clinic" />
        <CaregiverNote value={card.caregiverNote} />
      </Card>
    </>
  );
}

function CaregiverNote({ value }: { value: string }) {
  return (
    <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); void act("save-caregiver-note", String(new FormData(e.currentTarget).get("note") ?? "")); }}>
      <label htmlFor="caregiver-note">A note for conversation partners or caregivers, if you want one</label>
      <Row className="flex-nowrap! max-[17em]:flex-wrap!"><input key={value} id="caregiver-note" name="note" type="text" className={cx(Field, "min-w-0")} placeholder="I sometimes need a moment to find the right word. Please give me time." defaultValue={value} /><Button type="submit">Save note</Button></Row>
    </form>
  );
}
