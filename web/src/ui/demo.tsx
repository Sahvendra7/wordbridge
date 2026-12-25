"use client";
import { DEMO_RUN_LABEL, DEMO_SCENARIOS, getDemoScenario } from "../demo.ts";
import { verifyConstraints } from "../parse.ts";
import { composeCue, rescueRequest } from "../prompt.ts";
import { getRuntimeConfig } from "../remoteConfig.ts";
import { cloudMode, getSafety, isOnline, s, tpl, type Telemetry } from "../store.ts";
import { Back, Button, Card, cx, Fact, H2, Options, Pill, Row, Small, Title } from "./kit.tsx";
import { Bridge } from "./bridge.tsx";
import { Inspector, Message, Phrases, Redacted, SafetyNote, seconds, Tile } from "./shared.tsx";

export function Demo() {
  const sc = getDemoScenario(s.demoId), step = s.demoStep, replay = s.demoMode === "replay";
  const emergency = sc.id === "medicine-safety" && s.demoEmergencyTest;
  const cue = emergency ? "chest pain and trouble breathing, need my epipen" : sc.cue;
  const req = rescueRequest(tpl, [composeCue({ text: cue, category: sc.category, firstLetter: sc.firstLetter })], sc.initial.cands, sc.savedWords);
  const near = step === "close" ? sc.nearMiss : undefined, rescued = step === "rescued" ? sc.cloudRescue : undefined;
  const check = verifyConstraints(near?.refinedCands ?? rescued?.rescuedCands ?? sc.initial.cands, { firstLetter: sc.firstLetter, category: sc.category });
  const canSend = isOnline() && cloudMode() !== "never";
  const common = { rawPayload: cue, redactedWords: sc.savedWords, recorded: replay, evalRef: sc.evalSourceRef };
  const telemetry: Telemetry | null = emergency ? null
    : near ? { ...common, route: "ONLY_ON_DEVICE", inferenceSource: "on_device", modelVersion: near.modelVersion, ms: near.ms, rawPayload: `${cue} (close to "${near.closeWord}")`, redactedPayload: "(Nothing sent)" }
    : step === "preview" ? { ...common, route: "ONLY_IN_CLOUD (awaiting consent)", inferenceSource: "pending", modelVersion: sc.cloudRescue?.modelVersion ?? getRuntimeConfig().cloudModel, ms: 0, redactedPayload: req.prompt }
    : rescued ? { ...common, route: "ONLY_IN_CLOUD", inferenceSource: "in_cloud", modelVersion: rescued.modelVersion, ms: rescued.ms, redactedPayload: req.prompt }
    : { ...common, route: sc.initial.route, inferenceSource: sc.initial.source, modelVersion: sc.initial.modelVersion, ms: sc.initial.ms, redactedPayload: req.said };

  return (
    <>
      <Back>Back to the app</Back>
      <Title lede="Five recorded examples from real runs. Works in any browser, with nothing to download.">Interactive Demo</Title>
      <Message />
      <Row className="justify-between">
        <Options label="Demo mode" act="demo-mode" value={s.demoMode} options={[{ v: "replay", label: "Guided replay" }, { v: "live", label: `Live model ${s.model === "ready" ? "(Nano ready)" : "(Cloud)"}` }]} />
        <Pill tone={replay ? "warn" : "ok"}>{replay ? "Recorded replay" : "Live model mode"}</Pill>
      </Row>
      <Small>{replay ? `${DEMO_RUN_LABEL}.` : "Live mode loads the chosen example into the real app."}</Small>

      <section className="flex flex-col gap-3" aria-labelledby="h-scenarios">
        <H2 id="h-scenarios">Choose an example</H2>
        <div className="cols grid gap-3 sm:grid-cols-2">
          {DEMO_SCENARIOS.map((d) => (
            <Button key={d.id} act="demo-select" v={d.id} tone="bare" size="none" pressed={d.id === sc.id} className={cx("flex-col items-start! justify-start! rounded-[20px] border-[1.5px] p-4 text-left!", d.id === sc.id ? "border-accent bg-accent-soft" : "border-line bg-surface enabled:hover:border-accent")}>
              <span className="flex w-full flex-wrap items-center justify-between gap-2"><b>{d.title}</b><Pill>{d.badge}</Pill></span><span className="text-sm font-normal text-muted">{d.summary}</span>
            </Button>
          ))}
        </div>
      </section>

      <Card aria-labelledby="h-stage">
        <div className="cols grid items-center gap-4 sm:grid-cols-[1fr_13rem]">
          <div className="flex min-w-0 flex-col gap-2"><H2 id="h-stage">{sc.title}</H2><p className="text-lg">“{cue}”</p>{(sc.category || sc.firstLetter) && <Row>{sc.category && <Pill>{sc.category}</Pill>}{sc.firstLetter && <Pill>Starts with {sc.firstLetter}</Pill>}</Row>}</div>
          {replay && !emergency && <Bridge planks={["said", "said", s.demoChosen ? "said" : "gap", "said", "said"]} word={s.demoChosen} className="mx-auto max-w-52" />}
        </div>
        <Small>Recorded in {sc.evalSourceRef}</Small>
        {sc.savedWords.length > 0 && <Fact icon="shield">Saved in <b>My words</b>: {sc.savedWords.join(", ")}. Shown as “…” in anything sent.</Fact>}
        {sc.id === "medicine-safety" && <Button act="demo-emergency-toggle" icon="alert" pressed={s.demoEmergencyTest} className="self-start">{s.demoEmergencyTest ? "Back to medicine cue" : "Try the emergency check"}</Button>}

        {!replay ? <Button act="demo-run-live" tone="primary" icon="play" className="self-start">Load this example into Wordbridge</Button> : <>
          <SafetyNote safety={getSafety(cue, sc.category)} technical />
          {emergency ? <Small>This note comes from the word check in the app&apos;s code. No model was asked, so there are no guesses to replay.</Small> : <>
            {check.note && <Fact icon="shield"><b>Checked in code:</b> {check.note}</Fact>}
            {step === "preview" ? (
              <Card tone="accent" aria-labelledby="h-demo-sent">
                <h3 id="h-demo-sent">What will be sent</h3>
                <dl><dt className="text-sm font-bold text-muted">What you said</dt><dd className="text-lg">“<Redacted text={req.said} />”</dd>{req.turnedDown.length > 0 && <><dt className="mt-2 text-sm font-bold text-muted">Turned down</dt><dd>{req.turnedDown.join(", ")}</dd></>}</dl>
                {req.hidden && <div><Pill tone="ok" icon="shield">Saved words ({sc.savedWords.join(", ")}) hidden as “…”</Pill></div>}
                <details><summary className="flex min-h-13 items-center text-sm font-bold text-accent">See exact prompt text</summary><pre className="rounded-control bg-sunk p-3"><Redacted text={req.prompt} /></pre></details>
                <Row><Button act="demo-send-once" tone="primary" disabled={!canSend}>{canSend ? "Send this once (replay)" : !isOnline() ? "Offline, so nothing can be sent" : "Cloud help is set to Never"}</Button><Button act="demo-step" v="initial">Not now</Button></Row>
              </Card>
            ) : <>
              <Fact icon={rescued ? "cloud" : "device"}>{near ? `Looked again on this device near “${near.closeWord}” in ${seconds(near.ms)}. Nothing was sent.` : rescued ? `Cloud help (Gemini) answered in ${seconds(rescued.ms)} after “Send this once”. Recorded replay.` : `Guessed on this device in ${seconds(sc.initial.ms)}. Nothing was sent. Recorded replay.`}</Fact>
              <div className="cols grid gap-3 sm:grid-cols-2">{check.items.map((item) => <Tile key={item.word} item={item} chosen={s.demoChosen === item.word} act="demo-tile" firstLetter={sc.firstLetter} />)}</div>
              {s.demoChosen && <Row><Button act="speak-word" v={s.demoChosen} tone="primary" icon="speaker">Speak “{s.demoChosen}”</Button><Button act="show-partner" v={s.demoChosen} icon="eye">Show large</Button></Row>}
              <Row>
                {sc.nearMiss && step === "initial" && <Button act="demo-step" v="close" icon="device">One is close (“{sc.nearMiss.closeWord}”)</Button>}
                {sc.cloudRescue && step !== "rescued" && <Button act="demo-step" v="preview" icon="cloud">Not it: see what would be sent</Button>}
                {step !== "initial" && <Button act="demo-step" v="initial" tone="quiet">Start this example again</Button>}
                <Button act="demo-phrases" tone="quiet" icon="sentence">{s.demoPhrasesOpen ? "Hide sentences" : "Help me say it"}</Button>
              </Row>
              {s.demoPhrasesOpen && <Phrases word={sc.phraseExample.targetWord} pack={sc.phraseExample.pack} ms={sc.phraseExample.ms} recorded />}
            </>}
          </>}
          <Button act="demo-next" className="self-start">Next example ({DEMO_SCENARIOS.findIndex((x) => x.id === sc.id) + 1} of {DEMO_SCENARIOS.length})</Button>
        </>}
      </Card>
      <Inspector force telemetry={telemetry} />
    </>
  );
}
