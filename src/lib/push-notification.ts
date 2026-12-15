export const PUSH_POPUP_PREFIX = "[[PUSH_POPUP]] ";
export const CLOSED_PUSH_POPUPS_STORAGE_KEY = "namma_spot_closed_push_popups_v1";

export function encodePushPopupTitle(title: string, isPushPopup: boolean): string {
  const clean = stripPushPopupPrefix(title).trim();
  return isPushPopup ? `${PUSH_POPUP_PREFIX}${clean}` : clean;
}

export function stripPushPopupPrefix(rawTitle: string): string {
  if (!rawTitle) return "";
  return rawTitle.startsWith(PUSH_POPUP_PREFIX)
    ? rawTitle.slice(PUSH_POPUP_PREFIX.length)
    : rawTitle;
}

export function parsePushPopupTitle(rawTitle: string): {
  title: string;
  isPushPopup: boolean;
} {
  if (rawTitle && rawTitle.startsWith(PUSH_POPUP_PREFIX)) {
    return {
      title: rawTitle.slice(PUSH_POPUP_PREFIX.length),
      isPushPopup: true,
    };
  }
  return {
    title: rawTitle ?? "",
    isPushPopup: false,
  };
}

export function loadClosedPushPopupIds(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(CLOSED_PUSH_POPUPS_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? new Set(parsed.filter((item): item is string => typeof item === "string"))
      : new Set();
  } catch {
    return new Set();
  }
}

export function markPushPopupClosedLocal(id: string): Set<string> {
  const next = loadClosedPushPopupIds();
  next.add(id);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(
        CLOSED_PUSH_POPUPS_STORAGE_KEY,
        JSON.stringify(Array.from(next).slice(-100)),
      );
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}
