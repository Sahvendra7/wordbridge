import test from "node:test";
import assert from "node:assert/strict";
import { openBackup, readEntries, sealBackup } from "./backup.ts";
import { MyWords, type WordMeta } from "./mywords.ts";

const PASS = "blue kettle 42";
const photo = `data:image/jpeg;base64,${Buffer.from("fake picture".repeat(4000)).toString("base64")}`;
const entries: { word: string; meta: WordMeta }[] = [
  { word: "meera", meta: { category: "person", cue: "my daughter", phrases: ["Call Meera."], savedAt: "2026-06-01", photo, practice: { known: 2, last: 5, due: 9, gap: 3, ease: 2.6, alone: 2, helped: 1, days: ["2026-06-01"] } } },
  { word: "चाय", meta: {} },
];
const store = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }; };

test("a backup opens with its passphrase and gives back every word, clue, photo and practice count", async () => {
  const file = await sealBackup(entries, PASS);
  assert.deepEqual(await openBackup(file, PASS), entries);
  assert.doesNotMatch(file, /meera|daughter|image/i);
  assert.notEqual(file, await sealBackup(entries, PASS)); // new salt and nonce every time
});

test("a wrong passphrase, a changed file and a file that isn't a backup are all refused", async () => {
  const file = await sealBackup(entries, PASS), box = JSON.parse(file);
  await assert.rejects(openBackup(file, "blue kettle 43"), /passphrase/);
  await assert.rejects(openBackup(JSON.stringify({ ...box, data: `${box.data[0] === "A" ? "B" : "A"}${box.data.slice(1)}` }), PASS), /passphrase/);
  for (const bad of ["", "hello", "{}", "null", JSON.stringify({ ...box, version: 2 }), JSON.stringify({ ...box, iterations: 1 }), JSON.stringify({ ...box, iterations: 1e12 }), JSON.stringify({ ...box, salt: "!!" })]) {
    await assert.rejects(openBackup(bad, PASS), /isn't a Wordbridge backup/, bad.slice(0, 40));
  }
  await assert.rejects(sealBackup(entries, "short"), /8/);
});

test("what is inside is checked strictly: one bad entry and nothing is imported", () => {
  const ok = { word: "cup", meta: { cue: "for tea" } };
  assert.deepEqual(readEntries({ entries: [ok] }), [ok]);
  const bad: unknown[] = [
    { entries: "x" }, { entries: [ok, { word: "" }] }, { entries: [{ word: "a".repeat(9000), meta: {} }] }, { entries: [{ word: "Cup ", meta: {} }] }, { entries: [{ word: "cup", meta: { photo: "https://example.com/a.jpg" } }] },
    { entries: [{ word: "cup", meta: { photo: "data:image/svg+xml;base64,AAAA" } }] }, { entries: [{ word: "cup", meta: { category: "weapon" } }] }, { entries: [{ word: "cup", meta: { extra: 1 } }] },
    { entries: [{ word: "cup", meta: { practice: { known: -1, last: 0 } } }] }, { entries: [{ word: "cup", meta: { practice: { known: 1, last: 0, days: ["today"] } } }] }, { entries: [ok, ok] },
  ];
  for (const b of bad) assert.throws(() => readEntries(b), /isn't a Wordbridge backup/, JSON.stringify(b).slice(0, 90));
});

test("restoring adds to what is here, keeps newer practice, and changes nothing if there is no room", () => {
  const mine = new MyWords(store());
  mine.add("meera", { cue: "old clue", practice: { known: 7, last: 99 } }); mine.add("cup");
  mine.restore(entries);
  assert.deepEqual(mine.list(), ["meera", "cup", "चाय"]);
  assert.deepEqual([mine.getMeta("meera")?.cue, mine.getMeta("meera")?.photo, mine.getMeta("meera")?.practice?.known, mine.getMeta("meera")?.savedAt], ["my daughter", photo, 7, "2026-06-01"]);

  const full = store(), tight = new MyWords({ ...full, setItem: (k, v) => { if (v.length > 5000) throw new DOMException("full", "QuotaExceededError"); full.setItem(k, v); } });
  tight.add("cup");
  assert.throws(() => tight.restore(entries), /full/);
  assert.deepEqual(tight.list(), ["cup"]);
});
