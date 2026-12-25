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

export type ListenerOptions = {
  lang?: string;
  /** When true, auto-resumes across hesitant pauses until release() is called (prevents silence-VAD cutoffs). */
  pauseTolerant?: boolean;
  maxRestarts?: number;
};

export class Listener {
  private rec: any;
  private onText: (text: string, final: boolean) => void;
  private onError: (msg: string) => void;
  private onEnd: () => void;
  private opts: ListenerOptions;
  private stopped = false;
  private prefix = "";
  private lastChunk = "";
  private restarts = 0;

  /** onEnd: Chrome stopped listening by itself (silence, another app took the mic), not because of release(). */
  constructor(
    onText: (text: string, final: boolean) => void,
    onError: (msg: string) => void,
    onEnd: () => void = () => {},
    opts: ListenerOptions = {},
  ) {
    this.onText = onText;
    this.onError = onError;
    this.onEnd = onEnd;
    this.opts = opts;
  }

  start(): void {
    this.stopped = false;
    this.prefix = "";
    this.lastChunk = "";
    this.restarts = 0;
    this.boot();
  }

  private boot(): void {
    const SR = (globalThis as any).SpeechRecognition ?? (globalThis as any).webkitSpeechRecognition;
    const rec = SR ? new SR() : null;
    if (!rec || !("processLocally" in rec)) return this.onError("On-device speech isn't available in this browser");
    Object.assign(rec, {
      processLocally: true,
      lang: this.opts.lang || "en-US",
      continuous: true,
      interimResults: true,
    });
    rec.onresult = (e: any) => {
      const chunk = joinResults(e.results);
      this.lastChunk = chunk;
      const combined = [this.prefix, chunk].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
      this.onText(combined, e.results[e.results.length - 1]?.isFinal ?? false);
    };
    rec.onerror = (e: any) => {
      if (this.rec !== rec) return;
      // In pause-tolerant mode, a "no-speech" pause during hesitation shouldn't abort the speaker.
      if (this.opts.pauseTolerant && e.error === "no-speech" && !this.stopped) return;
      // Fatal speech error: stop auto-resume so a subsequent onend cannot loop on a broken/denied mic.
      this.stopped = true;
      this.rec = undefined;
      this.onError(speechErrorMessage(e.error));
    };
    rec.onend = () => {
      if (this.rec !== rec) return;
      this.rec = undefined;
      const limit = this.opts.maxRestarts ?? 8;
      if (this.opts.pauseTolerant && !this.stopped && this.restarts < limit) {
        this.prefix = [this.prefix, this.lastChunk].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
        this.lastChunk = "";
        this.restarts += 1;
        this.boot();
        return;
      }
      this.onEnd();
    };
    this.rec = rec;
    try {
      rec.start();
    } catch {
      this.stopped = true;
      this.rec = undefined;
      this.onError(speechErrorMessage("unknown"));
    }
  }

  /** Keep listening 1.5 s after release: Chrome drops the last word if the audio stops abruptly (09). */
  release(): void {
    this.stopped = true;
    const rec = this.rec;
    this.rec = undefined;
    if (rec) setTimeout(() => rec.stop(), 1500);
  }
}
