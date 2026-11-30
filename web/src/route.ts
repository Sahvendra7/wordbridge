export type GuessMode = "ONLY_ON_DEVICE" | "PREFER_ON_DEVICE";

/** Without consent nothing may reach the cloud, so the SDK's own hybrid fallback is only allowed with consent. */
export const chooseGuessMode = (consent: boolean): GuessMode => (consent ? "PREFER_ON_DEVICE" : "ONLY_ON_DEVICE");

/** Cloud help: never; ask each time, showing what would be sent; or always (no per-request question). */
export type CloudMode = "never" | "ask" | "always";

/** One cloud rescue per lookup. "ask" shows the exact request first; a later change of mode still works for this word. */
export function nextAfterNotIt(p: { rescued: boolean; mode: CloudMode; online: boolean }): "escalate" | "confirm" | "describe-again" | "offline" {
  if (p.rescued || p.mode === "never") return "describe-again";
  if (!p.online) return "offline";
  return p.mode === "always" ? "escalate" : "confirm";
}

export type GuessPlan = { mode: GuessMode; includeMyWords: boolean } | "mywords-search";

/**
 * PREFER_ON_DEVICE can fall back to the cloud by itself, so a prompt holding My words must use ONLY_ON_DEVICE
 * (spec: My words are never sent). With no local model, the cloud is used only with consent and a connection.
 */
export function guessPlan(p: { consent: boolean; online: boolean; modelReady: boolean; hasMyWords: boolean }): GuessPlan {
  if (p.modelReady) return p.hasMyWords ? { mode: "ONLY_ON_DEVICE", includeMyWords: true } : { mode: chooseGuessMode(p.consent), includeMyWords: false };
  return p.consent && p.online ? { mode: "PREFER_ON_DEVICE", includeMyWords: false } : "mywords-search";
}
