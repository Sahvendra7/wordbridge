import { guessModel } from "./ai.ts";

export type ModelState = "ready" | "download" | "downloading" | "unsupported";
export type SpeechState = "ready" | "install" | "unsupported";
const textIO = { expectedInputs: [{ type: "text", languages: ["en"] }], expectedOutputs: [{ type: "text", languages: ["en"] }] };

export function toModelState(a: string | undefined): ModelState {
  return a === "available" ? "ready" : a === "downloadable" ? "download" : a === "downloading" ? "downloading" : "unsupported";
}
export function toSpeechState(a: string | undefined): SpeechState {
  return a === "available" ? "ready" : a === "downloadable" || a === "downloading" ? "install" : "unsupported";
}

export async function modelState(): Promise<ModelState> {
  const LM = (globalThis as any).LanguageModel;
  try { return toModelState(LM ? await LM.availability(textIO) : undefined); } catch { return "unsupported"; }
}
const SR = () => (globalThis as any).SpeechRecognition ?? (globalThis as any).webkitSpeechRecognition;
export async function speechState(): Promise<SpeechState> {
  try { return toSpeechState(SR()?.available ? await SR().available({ langs: ["en-US"], processLocally: true }) : undefined); }
  catch { return "unsupported"; }
}
export async function installSpeech(): Promise<boolean> {
  try { return Boolean(await SR()?.install?.({ langs: ["en-US"], processLocally: true })); } catch { return false; }
}
/** Must be called from a click (Chrome requires a user gesture to download the model). */
export async function downloadModel(onProgress: (f: number) => void): Promise<void> {
  await guessModel("ONLY_ON_DEVICE").initializeDeviceModel?.((p: any) => onProgress(Number(p?.loaded ?? p ?? 0)));
}
