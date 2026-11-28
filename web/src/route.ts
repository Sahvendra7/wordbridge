export type GuessMode = "ONLY_ON_DEVICE" | "PREFER_ON_DEVICE";

/** Without consent nothing may reach the cloud, so the SDK's own hybrid fallback is only allowed with consent. */
export const chooseGuessMode = (consent: boolean): GuessMode => (consent ? "PREFER_ON_DEVICE" : "ONLY_ON_DEVICE");

/** notItCount is the count after this tap. Only the first "Not it" escalates. */
export function nextAfterNotIt(p: { notItCount: number; consent: boolean; online: boolean }): "escalate" | "describe-again" | "offline" {
  if (p.notItCount !== 1 || !p.consent) return "describe-again";
  return p.online ? "escalate" : "offline";
}
