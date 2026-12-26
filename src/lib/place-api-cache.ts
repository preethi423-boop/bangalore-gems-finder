/* eslint-disable @typescript-eslint/no-explicit-any */

export type PlaceCacheEntityType = "place_details" | "nearby_sections";

export const PLACE_DETAILS_FIELDS = [
  "id",
  "displayName",
  "formattedAddress",
  "location",
  "rating",
  "userRatingCount",
  "priceLevel",
  "primaryTypeDisplayName",
  "editorialSummary",
  "nationalPhoneNumber",
  "websiteUri",
  "googleMapsUri",
  "reviews",
  "photos",
  "accessibilityOptions",
  "parkingOptions",
  "regularOpeningHours",
] as const;

export const DEFAULT_PLACE_DETAILS_TTL_DAYS = 7;
export const DEFAULT_NEARBY_SECTIONS_TTL_DAYS = 3;

export type PlaceCacheLookupParams = {
  cacheKey: string;
  entityType: PlaceCacheEntityType;
  requestedFields: string[];
  placeId?: string;
  latBucket?: number;
  lngBucket?: number;
  rangeKm?: number;
};

export type PlaceCacheLookupResult = {
  requestCount: number;
  isCached: boolean;
  cachedPayload: Record<string, any>;
  storedFields: string[];
  missingFields: string[];
  available: boolean;
};

export type PlaceCacheMergeParams = {
  cacheKey: string;
  newFields: string[];
  newPayload: Record<string, any>;
  ttlDays?: number;
};

export type PlaceApiCacheAdapter = {
  trackAndGet: (params: PlaceCacheLookupParams) => Promise<PlaceCacheLookupResult | null>;
  merge: (params: PlaceCacheMergeParams) => Promise<void>;
};

let testAdapterOverride: PlaceApiCacheAdapter | null = null;

/**
 * Allows unit tests to inject a deterministic in-memory cache adapter
 * without requiring a live Supabase connection.
 */
export function setPlaceApiCacheAdapterForTests(adapter: PlaceApiCacheAdapter | null): void {
  testAdapterOverride = adapter;
}

export function normalizeRequestedFields(fields: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of fields) {
    const f = raw.trim();
    if (f && !seen.has(f)) {
      seen.add(f);
      out.push(f);
    }
  }
  return out;
}

export function buildPlaceDetailsCacheKey(placeId: string): string {
  return `place:${placeId.trim()}`;
}

/**
 * Buckets coordinates to 3 decimal places (~110m grid) so repeat nearby
 * requests for the same place or spot resolve to the same indexed DB row.
 */
export function buildNearbyCacheKey(
  lat: number,
  lng: number,
  rangeKm: number,
): {
  cacheKey: string;
  latBucket: number;
  lngBucket: number;
  rangeKm: number;
} {
  const latBucket = Number(lat.toFixed(3));
  const lngBucket = Number(lng.toFixed(3));
  const normalizedRange = Number((rangeKm > 0 ? rangeKm : 5).toFixed(2));
  return {
    cacheKey: `nearby:${latBucket.toFixed(3)}:${lngBucket.toFixed(3)}:${normalizedRange}km`,
    latBucket,
    lngBucket,
    rangeKm: normalizedRange,
  };
}

function fallbackMiss(requestedFields: string[]): PlaceCacheLookupResult {
  return {
    requestCount: 1,
    isCached: false,
    cachedPayload: {},
    storedFields: [],
    missingFields: requestedFields,
    available: false,
  };
}

function parseRpcRow(row: any, requestedFields: string[]): PlaceCacheLookupResult {
  if (!row || typeof row !== "object") {
    return fallbackMiss(requestedFields);
  }
  const requestCount = Number(row.request_count ?? 1);
  const isCached = Boolean(row.is_cached);
  const cachedPayload =
    row.cached_payload && typeof row.cached_payload === "object"
      ? (row.cached_payload as Record<string, any>)
      : {};
  const storedFields = Array.isArray(row.stored_fields)
    ? row.stored_fields.map((v: unknown) => String(v))
    : [];
  const missingFields = Array.isArray(row.missing_fields)
    ? row.missing_fields.map((v: unknown) => String(v))
    : requestedFields;

  return {
    requestCount: Number.isFinite(requestCount) && requestCount > 0 ? requestCount : 1,
    isCached,
    cachedPayload,
    storedFields,
    missingFields,
    available: true,
  };
}

/**
 * Picks only the fields requested in a delta call so we never overwrite
 * unrelated cached keys with undefined values.
 */
export function pickDeltaFields(
  rawPayload: Record<string, any>,
  requestedFields: readonly string[],
): Record<string, any> {
  const picked: Record<string, any> = {};
  for (const field of requestedFields) {
    if (Object.prototype.hasOwnProperty.call(rawPayload, field) && rawPayload[field] !== undefined) {
      picked[field] = rawPayload[field];
    }
  }
  return picked;
}

async function getClientSupabaseForCache(): Promise<any | null> {
  if (typeof window === "undefined") return null;
  try {
    const { supabase } = await import("@/integrations/supabase/client");
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.user?.id) return null;
    return supabase as any;
  } catch {
    return null;
  }
}

export async function trackAndGetPlaceCacheClient(
  params: PlaceCacheLookupParams,
): Promise<PlaceCacheLookupResult> {
  const requestedFields = normalizeRequestedFields(params.requestedFields);
  if (testAdapterOverride) {
    const res = await testAdapterOverride.trackAndGet({ ...params, requestedFields });
    return res ?? fallbackMiss(requestedFields);
  }

  const db = await getClientSupabaseForCache();
  if (!db) return fallbackMiss(requestedFields);

  try {
    const { data, error } = await db.rpc("track_and_get_place_cache", {
      p_cache_key: params.cacheKey,
      p_entity_type: params.entityType,
      p_requested_fields: requestedFields,
      p_place_id: params.placeId ?? null,
      p_lat_bucket: params.latBucket ?? null,
      p_lng_bucket: params.lngBucket ?? null,
      p_range_km: params.rangeKm ?? null,
    });

    if (error) return fallbackMiss(requestedFields);
    const row = Array.isArray(data) ? data[0] : data;
    return parseRpcRow(row, requestedFields);
  } catch {
    return fallbackMiss(requestedFields);
  }
}

export async function mergePlaceApiCacheClient(params: PlaceCacheMergeParams): Promise<void> {
  const newFields = normalizeRequestedFields(params.newFields);
  if (!newFields.length) return;

  if (testAdapterOverride) {
    await testAdapterOverride.merge({ ...params, newFields });
    return;
  }

  const db = await getClientSupabaseForCache();
  if (!db) return;

  try {
    await db.rpc("merge_place_api_cache", {
      p_cache_key: params.cacheKey,
      p_new_fields: newFields,
      p_new_payload: params.newPayload,
      p_ttl_days: params.ttlDays ?? DEFAULT_PLACE_DETAILS_TTL_DAYS,
    });
  } catch {
    // Non-blocking cache write: ignore missing migration or transient errors.
  }
}

export async function trackAndGetPlaceCacheWithDb(
  db: any,
  params: PlaceCacheLookupParams,
): Promise<PlaceCacheLookupResult> {
  const requestedFields = normalizeRequestedFields(params.requestedFields);
  if (!db) return fallbackMiss(requestedFields);

  try {
    const { data, error } = await db.rpc("track_and_get_place_cache", {
      p_cache_key: params.cacheKey,
      p_entity_type: params.entityType,
      p_requested_fields: requestedFields,
      p_place_id: params.placeId ?? null,
      p_lat_bucket: params.latBucket ?? null,
      p_lng_bucket: params.lngBucket ?? null,
      p_range_km: params.rangeKm ?? null,
    });

    if (error) return fallbackMiss(requestedFields);
    const row = Array.isArray(data) ? data[0] : data;
    return parseRpcRow(row, requestedFields);
  } catch {
    return fallbackMiss(requestedFields);
  }
}

export async function mergePlaceApiCacheWithDb(
  db: any,
  params: PlaceCacheMergeParams,
): Promise<void> {
  const newFields = normalizeRequestedFields(params.newFields);
  if (!db || !newFields.length) return;

  try {
    await db.rpc("merge_place_api_cache", {
      p_cache_key: params.cacheKey,
      p_new_fields: newFields,
      p_new_payload: params.newPayload,
      p_ttl_days: params.ttlDays ?? DEFAULT_PLACE_DETAILS_TTL_DAYS,
    });
  } catch {
    // Non-blocking cache write.
  }
}
