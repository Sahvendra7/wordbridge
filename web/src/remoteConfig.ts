// Phase 5: Safe offline-first Firebase Remote Config wrapper for non-sensitive operational defaults.
import type { FirebaseApp } from "firebase/app";
import { getRemoteConfig, fetchAndActivate, getValue } from "firebase/remote-config";

export type RuntimeConfig = {
  cloudModel: string;
  extraMedicineKeywords: string[];
  demoBannerEnabled: boolean;
  cloudTimeoutMs: number;
  retryDelayMs: number;
  source: "default" | "remote";
};

export const DEFAULT_RUNTIME_CONFIG: RuntimeConfig = {
  cloudModel: "gemini-3.5-flash-lite",
  extraMedicineKeywords: [],
  demoBannerEnabled: true,
  cloudTimeoutMs: 30_000,
  retryDelayMs: 5_000,
  source: "default",
};

export function parseKeywordList(raw: string): string[] {
  return raw
    .split(/[,;\n]+/)
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s.length >= 2 && s.length <= 40);
}

export function parseRuntimeConfig(raw: {
  cloudModel?: string;
  extraMedicineKeywords?: string;
  demoBannerEnabled?: boolean;
  cloudTimeoutMs?: number;
  retryDelayMs?: number;
}, source: "default" | "remote" = "remote"): RuntimeConfig {
  const model = raw.cloudModel?.trim();
  const timeout = Number(raw.cloudTimeoutMs);
  const retry = Number(raw.retryDelayMs);
  return {
    cloudModel: model && /^[a-z0-9._-]+$/i.test(model) ? model : DEFAULT_RUNTIME_CONFIG.cloudModel,
    extraMedicineKeywords: parseKeywordList(raw.extraMedicineKeywords ?? ""),
    demoBannerEnabled: typeof raw.demoBannerEnabled === "boolean" ? raw.demoBannerEnabled : DEFAULT_RUNTIME_CONFIG.demoBannerEnabled,
    cloudTimeoutMs: Number.isFinite(timeout) && timeout >= 5_000 && timeout <= 90_000 ? timeout : DEFAULT_RUNTIME_CONFIG.cloudTimeoutMs,
    retryDelayMs: Number.isFinite(retry) && retry >= 1_000 && retry <= 30_000 ? retry : DEFAULT_RUNTIME_CONFIG.retryDelayMs,
    source,
  };
}

let activeConfig: RuntimeConfig = { ...DEFAULT_RUNTIME_CONFIG };
export const getRuntimeConfig = (): RuntimeConfig => activeConfig;

/**
 * Loads non-sensitive operational config from Firebase Remote Config.
 * Always falls back silently to DEFAULT_RUNTIME_CONFIG when offline, in Node tests, or if unconfigured.
 */
export async function initRemoteConfig(app: FirebaseApp): Promise<RuntimeConfig> {
  if (typeof window === "undefined" || typeof navigator === "undefined" || !navigator.onLine) {
    return activeConfig;
  }
  try {
    const rc = getRemoteConfig(app);
    rc.settings.minimumFetchIntervalMillis = 3_600_000;
    rc.settings.fetchTimeoutMillis = 5_000;
    rc.defaultConfig = {
      default_cloud_model: DEFAULT_RUNTIME_CONFIG.cloudModel,
      extra_medicine_keywords: "",
      demo_banner_enabled: DEFAULT_RUNTIME_CONFIG.demoBannerEnabled,
      cloud_timeout_ms: DEFAULT_RUNTIME_CONFIG.cloudTimeoutMs,
      retry_delay_ms: DEFAULT_RUNTIME_CONFIG.retryDelayMs,
    };
    const activated = await fetchAndActivate(rc);
    activeConfig = parseRuntimeConfig({
      cloudModel: getValue(rc, "default_cloud_model").asString(),
      extraMedicineKeywords: getValue(rc, "extra_medicine_keywords").asString(),
      demoBannerEnabled: getValue(rc, "demo_banner_enabled").asBoolean(),
      cloudTimeoutMs: getValue(rc, "cloud_timeout_ms").asNumber(),
      retryDelayMs: getValue(rc, "retry_delay_ms").asNumber(),
    }, activated ? "remote" : "default");
  } catch {
    // Offline or Remote Config not enabled on project: strict offline defaults remain active.
  }
  return activeConfig;
}
