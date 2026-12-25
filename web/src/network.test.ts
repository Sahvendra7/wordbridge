// Network boundary: drives the real Firebase AI SDK with fetch stubbed, and counts the requests that leave.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const sent: { url: string; body: any }[] = [];
let reply: () => Response = () => Response.json({ candidates: [{ content: { role: "model", parts: [{ text: "sugar\nhoney" }] }, finishReason: "STOP" }] });
(globalThis as any).fetch = async (url: string, init: RequestInit) => {
  if (init.signal?.aborted) throw new DOMException("aborted", "AbortError");
  sent.push({ url: String(url), body: JSON.parse(String(init.body)) });
  return reply();
};
const { ask, askRawText, askCloudWithRetry, guessModel, cloudModel } = await import("./ai.ts");
const { rescueRequest } = await import("./prompt.ts");
const { phraseBuilderRequest, parsePhrasePack } = await import("./phrases.ts");
const tpl = readFileSync(new URL("../../shared/prompt.txt", import.meta.url), "utf8");
const reset = () => { sent.length = 0; };

test("One is close / on-device only with no LanguageModel API (Safari, Firefox): zero requests", async () => {
  reset();
  await assert.rejects(ask(guessModel("ONLY_ON_DEVICE"), 'close to "coffee"'));
  assert.equal(sent.length, 0);
});

test("on-device calls when the SDK builds no on-device adapter: zero requests", async () => {
  reset();
  (globalThis as any).LanguageModel = { availability: async () => "available", create: async () => ({}) };
  try { await assert.rejects(ask(guessModel("ONLY_ON_DEVICE"), "p")); } finally { delete (globalThis as any).LanguageModel; }
  assert.equal(sent.length, 0);
});

test("Send this once: exactly one request, whose text is the previewed prompt, with no saved word", async () => {
  reset();
  const r = rescueRequest(tpl, ["sweet stuff for Meera's tea"], ["coffee", "meera"], ["meera"], ["honey"]);
  const g = await ask(cloudModel(), r.prompt);
  assert.equal(sent.length, 1);
  assert.match(sent[0].url, /generativelanguage|firebasevertexai/);
  const parts = sent[0].body.contents.flatMap((c: any) => c.parts.map((p: any) => p.text));
  assert.deepEqual(parts, [r.prompt]);
  assert.ok(parts[0].includes(r.said) && r.turnedDown.every((w) => parts[0].includes(w)) && r.close.every((w) => parts[0].includes(w)));
  assert.doesNotMatch(JSON.stringify(sent[0].body), /meera/i);
  assert.deepEqual(g.cands, ["sugar", "honey"]);
});

test("Help me say it (Phrase Builder): exact previewed prompt is sent once with saved words redacted", async () => {
  reset();
  reply = () => Response.json({
    candidates: [{
      content: {
        role: "model",
        parts: [{ text: "SHORT: Pass the sugar.\nPOLITE: Could you pass the sugar?\nDETAILED: I would like some sugar for my tea.\nBACKUP: The sweet white crystals.\nFOLLOWUPS: tea, spoon, milk" }],
      },
      finishReason: "STOP",
    }],
  });
  try {
    const req = phraseBuilderRequest("sugar", "sweet stuff for Meera's tea", ["meera"]);
    const res = await askRawText(cloudModel(), req.prompt);
    assert.equal(sent.length, 1);
    const parts = sent[0].body.contents.flatMap((c: any) => c.parts.map((p: any) => p.text));
    assert.deepEqual(parts, [req.prompt]);
    assert.doesNotMatch(JSON.stringify(sent[0].body), /meera/i);
    const pack = parsePhrasePack(res.text, "sugar");
    assert.equal(pack.short, "Pass the sugar.");
    assert.deepEqual(pack.followUps, ["tea", "spoon", "milk"]);
  } finally {
    reply = () => Response.json({ candidates: [{ content: { role: "model", parts: [{ text: "sugar\nhoney" }] }, finishReason: "STOP" }] });
  }
});

test("an abandoned lookup sends nothing", async () => {
  reset();
  const ctl = new AbortController(); ctl.abort();
  await assert.rejects(ask(cloudModel(), "p", undefined, { signal: ctl.signal }));
  assert.equal(sent.length, 0);
});

test("a 429 retry is not sent once the lookup is gone or Cloud help is Never", async () => {
  reset();
  reply = () => new Response(JSON.stringify({ error: { code: 429, message: "quota" } }), { status: 429 });
  try {
    await assert.rejects(askCloudWithRetry("p", async () => {}, (p) => ask(cloudModel(), p), () => false), /canceled/);
    assert.equal(sent.length, 1);
  } finally { reply = () => Response.json({ candidates: [] }); }
});
