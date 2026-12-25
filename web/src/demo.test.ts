import { test } from "node:test";
import assert from "node:assert/strict";
import { DEMO_SCENARIOS, getDemoScenario } from "./demo.ts";
import { assessSafety } from "./safety.ts";
import { composeCue, fillPrompt, rescueRequest } from "./prompt.ts";
import { phraseBuilderRequest } from "./phrases.ts";
import run from "../../eval/results/demo-2026-12-24.json" with { type: "json" };
import { readFileSync } from "node:fs";

const tpl = readFileSync(new URL("../../shared/prompt.txt", import.meta.url), "utf8");

test("demo exposes all 5 required curated scenarios", () => {
  assert.equal(DEMO_SCENARIOS.length, 5);
  const ids = DEMO_SCENARIOS.map((s) => s.id);
  assert.deepEqual(ids, ["everyday-hit", "near-miss", "cloud-rescue", "privacy-redaction", "medicine-safety"]);
  assert.equal(getDemoScenario("unknown").id, "everyday-hit");
});

test("every demo scenario has valid candidates, latency, eval reference, and phrase pack", () => {
  for (const sc of DEMO_SCENARIOS) {
    assert.ok(sc.initial.cands.length >= 4 && sc.initial.cands.length <= 5, sc.id);
    assert.ok(sc.initial.ms > 0, sc.id);
    assert.ok(sc.evalSourceRef.includes("eval/results/"), sc.id);
    assert.ok(sc.phraseExample.pack.short && sc.phraseExample.pack.polite && sc.phraseExample.pack.detailed, sc.id);
    assert.ok(sc.phraseExample.pack.followUps.length >= 2, sc.id);
  }
});

test("privacy redaction demo strips saved words to ellipsis", () => {
  const sc = getDemoScenario("privacy-redaction");
  const req = rescueRequest(tpl, [sc.cue], sc.cloudRescue!.rejected, sc.savedWords);
  assert.equal(req.hidden, true);
  assert.doesNotMatch(req.prompt, /meera/i);
  assert.doesNotMatch(req.prompt, /patel/i);
  assert.ok(req.said.includes("…"));
});

test("medicine safety demo triggers deterministic safety gate", () => {
  const sc = getDemoScenario("medicine-safety");
  const a = assessSafety(sc.cue, sc.category);
  assert.equal(a.level, "medicine");
  assert.ok(a.warning.includes("doctor or pharmacist"));
});

test("the recording used the prompts the app sends today, on the routes the demo shows", () => {
  for (const sc of DEMO_SCENARIOS) {
    const r: (typeof run.scenarios)[keyof typeof run.scenarios] & { nearMiss?: { prompt: string; source: string }; rescue?: { prompt: string; source: string } } = run.scenarios[sc.id];
    const cue = composeCue({ text: sc.cue, category: sc.category, firstLetter: sc.firstLetter });
    assert.equal(r.initial.prompt, fillPrompt(tpl, cue, { myWords: sc.savedWords }), sc.id);
    assert.equal(r.initial.source, "on_device", sc.id);
    assert.equal(r.phrases.prompt, phraseBuilderRequest(sc.phraseExample.targetWord, cue, sc.savedWords).prompt, sc.id);
    if (r.nearMiss) {
      const close = sc.nearMiss!.closeWord;
      assert.equal(r.nearMiss.prompt, fillPrompt(tpl, cue, { rejected: sc.initial.cands.filter((c) => c !== close), close: [close] }));
      assert.equal(r.nearMiss.source, "on_device");
    }
    if (r.rescue) {
      assert.equal(r.rescue.prompt, rescueRequest(tpl, [cue], sc.initial.cands, sc.savedWords).prompt);
      assert.equal(r.rescue.source, "in_cloud");
    }
  }
});

test("near miss and cloud rescue show a real miss first, then the word", () => {
  for (const id of ["near-miss", "cloud-rescue", "privacy-redaction"]) {
    const sc = getDemoScenario(id), word = sc.phraseExample.targetWord;
    assert.ok(!sc.initial.cands.includes(word), id);
    assert.ok((sc.nearMiss?.refinedCands ?? sc.cloudRescue!.rescuedCands).includes(word), id);
  }
});
