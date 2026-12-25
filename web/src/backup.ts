// "Back up my words": one file, locked with a passphrase in this browser (PBKDF2, then AES-GCM). No network.
import type { Progress } from "./practice.ts";
import type { WordMeta } from "./mywords.ts";

export type Entry = { word: string; meta: WordMeta };
const FORMAT = "wordbridge-backup", ITERATIONS = 600_000, MIN_PASSPHRASE = 8;
const INVALID = "That file isn't a Wordbridge backup, or it is damaged. Nothing was changed.";
const LOCKED = "That passphrase doesn't open this backup. Check it and try again. Nothing was changed.";

const toBase64 = (b: Uint8Array) => { let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
const fromBase64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function keyFor(passphrase: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<CryptoKey> {
  // The same words typed on another keyboard can be other characters, so é is always one character here.
  const raw = await crypto.subtle.importKey("raw", new TextEncoder().encode(passphrase.trim().normalize("NFKC")), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, raw, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

export async function sealBackup(entries: Entry[], passphrase: string): Promise<string> {
  if (passphrase.trim().length < MIN_PASSPHRASE) throw new Error(`Use a passphrase of ${MIN_PASSPHRASE} letters or more.`);
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await keyFor(passphrase, salt, ITERATIONS);
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(JSON.stringify({ entries })));
  return JSON.stringify({ format: FORMAT, version: 1, kdf: "PBKDF2-SHA-256", iterations: ITERATIONS, cipher: "AES-256-GCM", salt: toBase64(salt), iv: toBase64(iv), data: toBase64(new Uint8Array(data)) });
}

export async function openBackup(file: string, passphrase: string): Promise<Entry[]> {
  let salt, iv, data, iterations;
  try {
    const box = JSON.parse(file);
    ({ iterations } = box);
    if (box.format !== FORMAT || box.version !== 1 || !Number.isInteger(iterations) || iterations < 100_000 || iterations > 5_000_000) throw 0;
    salt = fromBase64(box.salt); iv = fromBase64(box.iv); data = fromBase64(box.data);
    if (salt.length !== 16 || iv.length !== 12 || data.length < 16) throw 0;
  } catch { throw new Error(INVALID); }
  let text;
  try { text = new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv }, await keyFor(passphrase, salt, iterations), data)); }
  catch { throw new Error(LOCKED); }
  try { return readEntries(JSON.parse(text)); } catch { throw new Error(INVALID); }
}

const isText = (v: unknown, max: number): v is string => typeof v === "string" && v.trim().length > 0 && v.length <= max;
const isCount = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= 0;
const isDay = (v: unknown) => typeof v === "string" && /^\d{4}-\d\d-\d\d$/.test(v);
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
/** Every field is one of these, and nothing else. */
const matches = (v: unknown, fields: Record<string, (x: unknown) => boolean>) => isRecord(v) && Object.entries(v).every(([k, x]) => Object.hasOwn(fields, k) && fields[k](x));

const PRACTICE: Record<keyof Progress, (v: unknown) => boolean> = {
  known: isCount, last: isCount, due: isCount, gap: isCount, ease: isCount, alone: isCount, helped: isCount, missed: isCount,
  days: (v) => Array.isArray(v) && v.length <= 50 && v.every(isDay),
};
const META: Record<keyof WordMeta, (v: unknown) => boolean> = {
  category: (v) => ["thing", "person", "place", "food", "action", "feeling", "medicine"].includes(v as string),
  cue: (v) => typeof v === "string" && v.length <= 5000,
  phrases: (v) => Array.isArray(v) && v.length <= 200 && v.every((p) => isText(p, 5000)),
  savedAt: isDay,
  practice: (v) => matches(v, PRACTICE) && isRecord(v) && "known" in v && "last" in v,
  photo: (v) => isText(v, 5_000_000) && /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(v),
};

/** Checks the opened contents. One wrong entry refuses the whole file. */
export function readEntries(data: unknown): Entry[] {
  const entries = isRecord(data) ? data.entries : undefined;
  const words = new Set<string>();
  const good = Array.isArray(entries) && entries.length <= 20_000 && entries.every((e) => {
    if (!matches(e, { word: (w) => isText(w, 5000) && w === w.trim().toLowerCase(), meta: (m) => matches(m, META) }) || !("word" in e) || !("meta" in e) || words.has(e.word)) return false;
    return words.add(e.word);
  });
  if (!good) throw new Error(INVALID);
  return entries as Entry[];
}
