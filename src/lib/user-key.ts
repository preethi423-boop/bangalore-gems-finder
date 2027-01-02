const STORAGE_KEY = "namma-spot.google-api-key";
export const ZERO_GOOGLE_API_SENTINEL = "osm-zero-google-api";

/** Returns true when VITE_ZERO_GOOGLE_API=true (100% OpenStreetMap / self-hosted mode). */
export function isZeroGoogleApiMode(): boolean {
  const viteFlag =
    typeof import.meta !== "undefined" && import.meta.env
      ? String(import.meta.env.VITE_ZERO_GOOGLE_API ?? "").trim().toLowerCase()
      : "";
  if (viteFlag === "true" || viteFlag === "1") return true;
  if (typeof process !== "undefined" && process.env) {
    const nodeFlag = String(process.env.VITE_ZERO_GOOGLE_API ?? process.env.ZERO_GOOGLE_API ?? "")
      .trim()
      .toLowerCase();
    if (nodeFlag === "true" || nodeFlag === "1") return true;
  }
  return false;
}
const REJECTED_FLAG = "namma-spot.google-key-rejected";
const RETRY_FLAG = "namma-spot.google-key-retry";

export function getUserKey(): string {
  if (typeof window === "undefined") return "";
  try {
    return window.localStorage.getItem(STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

export function setUserKey(key: string) {
  if (typeof window === "undefined") return;
  const value = key.trim();
  if (value) window.localStorage.setItem(STORAGE_KEY, value);
  else window.localStorage.removeItem(STORAGE_KEY);
}

/** Google rejected the key that was in use (bad billing or restrictions). */
export function markMapsKeyRejected() {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(REJECTED_FLAG, "1");
  } catch {
    /* ignore */
  }
}

export function isMapsKeyRejected(): boolean {
  if (isZeroGoogleApiMode()) return false;
  if (typeof window === "undefined") return false;
  try {
    return window.sessionStorage.getItem(REJECTED_FLAG) === "1";
  } catch {
    return false;
  }
}

/** Clear the rejection so a newly saved key gets another chance. */
export function clearMapsKeyRejected() {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(REJECTED_FLAG);
    window.sessionStorage.removeItem(RETRY_FLAG);
  } catch {
    /* ignore */
  }
}

/** Allows exactly one page reload to retry with the fallback key. */
export function shouldRetryAfterKeyFailure(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (window.sessionStorage.getItem(RETRY_FLAG)) return false;
    window.sessionStorage.setItem(RETRY_FLAG, "1");
    return true;
  } catch {
    return false;
  }
}

/** The saved key, or the shared admin-configured browser key for new visitors. */
export function activeUserKey(): string {
  if (isZeroGoogleApiMode()) return ZERO_GOOGLE_API_SENTINEL;
  if (isMapsKeyRejected()) return "";
  return getUserKey() || (import.meta.env.VITE_LOVABLE_CONNECTOR_GOOGLE_MAPS_BROWSER_KEY ?? "");
}

/** Falls back to the built-in managed key when no saved key exists. */
export function effectiveMapsKey(): string {
  if (isZeroGoogleApiMode()) return ZERO_GOOGLE_API_SENTINEL;
  return activeUserKey() || (import.meta.env.VITE_LOVABLE_CONNECTOR_GOOGLE_MAPS_BROWSER_KEY ?? "");
}
