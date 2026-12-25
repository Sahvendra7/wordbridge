// Drives the app's real actions with the network and the on-device model stubbed, to see what each of them is given.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const saved = new Map<string, string>(), sent: string[] = [], spoken: { text: string; rate: number }[] = [];
const g = globalThis as any;
const noop = () => {};
g.localStorage = { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v), removeItem: (k: string) => void saved.delete(k) };
g.window = g; g.location = { hash: "", pathname: "/" }; g.history = { state: null, pushState: noop, replaceState: noop };
g.document = { getElementById: () => null, documentElement: { dataset: {} }, querySelectorAll: () => [] };
Object.defineProperty(g, "navigator", { configurable: true, value: { onLine: true, userAgent: "Chrome" } });
g.SpeechSynthesisUtterance = class { rate = 1; text: string; constructor(text: string) { this.text = text; } };
g.speechSynthesis = { cancel: noop, getVoices: () => [{ name: "Samantha", lang: "en-US", localService: true }], speak: (u: any) => void spoken.push({ text: u.text, rate: u.rate }) };
g.fetch = async (_url: string, init: RequestInit) => {
  sent.push(String(init.body));
  return Response.json({ candidates: [{ content: { role: "model", parts: [{ text: "saucer\nplate" }] }, finishReason: "STOP" }] });
};
const { act, myWords, s, setPrompts } = await import("./store.ts");
setPrompts(readFileSync(new URL("../../shared/prompt.txt", import.meta.url), "utf8"), "");

/** Says "That's it" to a word, the way a person does after a lookup. */
async function find(word: string) { s.chosen = word; await act("yes"); }
beforeEach(async () => { await act("start-over"); saved.clear(); sent.length = spoken.length = 0; s.model = "unsupported"; });

test("words found in this conversation are never sent to Cloud help, even after they are deleted from My words", async () => {
  saved.set("wordbridge.cloudMode", "always");
  await find("teapot"); await find("kettle");
  assert.deepEqual(s.found, ["teapot", "kettle"]);
  myWords.clear(); // so hiding My words can't be what keeps them out
  s.draft = "the flat thing under a cup"; await act("guess");
  assert.equal(s.screen, "tiles");
  await act("notit");
  assert.ok(sent.length >= 1);
  for (const body of sent) assert.doesNotMatch(body, /teapot|kettle|earlier in this conversation/i);
});

test("they are kept in memory only, at most three, and Start over forgets them", async () => {
  for (const w of ["cup", "teapot", "kettle", "cup", "milk"]) await find(w);
  assert.deepEqual(s.found, ["kettle", "cup", "milk"]);
  assert.ok(![...saved.keys()].some((k) => /found|context/i.test(k)));
  await act("start-over");
  assert.deepEqual(s.found, []);
});

test("Speak slowly uses three quarters speed", async () => {
  await act("speak-slow", "kettle");
  assert.deepEqual(spoken.at(-1), { text: "kettle", rate: 0.75 });
});
