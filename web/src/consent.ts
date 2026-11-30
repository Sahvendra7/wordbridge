import type { CloudMode } from "./route.ts";

const MODE = "wordbridge.cloudMode", OLD = "wordbridge.cloudConsent";
const get = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };

/** "ask" by default. An earlier "Cloud help on" choice becomes "always", so nothing changes for that person. */
export function getCloudMode(): CloudMode {
  const m = get(MODE);
  if (m === "never" || m === "ask" || m === "always") return m;
  return get(OLD) === "true" ? "always" : "ask";
}
export const setCloudMode = (m: CloudMode): void => { try { localStorage.setItem(MODE, m); } catch { /* private mode: stays "ask" */ } };
