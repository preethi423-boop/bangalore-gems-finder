const STORAGE_KEY = "namma-spot.recent-searches.v1";
const MAX_ITEMS = 8;

export type RecentSearchItem = {
  query: string;
  placeId?: string;
  timestamp: number;
};

export function getRecentSearches(): RecentSearchItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x) => x && typeof x.query === "string" && x.query.trim().length > 0)
      .slice(0, MAX_ITEMS);
  } catch {
    return [];
  }
}

function persist(items: RecentSearchItem[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items.slice(0, MAX_ITEMS)));
  } catch {
    /* storage blocked or full */
  }
}

export function addRecentSearch(query: string, placeId?: string): RecentSearchItem[] {
  const trimmed = query.trim();
  if (!trimmed) return getRecentSearches();
  const normalized = trimmed.toLowerCase();
  const existing = getRecentSearches().filter(
    (item) => item.query.toLowerCase() !== normalized,
  );
  const next: RecentSearchItem[] = [
    { query: trimmed, placeId, timestamp: Date.now() },
    ...existing,
  ].slice(0, MAX_ITEMS);
  persist(next);
  return next;
}

export function removeRecentSearch(query: string): RecentSearchItem[] {
  const normalized = query.trim().toLowerCase();
  const next = getRecentSearches().filter((item) => item.query.toLowerCase() !== normalized);
  persist(next);
  return next;
}

export function clearRecentSearches(): RecentSearchItem[] {
  persist([]);
  return [];
}
