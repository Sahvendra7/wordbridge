// The only place the app reads App Check settings. Next.js replaces each variable, by its exact name, at build time.
import { debugTokenSetting, type AppCheckOptions } from "./ai.ts";

export function appCheckOptions(): AppCheckOptions {
  const siteKey = process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY || undefined; // public by design; it ships in the bundle
  if (process.env.NODE_ENV !== "development") return { siteKey }; // production: the token line below is dropped
  return { siteKey, debugToken: debugTokenSetting(process.env.NEXT_PUBLIC_APPCHECK_DEBUG_TOKEN) };
}
