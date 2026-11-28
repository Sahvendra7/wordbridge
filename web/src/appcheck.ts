// The only place the app reads App Check settings. Each variable is read by its exact name, never the whole
// import.meta.env object: in a production build Vite turns that object into a literal holding every VITE_ value.
import { debugTokenSetting, type AppCheckOptions } from "./ai.ts";

export function appCheckOptions(): AppCheckOptions {
  const siteKey = import.meta.env.VITE_RECAPTCHA_SITE_KEY || undefined; // public by design; it ships in the bundle
  if (!import.meta.env.DEV) return { siteKey }; // production: becomes `if (true) return`, so the token line below is dropped
  return { siteKey, debugToken: debugTokenSetting(import.meta.env.VITE_APPCHECK_DEBUG_TOKEN) };
}
