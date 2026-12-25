// Natural voice selection for Web SpeechSynthesis.
// Filters out macOS novelty/robotic voices (e.g. Albert, Bahh, Bad News, Zarvox) that Chrome
// otherwise picks first alphabetically when `utterance.voice` is left unset.

export interface VoiceLike {
  name: string;
  lang: string;
  localService?: boolean;
  default?: boolean;
}

const NOVELTY_VOICES = new Set([
  "albert",
  "bad news",
  "bahh",
  "bells",
  "boing",
  "bubbles",
  "cellos",
  "eddy",
  "flo",
  "fred",
  "good news",
  "grandma",
  "grandpa",
  "jester",
  "junior",
  "kathy",
  "organ",
  "ralph",
  "reed",
  "rocko",
  "sandy",
  "shelley",
  "superstar",
  "trinoids",
  "whisper",
  "wobble",
  "zarvox",
]);

const PREFERRED_NAMES = [
  "samantha",
  "ava",
  "allison",
  "zoe",
  "siri",
  "google us english",
  "google uk english female",
  "google uk english male",
  "microsoft aria",
  "microsoft jenny",
  "microsoft guy",
  "karen",
  "daniel",
  "moira",
  "tessa",
  "serena",
  "rishi",
  "lekha",
  "isha",
  "veena",
  "kyoko",
  "mónica",
  "monica",
  "paulina",
  "tingting",
  "majed",
  "maged",
];

/** Returns true if the voice is a known robotic or novelty voice that should never be auto-selected. */
export function isNoveltyVoice(name: string): boolean {
  const lower = name.trim().toLowerCase();
  if (!lower) return true;
  if (lower.includes("espeak") || lower.includes("eloquence")) return true;
  for (const bad of NOVELTY_VOICES) {
    if (lower === bad || lower.startsWith(`${bad} (`) || lower.startsWith(`${bad} `)) return true;
  }
  return false;
}

function voiceScore(v: VoiceLike, targetLang: string, offline = false): number {
  const name = v.name.toLowerCase();
  const lang = v.lang.toLowerCase().replace("_", "-");
  const want = targetLang.toLowerCase().replace("_", "-");
  const wantBase = want.split("-")[0];
  const langBase = lang.split("-")[0];

  if (isNoveltyVoice(v.name)) return -1000;

  let score = 0;
  if (lang === want) score += 100;
  else if (langBase === wantBase) score += 70;
  else if (langBase === "en") score += 20;

  // When offline, network-backed voices (localService === false) can fail silently.
  if (offline) {
    if (v.localService === true) score += 80;
    else if (v.localService === false) score -= 120;
  }

  // Prefer Neural / Natural / Enhanced / Premium / Online voices
  if (/(natural|neural|premium|enhanced|online)/i.test(name)) score += 60;
  if (name.startsWith("google ")) score += 45;
  if (name.includes("siri")) score += 50;

  for (let i = 0; i < PREFERRED_NAMES.length; i++) {
    if (name.includes(PREFERRED_NAMES[i])) {
      score += 40 - Math.min(i, 20);
      break;
    }
  }

  // Slight preference for non-compact voices
  if (name.includes("compact")) score -= 25;
  if (v.default && langBase === wantBase) score += 10;

  return score;
}

/** Filters out novelty voices and sorts natural voices best-first for the given language. */
export function listCleanVoices<T extends VoiceLike>(voices: readonly T[], targetLang: string, offline = false): T[] {
  return voices
    .filter((v) => !isNoveltyVoice(v.name))
    .sort((a, b) => voiceScore(b, targetLang, offline) - voiceScore(a, targetLang, offline) || a.name.localeCompare(b.name));
}

/** Picks the best natural voice for `targetLang`, honoring an explicit user `preferredName` if available. */
export function pickBestVoice<T extends VoiceLike>(
  voices: readonly T[],
  targetLang: string,
  preferredName?: string,
  offline = false,
): T | undefined {
  if (!voices.length) return undefined;
  if (preferredName) {
    const exact = voices.find((v) => v.name === preferredName);
    if (exact && (!offline || exact.localService !== false)) return exact;
  }
  const clean = listCleanVoices(voices, targetLang, offline);
  return clean[0] ?? voices[0];
}
