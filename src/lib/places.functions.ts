import { createServerFn } from "@tanstack/react-start";
import { requireSubscriptionAccess } from "./subscription.server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { photoResource, readPlacePhotos, type PlacePhoto } from "./place-photos";
import type { GoogleApiActionType } from "./google-api-usage";
import {
  buildNearbyCacheKey,
  buildPlaceDetailsCacheKey,
  DEFAULT_NEARBY_SECTIONS_TTL_DAYS,
  DEFAULT_PLACE_DETAILS_TTL_DAYS,
  mergePlaceApiCacheWithDb,
  pickDeltaFields,
  PLACE_DETAILS_FIELDS,
  trackAndGetPlaceCacheWithDb,
} from "./place-api-cache";

const GATEWAY = "https://connector-gateway.lovable.dev/google_maps";

export type PlaceLite = {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  rating?: number;
  ratingCount?: number;
  priceLevel?: string;
  primaryType?: string;
  photoName?: string;
};

export type PlaceSuggestion = {
  placeId: string;
  mainText: string;
  secondaryText: string;
  fullText: string;
};

export type PlaceReview = {
  author: string;
  rating: number;
  text: string;
  relative: string;
};

export type PlaceDetails = PlaceLite & {
  photos?: PlacePhoto[];
  summary?: string;
  phone?: string;
  website?: string;
  mapsUri?: string;
  reviews: PlaceReview[];
  wheelchair?: boolean;
  parkingStatus: "available" | "not_available" | "unknown";
  parkingTypes: string[];
  hours: string[];
};

export type NearbyGroup = {
  key: string;
  label: string;
  places: PlaceLite[];
  error?: string;
};

function ownKey() {
  return process.env.GOOGLE_API_KEY?.trim() || "";
}

function base() {
  // Gateway paths start with "/places/v1"; Google's own host expects "/v1".
  return ownKey() ? "https://places.googleapis.com/__strip" : GATEWAY;
}

function apiUrl(path: string) {
  const b = base();
  return b.endsWith("/__strip") ? `https://places.googleapis.com${path.replace(/^\/places/, "")}` : `${b}${path}`;
}

function buildHeaders(mask: string): Record<string, string> {
  const own = ownKey();
  if (own) return { "X-Goog-Api-Key": own, "Content-Type": "application/json", "X-Goog-FieldMask": mask };
  const lovableKey = process.env.LOVABLE_API_KEY;
  const connKey = process.env.GOOGLE_MAPS_API_KEY;
  if (!lovableKey || !connKey) throw new Error("Maps connection is not configured.");
  return {
    Authorization: `Bearer ${lovableKey}`,
    "X-Connection-Api-Key": connKey,
    "Content-Type": "application/json",
    "X-Goog-FieldMask": mask,
  };
}

async function logServerGoogleApiUsage(actionType: GoogleApiActionType, queryText?: string | null) {
  try {
    const [{ getRequest }, { supabaseAdmin }] = await Promise.all([
      import("@tanstack/react-start/server"),
      import("@/integrations/supabase/client.server"),
    ]);
    const authHeader = getRequest().headers.get("authorization") ?? "";
    const token = authHeader.toLowerCase().startsWith("bearer ")
      ? authHeader.slice(7).trim()
      : "";
    if (!token) return;
    const { data: userData } = await supabaseAdmin.auth.getUser(token);
    const userId = userData?.user?.id;
    if (!userId) return;
    const db = supabaseAdmin as any;
    await db.from("user_google_api_usage").insert({
      user_id: userId,
      action_type: actionType,
      key_source: "server_key",
      query_text: queryText ? String(queryText).trim().slice(0, 160) : null,
    });
  } catch {
    // Non-blocking server usage analytics.
  }
}

async function gateway(path: string, mask: string, body: unknown) {
  await requireSubscriptionAccess();
  const res = await fetch(apiUrl(path), {
    method: "POST",
    headers: buildHeaders(mask),
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text();
    console.error(`Maps gateway ${path} failed [${res.status}]: ${text}`);
    throw new Error(`Places request failed (${res.status}).`);
  }
  return res.json();
}

/* eslint-disable @typescript-eslint/no-explicit-any */
function toLite(p: any): PlaceLite {
  return {
    id: p.id,
    name: p.displayName?.text ?? "Unnamed place",
    address: p.formattedAddress ?? "",
    lat: p.location?.latitude ?? 0,
    lng: p.location?.longitude ?? 0,
    rating: p.rating,
    ratingCount: p.userRatingCount,
    priceLevel: p.priceLevel,
    primaryType: p.primaryTypeDisplayName?.text,
    photoName: typeof p.photos?.[0]?.name === "string" ? p.photos[0].name : undefined,
  };
}

const PARKING_LABELS: Record<string, string> = {
  freeParkingLot: "Free parking lot",
  paidParkingLot: "Paid parking lot",
  freeStreetParking: "Free street parking",
  paidStreetParking: "Paid street parking",
  valetParking: "Valet parking",
  freeGarageParking: "Free parking garage",
  paidGarageParking: "Paid parking garage",
};

function getParkingDetails(parkingOptions: Record<string, boolean> | undefined) {
  if (!parkingOptions) {
    return { parkingStatus: "unknown" as const, parkingTypes: [] as string[] };
  }
  const parkingTypes = Object.entries(parkingOptions)
    .filter(([, available]) => available)
    .map(([key]) => PARKING_LABELS[key] ?? key);
  return {
    parkingStatus: parkingTypes.length ? ("available" as const) : ("not_available" as const),
    parkingTypes,
  };
}

const LITE_MASK =
  "places.id,places.displayName,places.formattedAddress,places.location,places.rating,places.userRatingCount,places.priceLevel,places.primaryTypeDisplayName,places.photos";

const BLR = { latitude: 12.9716, longitude: 77.5946 };

export const searchPlaces = createServerFn({ method: "POST" })
  .inputValidator((data: { query: string }) => ({ query: String(data.query ?? "").slice(0, 120) }))
  .handler(async ({ data }): Promise<PlaceLite[]> => {
    await requireSubscriptionAccess();
    if (!data.query.trim()) return [];
    void logServerGoogleApiUsage("search", data.query);
    const json = await gateway("/places/v1/places:searchText", LITE_MASK, {
      textQuery: data.query,
      maxResultCount: 8,
      regionCode: "IN",
      locationBias: { circle: { center: BLR, radius: 50000 } },
    });
    return (json.places ?? []).map(toLite);
  });

const AUTOCOMPLETE_MASK =
  "suggestions.placePrediction.placeId,suggestions.placePrediction.text.text,suggestions.placePrediction.structuredFormat.mainText.text,suggestions.placePrediction.structuredFormat.secondaryText.text";

export const autocompletePlaces = createServerFn({ method: "POST" })
  .inputValidator((data: { query: string; lat?: number; lng?: number }) => ({
    query: String(data.query ?? "").slice(0, 120),
    lat: typeof data.lat === "number" && Number.isFinite(data.lat) ? data.lat : undefined,
    lng: typeof data.lng === "number" && Number.isFinite(data.lng) ? data.lng : undefined,
  }))
  .handler(async ({ data }): Promise<PlaceSuggestion[]> => {
    await requireSubscriptionAccess();
    const q = data.query.trim();
    if (q.length < 3) return [];
    void logServerGoogleApiUsage("autocomplete", q);
    const center =
      data.lat !== undefined && data.lng !== undefined
        ? { latitude: data.lat, longitude: data.lng }
        : BLR;
    try {
      const json = await gateway("/places/v1/places:autocomplete", AUTOCOMPLETE_MASK, {
        input: q,
        includedRegionCodes: ["IN"],
        locationBias: { circle: { center, radius: 50000 } },
      });
      const suggestions: PlaceSuggestion[] = [];
      for (const item of json.suggestions ?? []) {
        const pred = item?.placePrediction;
        const placeId = pred?.placeId;
        const mainText = pred?.structuredFormat?.mainText?.text ?? pred?.text?.text ?? "";
        const secondaryText = pred?.structuredFormat?.secondaryText?.text ?? "";
        const fullText = pred?.text?.text ?? (secondaryText ? `${mainText}, ${secondaryText}` : mainText);
        if (placeId && mainText) {
          suggestions.push({ placeId, mainText, secondaryText, fullText });
        }
        if (suggestions.length >= 6) break;
      }
      return suggestions;
    } catch {
      const json = await gateway("/places/v1/places:searchText", LITE_MASK, {
        textQuery: q,
        maxResultCount: 6,
        regionCode: "IN",
        locationBias: { circle: { center, radius: 50000 } },
      });
      return (json.places ?? []).map(toLite).map((p: PlaceLite) => ({
        placeId: p.id,
        mainText: p.name,
        secondaryText: p.address,
        fullText: p.address ? `${p.name}, ${p.address}` : p.name,
      }));
    }
  });

function mapServerPlaceDetails(placeId: string, p: any): PlaceDetails {
  const merged = { id: placeId, ...p };
  return {
    ...toLite(merged),
    photos: readPlacePhotos(merged.photos),
    summary: merged.editorialSummary?.text,
    phone: merged.nationalPhoneNumber,
    website: merged.websiteUri,
    mapsUri: merged.googleMapsUri,
    wheelchair: merged.accessibilityOptions?.wheelchairAccessibleEntrance,
    ...getParkingDetails(merged.parkingOptions),
    hours: merged.regularOpeningHours?.weekdayDescriptions ?? [],
    reviews: (merged.reviews ?? []).slice(0, 6).map((r: any) => ({
      author: r.authorAttribution?.displayName ?? "Google user",
      rating: r.rating ?? 0,
      text: r.text?.text ?? r.originalText?.text ?? "",
      relative: r.relativePublishTimeDescription ?? "",
    })),
  };
}

export const getPlaceDetails = createServerFn({ method: "POST" })
  .inputValidator((data: { placeId: string; fields?: string[] }) => ({
    placeId: String(data.placeId ?? "").slice(0, 200),
    fields: Array.isArray(data.fields) ? data.fields.map((f) => String(f).slice(0, 80)) : undefined,
  }))
  .handler(async ({ data }): Promise<PlaceDetails> => {
    await requireSubscriptionAccess();
    const requestedFields = data.fields?.length ? data.fields : [...PLACE_DETAILS_FIELDS];
    const cacheKey = buildPlaceDetailsCacheKey(data.placeId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const cache = await trackAndGetPlaceCacheWithDb(supabaseAdmin, {
      cacheKey,
      entityType: "place_details",
      requestedFields,
      placeId: data.placeId,
    });

    if (cache.missingFields.length === 0) {
      return mapServerPlaceDetails(data.placeId, cache.cachedPayload);
    }

    void logServerGoogleApiUsage("place_details", data.placeId);
    const mask = cache.missingFields.join(",");
    const res = await fetch(apiUrl(`/places/v1/places/${encodeURIComponent(data.placeId)}`), {
      headers: buildHeaders(mask),
    });
    if (!res.ok) {
      const text = await res.text();
      console.error(`Maps gateway details failed [${res.status}]: ${text}`);
      throw new Error(`Place details failed (${res.status}).`);
    }
    const freshRaw: any = await res.json();
    const deltaPayload = pickDeltaFields(freshRaw ?? {}, cache.missingFields);

    if (cache.requestCount >= 2) {
      await mergePlaceApiCacheWithDb(supabaseAdmin, {
        cacheKey,
        newFields: cache.missingFields,
        newPayload: deltaPayload,
        ttlDays: DEFAULT_PLACE_DETAILS_TTL_DAYS,
      });
    }

    return mapServerPlaceDetails(data.placeId, { ...cache.cachedPayload, ...freshRaw });
  });

export const getPlacePhoto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { name: string }) => ({ resource: photoResource(String(data.name ?? "")) }))
  .handler(async ({ data }): Promise<string> => {
    await requireSubscriptionAccess();
    const headers = buildHeaders("");
    const res = await fetch(apiUrl(`/places/v1/${data.resource}/media?maxWidthPx=1200&skipHttpRedirect=true`), {
      headers: Object.fromEntries(Object.entries(headers).filter(([k]) => k !== "X-Goog-FieldMask" && k !== "Content-Type")),
    });
    if (!res.ok) {
      const body = await res.text();
      console.error(`Place photo failed [${res.status}]: ${body}`);
      if (res.status === 403) throw new Error("Google denied photo access. Check that the server key allows Places API and has server-compatible restrictions.");
      throw new Error(`Photo unavailable (${res.status}).`);
    }
    const photo = await res.json() as { photoUri?: string };
    if (!photo.photoUri?.startsWith("https://")) throw new Error("Photo unavailable.");
    return photo.photoUri;
  });

const CATEGORIES = [
  { key: "parking", label: "Parking", query: "parking lot", radius: 5000 },
  { key: "streetfood", label: "Street food", query: "street food", radius: 1200 },
  { key: "shopping", label: "Shopping", query: "shopping market mall", radius: 2000 },
  { key: "sights", label: "Must see", query: "tourist attraction landmark viewpoint", radius: 5000 },
  {
    key: "stays",
    label: "Hotels & stays",
    query: "hotel resort homestay lodge guest house stay",
    radius: 5000,
  },
  { key: "cafes", label: "Cafes & eats", query: "cafe restaurant", radius: 1200 },
  { key: "evcar", label: "Car charging", query: "electric car charging station", radius: 5000 },
  {
    key: "evbike",
    label: "Bike charging",
    query: "electric two wheeler scooter bike charging station",
    radius: 5000,
  },
];

export const getNearby = createServerFn({ method: "POST" })
  .inputValidator((data: { lat: number; lng: number; rangeKm?: number; categories?: string[] }) => ({
    lat: Number(data.lat),
    lng: Number(data.lng),
    rangeKm: Number(data.rangeKm) > 0 ? Number(data.rangeKm) : 5,
    categories: Array.isArray(data.categories)
      ? data.categories.map((k) => String(k).slice(0, 40))
      : undefined,
  }))
  .handler(async ({ data }): Promise<NearbyGroup[]> => {
    await requireSubscriptionAccess();
    const targetCategories = data.categories?.length
      ? CATEGORIES.filter((c) => data.categories!.includes(c.key))
      : CATEGORIES;
    if (!targetCategories.length) return [];

    const { cacheKey, latBucket, lngBucket, rangeKm } = buildNearbyCacheKey(
      data.lat,
      data.lng,
      data.rangeKm,
    );
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const cache = await trackAndGetPlaceCacheWithDb(supabaseAdmin, {
      cacheKey,
      entityType: "nearby_sections",
      requestedFields: targetCategories.map((c) => c.key),
      latBucket,
      lngBucket,
      rangeKm,
    });

    const missingSet = new Set(cache.missingFields);
    if (missingSet.size > 0) {
      void logServerGoogleApiUsage("nearby", `${data.lat.toFixed(3)},${data.lng.toFixed(3)} (${rangeKm}km)`);
    }

    const center = { latitude: data.lat, longitude: data.lng };
    const scale = rangeKm / 5;
    const newlyFetchedFields: string[] = [];
    const newlyFetchedPayload: Record<string, NearbyGroup> = {};

    const groups = await Promise.all(
      targetCategories.map(async (c): Promise<NearbyGroup> => {
        const cachedGroup = cache.cachedPayload[c.key] as NearbyGroup | undefined;
        if (!missingSet.has(c.key) && cachedGroup && Array.isArray(cachedGroup.places)) {
          return { key: c.key, label: cachedGroup.label ?? c.label, places: cachedGroup.places };
        }

        const radius = Math.min(50000, Math.round(c.radius * scale));
        try {
          const json = await gateway("/places/v1/places:searchText", LITE_MASK, {
            textQuery: c.query,
            maxResultCount: 8,
            regionCode: "IN",
            locationBias: { circle: { center, radius } },
          });
          const group: NearbyGroup = { key: c.key, label: c.label, places: (json.places ?? []).map(toLite) };
          newlyFetchedFields.push(c.key);
          newlyFetchedPayload[c.key] = group;
          return group;
        } catch (e) {
          console.error(`nearby ${c.key} failed`, e);
          return {
            key: c.key,
            label: c.label,
            places: [] as PlaceLite[],
            error: "Could not refresh these places. Please try again.",
          };
        }
      }),
    );

    if (cache.requestCount >= 2 && newlyFetchedFields.length > 0) {
      await mergePlaceApiCacheWithDb(supabaseAdmin, {
        cacheKey,
        newFields: newlyFetchedFields,
        newPayload: newlyFetchedPayload,
        ttlDays: DEFAULT_NEARBY_SECTIONS_TTL_DAYS,
      });
    }

    return groups;
  });

/** Browser Maps key for drawing the map: the admin-configured key, or "" to use the built-in one. */
export const getDefaultMapsKey = createServerFn({ method: "GET" }).handler(async () => ownKey());
