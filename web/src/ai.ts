// Firebase AI Logic client: App Check, the consent-chosen guess model, the cloud escalation model.
import { initializeApp, type FirebaseApp } from "firebase/app";
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "firebase/app-check";
import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode, type AI } from "firebase/ai";
import config from "./firebase-config.json" with { type: "json" };
import { parseCandidates } from "./parse.ts";
import type { GuessMode } from "./route.ts";
import { getRuntimeConfig, initRemoteConfig } from "./remoteConfig.ts";

export type Source = "on_device" | "in_cloud";
export type Guess = { cands: string[]; source: Source; ms: number; modelVersion?: string };
/** signal cancels the request when the lookup is abandoned; timeout bounds a slow cloud call (SDK default is 180 s). */
export type CallOptions = { signal?: AbortSignal; timeout?: number };
type TextModel = { generateContent(p: string, o?: CallOptions): Promise<{ response: { text(): string; inferenceSource?: string; modelVersion?: string } }> };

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

let appCheck: AppCheckOptions = {};
/** The browser entry (store.ts) sets this before anything runs; the Node eval runner has none. */
export const setAppCheckOptions = (o: AppCheckOptions): void => { appCheck = o; };

/** Everything that may contact Google (App Check, Remote Config, Gemini). Not called while Cloud help is Never. */
export function initFirebase(): void {
  if (app) return;
  if (appCheck.debugToken && typeof location !== "undefined" && isLocalDevHost(location.hostname)) {
    (self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN: string | true }).FIREBASE_APPCHECK_DEBUG_TOKEN = appCheck.debugToken;
  }
  app = initializeApp(config);
  // A missing key can't ship unnoticed: with App Check enforced (plan Task 8) every AI call would fail.
  if (appCheck.siteKey) {
    initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(appCheck.siteKey), isTokenAutoRefreshEnabled: true });
  } else if (typeof location !== "undefined") console.error("App Check is OFF: set NEXT_PUBLIC_RECAPTCHA_SITE_KEY in web/.env.local");
  ai = getAI(app, { backend: new GoogleAIBackend() });
  // Non-blocking Remote Config refresh in browser environments only (strict offline defaults always apply).
  if (typeof window !== "undefined") void initRemoteConfig(app);
}

/** On-device calls use their own Firebase app with no App Check token, so the enforced backend would reject any that strayed. */
let deviceAi: AI | undefined;
const onDeviceAi = (): AI => (deviceAi ??= getAI(initializeApp(config, "on-device"), { backend: new GoogleAIBackend() }));

// The SDK builds its on-device adapter only when LanguageModel exists; without one, ONLY_ON_DEVICE quietly calls the cloud.
const NO_DEVICE: TextModel = { generateContent: async () => { throw new Error("The on-device model isn't available in this browser."); } };

function model(mode: GuessMode | "ONLY_IN_CLOUD") {
  if (mode === "ONLY_ON_DEVICE" && !(globalThis as { LanguageModel?: unknown }).LanguageModel) return NO_DEVICE as TextModel & { initializeDeviceModel?: undefined };
  if (mode !== "ONLY_ON_DEVICE") initFirebase();
  const cloudModelName = getRuntimeConfig().cloudModel;
  const cacheKey = `${mode}:${cloudModelName}`;
  if (!models.has(cacheKey)) {
    models.set(cacheKey, getGenerativeModel(mode === "ONLY_ON_DEVICE" ? onDeviceAi() : ai!, {
      mode: InferenceMode[mode],
      inCloudParams: { model: cloudModelName },
      onDeviceParams: { createOptions: { expectedInputs: text, expectedOutputs: text } },
    }) as unknown as TextModel);
  }
  const m = models.get(cacheKey)!;
  // Fail closed: with no on-device adapter the SDK sends even ONLY_ON_DEVICE requests to the cloud.
  if (mode === "ONLY_ON_DEVICE" && !(m as { chromeAdapter?: unknown }).chromeAdapter) return NO_DEVICE as TextModel & { initializeDeviceModel?: undefined };
  return m as TextModel & { initializeDeviceModel?: (cb: (p: unknown) => void) => Promise<void> };
}
export const guessModel = (mode: GuessMode) => model(mode);
export const cloudModel = () => model("ONLY_IN_CLOUD");

export async function ask(m: TextModel, prompt: string, now: () => number = () => performance.now(), opts?: CallOptions): Promise<Guess> {
  const t0 = now();
  const r = await m.generateContent(prompt, opts);
  const ms = Math.round(now() - t0);
  const source: Source = r.response.inferenceSource?.toLowerCase() === "on_device" ? "on_device" : "in_cloud";
  return {
    cands: parseCandidates(r.response.text()),
    source,
    ms,
    ...(r.response.modelVersion ? { modelVersion: r.response.modelVersion } : {}),
  };
}

/** Raw text call for structured cloud synthesis workloads (e.g., Conversation Phrase Builder). */
export async function askRawText(
  m: TextModel,
  prompt: string,
  now: () => number = () => performance.now(),
  opts?: CallOptions,
): Promise<{ text: string; source: Source; ms: number; modelVersion: string }> {
  const t0 = now();
  const r = await m.generateContent(prompt, opts);
  const ms = Math.round(now() - t0);
  const source: Source = r.response.inferenceSource?.toLowerCase() === "on_device" ? "on_device" : "in_cloud";
  const modelVersion = r.response.modelVersion ?? (source === "on_device" ? "gemini-nano" : getRuntimeConfig().cloudModel);
  return { text: r.response.text(), source, ms, modelVersion };
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const is429 = (e: unknown) => /429/.test(String((e as Error)?.message ?? e));

export const CLOUD_TIMEOUT_MS = 30_000;

/**
 * Cloud escalation: one retry after retryDelayMs on a rate limit, then Error("busy"). The retry is sent only if
 * stillWanted() is true after the wait (same lookup, Cloud help not switched to Never); otherwise Error("canceled").
 */
export async function askCloudWithRetry<T = Guess>(
  prompt: string,
  sleep = wait,
  call: (p: string) => Promise<T> = (p) => ask(cloudModel(), p) as Promise<T>,
  stillWanted: () => boolean = () => true,
): Promise<T> {
  try { return await call(prompt); } catch (e) {
    if (!is429(e)) throw e;
    await sleep(getRuntimeConfig().retryDelayMs);
    if (!stillWanted()) throw new Error("canceled");
    try { return await call(prompt); } catch (e2) { throw is429(e2) ? new Error("busy") : e2; }
  }
}

/** The first on-device call is slow (11–18 s measured), so pay it before the person needs it. */
export async function warmUp(): Promise<void> {
  try { await ask(guessModel("ONLY_ON_DEVICE"), "ok"); } catch { /* warm-up is best effort */ }
}
