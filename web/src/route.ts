export type GuessMode = "ONLY_ON_DEVICE" | "PREFER_ON_DEVICE";

/** Without consent nothing may reach the cloud, so the SDK's own hybrid fallback is only allowed with consent. */
export const chooseGuessMode = (consent: boolean): GuessMode => (consent ? "PREFER_ON_DEVICE" : "ONLY_ON_DEVICE");

/** notItCount is the count after this tap. Only the first "Not it" escalates. */
export function nextAfterNotIt(p: { notItCount: number; consent: boolean; online: boolean }): "escalate" | "describe-again" | "offline" {
  if (p.notItCount !== 1 || !p.consent) return "describe-again";
  return p.online ? "escalate" : "offline";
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
