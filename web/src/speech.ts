// On-device speech only (Chrome processLocally). Never falls back to server recognition.
type Alt = { transcript: string };
const MIC = "Check that Chrome can use the microphone in System Settings";

/** Every segment's top alternative, joined. (The spike read only results[0][0] and lost words.) */
export function joinResults(results: ArrayLike<ArrayLike<Alt>>): string {
  return Array.from(results, (r) => r[0]?.transcript ?? "").join(" ").replace(/\s+/g, " ").trim();
}

export function speechErrorMessage(code: string): string {
  switch (code) {
    case "no-speech": return "I didn't hear anything. Tap and talk to try again.";
    case "audio-capture": return MIC;
    case "not-allowed": return "Microphone permission is off for this page";
    case "language-not-supported": return "On-device speech isn't installed";
    default: return "Speech stopped. You can type instead.";
  }
}

export class Listener {
  private rec: any;
  private onText: (text: string, final: boolean) => void;
  private onError: (msg: string) => void;
  private onEnd: () => void;
  /** onEnd: Chrome stopped listening by itself (silence, another app took the mic), not because of release(). */
  constructor(onText: (text: string, final: boolean) => void, onError: (msg: string) => void, onEnd: () => void = () => {}) {
    this.onText = onText; this.onError = onError; this.onEnd = onEnd;
  }
  start(): void {
    const SR = (globalThis as any).SpeechRecognition ?? (globalThis as any).webkitSpeechRecognition;
    const rec = SR ? new SR() : null;
    if (!rec || !("processLocally" in rec)) return this.onError("On-device speech isn't available in this browser");
    Object.assign(rec, { processLocally: true, lang: "en-US", continuous: true, interimResults: true });
    rec.onresult = (e: any) => this.onText(joinResults(e.results), e.results[e.results.length - 1]?.isFinal ?? false);
    rec.onerror = (e: any) => { if (this.rec === rec) this.onError(speechErrorMessage(e.error)); }; // after release() the person has moved on
    rec.onend = () => { if (this.rec === rec) { this.rec = undefined; this.onEnd(); } };
    this.rec = rec;
    rec.start();
  }
  /** Keep listening 1.5 s after release: Chrome drops the last word if the audio stops abruptly (09). */
  release(): void {
    const rec = this.rec;
    this.rec = undefined;
    if (rec) setTimeout(() => rec.stop(), 1500);
  }
}
