import { test } from "node:test";
import assert from "node:assert/strict";
import { MyWords, searchMyWords, matchMyWordsLive, withoutMyWords, redactMyWords } from "./mywords.ts";

const memStore = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};
test("MyWords add/list/clear de-dupes and preserves metadata", () => {
  const m = new MyWords(memStore());
  m.add(" Meera ", { category: "person", cue: "my daughter" });
  m.add("meera", { phrases: ["Call Meera please."] });
  assert.deepEqual(m.list(), ["meera"]);
  assert.equal(m.getMeta("meera")?.category, "person");
  assert.deepEqual(m.getMeta("meera")?.phrases, ["Call Meera please."]);
  m.setCaregiverNote("Please give me time.");
  assert.equal(m.getCaregiverNote(), "Please give me time.");
  m.clear();
  assert.deepEqual(m.list(), []);
});
test("searchMyWords by first letter and cue word", () =>
  assert.deepEqual(searchMyWords(["meera", "metformin", "ravi"], "my daughter", "m"), ["meera", "metformin"]));
test("matchMyWordsLive matches prefix, substring, saved cue, and letter locally", () => {
  const words = ["kettle", "meera", "metformin"];
  const meta = { kettle: { cue: "boils water for tea" }, meera: { cue: "my daughter" } };
  assert.deepEqual(matchMyWordsLive(words, "mee", meta), ["meera"]);
  assert.deepEqual(matchMyWordsLive(words, "water for tea", meta), ["kettle"]);
  assert.deepEqual(matchMyWordsLive(words, "", meta, "m"), ["meera", "metformin"]);
});
test("withoutMyWords drops saved words from text bound for the cloud", () =>
  assert.deepEqual(withoutMyWords(["Meera", "key", "Aunt Meera", "dr. patel", "lock", "meerut"], ["meera", "dr patel"]), ["key", "lock", "meerut"]));
test("withoutMyWords: case, punctuation, -s/-es plurals and phrases; never part of another word", () =>
  assert.deepEqual(
    withoutMyWords(["KNIFE.", "knifes", "bread knife", "penknife", "knifepoint", "Keys", "boxes", "Meera's bag", "Dr  Patel"], ["knife", "key", "box", "meera", "dr. patel"]),
    ["penknife", "knifepoint"]));
test("withoutMyWords ignores saved entries with no letters", () =>
  assert.deepEqual(withoutMyWords(["lock"], ["!!"]), ["lock"]));
test("redactMyWords removes saved words from a description bound for the cloud", () =>
  assert.equal(redactMyWords("Meera's keys, near Dr. Patel … the boxes", ["meera", "key", "dr patel", "box"]), "…'s …, near … … the …"));
test("redactMyWords leaves text alone when nothing is saved", () =>
  assert.equal(redactMyWords("the thing you cut bread with", []), "the thing you cut bread with"));
test("a longer saved phrase wins over a saved word it starts with", () =>
  assert.equal(redactMyWords("ask Meera Sharma", ["meera", "meera sharma"]), "ask …"));
test("Unicode scripts (Hindi, Arabic, Japanese, Spanish) match and redact locally", () => {
  const words = ["दवाई", "دواء", "くすり", "café"];
  const meta = { "दवाई": { cue: "सुबह की गोली" }, "café": { cue: "hot drink" } };
  assert.deepEqual(searchMyWords(words, "मेरी दवाई चाहिए"), ["दवाई"]);
  assert.deepEqual(matchMyWordsLive(words, "गोली", meta), ["दवाई"]);
  assert.deepEqual(matchMyWordsLive(words, "دوا", meta), ["دواء"]);
  assert.equal(redactMyWords("मुझे दवाई और café चाहिए", ["दवाई", "café"]), "मुझे … और … चाहिए");
});
test("saved names are hidden in scripts without word spaces, with joined particles, and in either accent form", () => {
  const cases: [string, string, string][] = [
    ["田中さんに電話したい", "田中", "…さんに電話したい"],
    ["我想见王芳医生", "王芳", "我想见…医生"],
    ["मुझे मीरा से मिलना है", "मीरा", "मुझे … से मिलना है"],
    ["मीराजी को बुलाओ", "मीरा", "… को बुलाओ"],
    ["اتصل بمريم", "مريم", "اتصل …"],
    ["call Jose\u0301", "jos\u00e9", "call …"],
  ];
  for (const [text, name, want] of cases) {
    assert.equal(redactMyWords(text, [name]), want);
    assert.deepEqual(withoutMyWords([text], [name]), []);
  }
});
