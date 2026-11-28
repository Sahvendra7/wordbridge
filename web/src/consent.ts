const KEY = "wordbridge.cloudConsent", ASKED = "wordbridge.consentAsked";
const get = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode: consent stays off */ } };

export const getConsent = (): boolean => get(KEY) === "true";
export const setConsent = (v: boolean): void => { set(KEY, String(v)); set(ASKED, "true"); };
export const consentAsked = (): boolean => get(ASKED) === "true";
