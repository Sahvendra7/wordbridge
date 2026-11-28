// Firebase AI Logic client: App Check, the consent-chosen guess model, the cloud escalation model.
import { initializeApp, type FirebaseApp } from "firebase/app";
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "firebase/app-check";
import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode, type AI } from "firebase/ai";
import config from "./firebase-config.json" with { type: "json" };
import { parseCandidates } from "./parse.ts";
import type { GuessMode } from "./route.ts";

export type Source = "on_device" | "in_cloud";
export type Guess = { cands: string[]; source: Source; ms: number };
type TextModel = { generateContent(p: string): Promise<{ response: { text(): string; inferenceSource?: string } }> };

const CLOUD_MODEL = "gemini-3.5-flash-lite";
const text = [{ type: "text" as const, languages: ["en"] }];
let app: FirebaseApp | undefined;
let ai: AI | undefined;
const models = new Map<string, TextModel>();

export type AppCheckOptions = { siteKey?: string; debugToken?: string | true };

/** "true" asks the SDK to generate a token and print it in the console; a UUID reuses a registered one. */
export function debugTokenSetting(raw: string | undefined): string | true | undefined {
  const v = raw?.trim();
  return !v ? undefined : v === "true" ? true : v;
}
export const isLocalDevHost = (host: string): boolean => host === "localhost" || host === "127.0.0.1";

/** The browser entry (app.ts) passes App Check options; the Node eval runner passes none. */
export function initFirebase(opts: AppCheckOptions = {}): void {
  if (app) return;
  if (opts.debugToken && typeof location !== "undefined" && isLocalDevHost(location.hostname)) {
    (self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN: string | true }).FIREBASE_APPCHECK_DEBUG_TOKEN = opts.debugToken;
  }
  app = initializeApp(config);
  // A missing key can't ship unnoticed: with App Check enforced (plan Task 8) every AI call would fail.
  if (opts.siteKey) {
    initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(opts.siteKey), isTokenAutoRefreshEnabled: true });
  } else if (typeof location !== "undefined") console.error("App Check is OFF: set VITE_RECAPTCHA_SITE_KEY in web/.env.local");
  ai = getAI(app, { backend: new GoogleAIBackend() });
}

function model(mode: GuessMode | "ONLY_IN_CLOUD") {
  initFirebase();
  if (!models.has(mode)) {
    models.set(mode, getGenerativeModel(ai!, {
      mode: InferenceMode[mode],
      inCloudParams: { model: CLOUD_MODEL },
      onDeviceParams: { createOptions: { expectedInputs: text, expectedOutputs: text } },
    }) as unknown as TextModel);
  }
  return models.get(mode)! as TextModel & { initializeDeviceModel?: (cb: (p: unknown) => void) => Promise<void> };
}
export const guessModel = (mode: GuessMode) => model(mode);
export const cloudModel = () => model("ONLY_IN_CLOUD");

export async function ask(m: TextModel, prompt: string, now: () => number = () => performance.now()): Promise<Guess> {
  const t0 = now();
  const r = await m.generateContent(prompt);
  const ms = Math.round(now() - t0);
  const source: Source = r.response.inferenceSource?.toLowerCase() === "on_device" ? "on_device" : "in_cloud";
  return { cands: parseCandidates(r.response.text()), source, ms };
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const is429 = (e: unknown) => /429/.test(String((e as Error)?.message ?? e));

/** Cloud escalation: one retry after 5 s on a rate limit, then Error("busy"). */
export async function askCloudWithRetry(prompt: string, sleep = wait, call: (p: string) => Promise<Guess> = (p) => ask(cloudModel(), p)): Promise<Guess> {
  try { return await call(prompt); } catch (e) {
    if (!is429(e)) throw e;
    await sleep(5000);
    try { return await call(prompt); } catch (e2) { throw is429(e2) ? new Error("busy") : e2; }
  }
}

/** The first on-device call is slow (11–18 s measured), so pay it before the person needs it. */
export async function warmUp(): Promise<void> {
  try { await ask(guessModel("ONLY_ON_DEVICE"), "ok"); } catch { /* warm-up is best effort */ }
}
