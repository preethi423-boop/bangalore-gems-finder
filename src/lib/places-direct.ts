/* eslint-disable @typescript-eslint/no-explicit-any */
import type { PlaceLite, PlaceDetails, NearbyGroup, PlaceSuggestion } from "./places.functions";
import { explorationSignal } from "./access-session";
import { trackGoogleApiUsage } from "./google-api-usage";
import { photoResource, readPlacePhotos } from "./place-photos";
import {
  buildNearbyCacheKey,
  buildPlaceDetailsCacheKey,
  DEFAULT_NEARBY_SECTIONS_TTL_DAYS,
  DEFAULT_PLACE_DETAILS_TTL_DAYS,
  mergePlaceApiCacheClient,
  pickDeltaFields,
  PLACE_DETAILS_FIELDS,
  trackAndGetPlaceCacheClient,
} from "./place-api-cache";
import {
  getEVRouteCheckpoints,
  haversineMeters,
  LONG_EV_ROUTE_INTERVAL_KM,
  LONG_EV_ROUTE_PRECHECK_KM,
  LONG_EV_ROUTE_THRESHOLD_KM,
  selectEVStation,
  selectEVStationForRouteCheckpoint,
  type EVRouteStop,
} from "./ev-route";
import {
  buildCumulativeDistances,
  decodePolyline,
  LONG_JOURNEY_THRESHOLD_SECONDS,
  getEVCheckpointDistancesKm,
  getHotelRestCheckpoints,
  getTourSamplePoints,
  getTourSearchQueries,
  mergeTourStops,
  pointAtDistance,
  rankAndSelectTopPlaces,
  rankDestinationPlaces,
  CUSTOM_TOUR_CATEGORIES,
  optimizeStopOrder,
  projectOntoPath,
  rankCustomTourCandidates,
  rankHotelsForRestStop,
  selectEVStationForCheckpoint,
  type Coordinates,
  type CustomTourCandidate,
  type CustomTourCategory,
  type CustomTourRouteMode,
  type CustomTourScope,
  type DestinationSpot,
  type HotelRestOption,
  type TourCategory,
  type TourStop,
} from "./tour-route";

const PLACES = "https://places.googleapis.com/v1";
const ROUTES = "https://routes.googleapis.com/directions/v2:computeRoutes";

export const LITE_MASK =
  "places.id,places.displayName,places.formattedAddress,places.location,places.rating,places.userRatingCount,places.priceLevel,places.primaryTypeDisplayName,places.photos";

const BLR = { latitude: 12.9716, longitude: 77.5946 };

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

export const CATEGORIES = [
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

async function call(url: string, key: string, mask: string, body?: unknown) {
  const res = await fetch(url, {
    signal: explorationSignal(),
    method: body ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": key,
      "X-Goog-FieldMask": mask,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Google API ${res.status}: ${text.slice(0, 300)}`);
  }
  return res.json();
}

export async function searchPlacesWithKey(key: string, query: string): Promise<PlaceLite[]> {
  if (!query.trim()) return [];
  trackGoogleApiUsage({ actionType: "search", apiKey: key, queryText: query });
  const json = await call(`${PLACES}/places:searchText`, key, LITE_MASK, {
    textQuery: query,
    maxResultCount: 8,
    regionCode: "IN",
    locationBias: { circle: { center: BLR, radius: 50000 } },
  });
  return (json.places ?? []).map(toLite);
}

const AUTOCOMPLETE_MASK =
  "suggestions.placePrediction.placeId,suggestions.placePrediction.text.text,suggestions.placePrediction.structuredFormat.mainText.text,suggestions.placePrediction.structuredFormat.secondaryText.text";

function combineSignals(primary: AbortSignal, secondary?: AbortSignal): AbortSignal {
  if (!secondary) return primary;
  if (primary.aborted) return primary;
  if (secondary.aborted) return secondary;
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  primary.addEventListener("abort", onAbort, { once: true });
  secondary.addEventListener("abort", onAbort, { once: true });
  return controller.signal;
}

export async function autocompletePlacesWithKey(
  key: string,
  query: string,
  center?: { lat: number; lng: number },
  signal?: AbortSignal,
): Promise<PlaceSuggestion[]> {
  const q = query.trim();
  if (q.length < 3) return [];
  trackGoogleApiUsage({ actionType: "autocomplete", apiKey: key, queryText: q });
  const biasCenter = center ? { latitude: center.lat, longitude: center.lng } : BLR;
  const mergedSignal = combineSignals(explorationSignal(), signal);
  const res = await fetch(`${PLACES}/places:autocomplete`, {
    signal: mergedSignal,
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": key,
      "X-Goog-FieldMask": AUTOCOMPLETE_MASK,
    },
    body: JSON.stringify({
      input: q,
      includedRegionCodes: ["IN"],
      locationBias: { circle: { center: biasCenter, radius: 50000 } },
    }),
  });
  if (res.ok) {
    const json: any = await res.json();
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
  }
  const fallbackRes = await fetch(`${PLACES}/places:searchText`, {
    signal: mergedSignal,
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": key,
      "X-Goog-FieldMask": LITE_MASK,
    },
    body: JSON.stringify({
      textQuery: q,
      maxResultCount: 6,
      regionCode: "IN",
      locationBias: { circle: { center: biasCenter, radius: 50000 } },
    }),
  });
  if (!fallbackRes.ok) {
    const text = await fallbackRes.text();
    throw new Error(`Google API ${fallbackRes.status}: ${text.slice(0, 300)}`);
  }
  const fallbackJson: any = await fallbackRes.json();
  return (fallbackJson.places ?? []).map(toLite).map((p: PlaceLite) => ({
    placeId: p.id,
    mainText: p.name,
    secondaryText: p.address,
    fullText: p.address ? `${p.name}, ${p.address}` : p.name,
  }));
}

function mapPlaceDetails(placeId: string, p: any): PlaceDetails {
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

export async function getPlaceDetailsWithKey(
  key: string,
  placeId: string,
  requestedFields: readonly string[] = PLACE_DETAILS_FIELDS,
): Promise<PlaceDetails> {
  const fields = requestedFields.length ? [...requestedFields] : [...PLACE_DETAILS_FIELDS];
  const cacheKey = buildPlaceDetailsCacheKey(placeId);
  const cache = await trackAndGetPlaceCacheClient({
    cacheKey,
    entityType: "place_details",
    requestedFields: fields,
    placeId,
  });

  if (cache.missingFields.length === 0) {
    return mapPlaceDetails(placeId, cache.cachedPayload);
  }

  trackGoogleApiUsage({ actionType: "place_details", apiKey: key, queryText: placeId });
  const mask = cache.missingFields.join(",");
  const freshRaw: any = await call(`${PLACES}/places/${encodeURIComponent(placeId)}`, key, mask);
  const deltaPayload = pickDeltaFields(freshRaw ?? {}, cache.missingFields);

  if (cache.requestCount >= 2) {
    await mergePlaceApiCacheClient({
      cacheKey,
      newFields: cache.missingFields,
      newPayload: deltaPayload,
      ttlDays: DEFAULT_PLACE_DETAILS_TTL_DAYS,
    });
  }

  return mapPlaceDetails(placeId, { ...cache.cachedPayload, ...freshRaw });
}

export async function getPlacePhotoWithKey(key: string, name: string): Promise<string> {
  const resource = photoResource(name);
  const res = await fetch(`${PLACES}/${resource}/media?maxWidthPx=1200&skipHttpRedirect=true`, {
    signal: explorationSignal(),
    headers: { "X-Goog-Api-Key": key },
  });
  if (!res.ok) throw new Error(`Photo unavailable (${res.status}).`);
  const photo = await res.json() as { photoUri?: string };
  if (!photo.photoUri?.startsWith("https://")) throw new Error("Photo unavailable.");
  return photo.photoUri;
}

export async function getNearbyWithKey(
  key: string,
  lat: number,
  lng: number,
  rangeKm = 5,
  categoryKeys?: readonly string[],
): Promise<NearbyGroup[]> {
  const targetCategories = categoryKeys?.length
    ? CATEGORIES.filter((c) => categoryKeys.includes(c.key))
    : CATEGORIES;
  if (!targetCategories.length) return [];

  const { cacheKey, latBucket, lngBucket, rangeKm: normalizedRange } = buildNearbyCacheKey(
    lat,
    lng,
    rangeKm,
  );
  const cache = await trackAndGetPlaceCacheClient({
    cacheKey,
    entityType: "nearby_sections",
    requestedFields: targetCategories.map((c) => c.key),
    latBucket,
    lngBucket,
    rangeKm: normalizedRange,
  });

  const missingSet = new Set(cache.missingFields);
  if (missingSet.size > 0) {
    trackGoogleApiUsage({
      actionType: "nearby",
      apiKey: key,
      queryText: `${lat.toFixed(3)},${lng.toFixed(3)} (${normalizedRange}km)`,
    });
  }

  const center = { latitude: lat, longitude: lng };
  const scale = normalizedRange / 5;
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
        const json = await call(`${PLACES}/places:searchText`, key, LITE_MASK, {
          textQuery: c.query,
          maxResultCount: 8,
          regionCode: "IN",
          locationBias: { circle: { center, radius } },
        });
        const group: NearbyGroup = { key: c.key, label: c.label, places: (json.places ?? []).map(toLite) };
        newlyFetchedFields.push(c.key);
        newlyFetchedPayload[c.key] = group;
        return group;
      } catch {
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
    await mergePlaceApiCacheClient({
      cacheKey,
      newFields: newlyFetchedFields,
      newPayload: newlyFetchedPayload,
      ttlDays: DEFAULT_NEARBY_SECTIONS_TTL_DAYS,
    });
  }

  return groups;
}

export type RouteResult = {
  evStation?: PlaceLite;
  evStations?: PlaceLite[];
  evStops?: EVRouteStop[];
  evIntervalKm?: number;
  distanceMeters?: number;
  durationSeconds?: number;
  distanceText: string;
  durationText: string;
  fareEstimates: Array<{
    type: "Auto" | "Mini" | "Sedan" | "SUV";
    estimateText: string;
  }>;
  polyline: string;
};

export type TourPlanResult = RouteResult & {
  tourStops: TourStop[];
  topPlaces: PlaceLite[];
  evStations: PlaceLite[];
  evIntervalKm: number;
  includeEV: boolean;
  includeAtDestination: boolean;
  destinationSpots: DestinationSpot[];
  isLongJourney: boolean;
  hotelOptions: HotelRestOption[];
  categories: TourCategory[];
  isCustom?: boolean;
  routeMode?: CustomTourRouteMode;
};

export async function computeEVRouteWithKey(
  key: string,
  origin: { lat: number; lng: number },
  destination: PlaceLite,
  stations: PlaceLite[],
  rangeKm: number,
): Promise<RouteResult> {
  trackGoogleApiUsage({ actionType: "route", apiKey: key, queryText: `EV route -> ${destination.name}` });
  explorationSignal();

  const straightLineMeters = haversineMeters(origin, destination);
  if (straightLineMeters > LONG_EV_ROUTE_PRECHECK_KM * 1000) {
    const baseRoute = await computeRouteWithKey(key, origin, destination, "DRIVE");
    const totalDistanceMeters = Math.max(baseRoute.distanceMeters ?? 0, straightLineMeters);

    if (totalDistanceMeters > LONG_EV_ROUTE_THRESHOLD_KM * 1000) {
      const checkpoints = getEVRouteCheckpoints(
        origin,
        destination,
        baseRoute.polyline,
        totalDistanceMeters,
        LONG_EV_ROUTE_THRESHOLD_KM,
        LONG_EV_ROUTE_INTERVAL_KM,
      );

      const evBatches = await Promise.all(
        checkpoints.map(async ({ km, coord }) => {
          let found = await searchPlacesNearPointWithKey(
            key,
            "EV car charging station",
            coord,
            20000,
            8,
          ).catch(() => [] as PlaceLite[]);
          if (!found.length) {
            found = await searchPlacesNearPointWithKey(
              key,
              "electric car charging station",
              coord,
              35000,
              8,
            ).catch(() => [] as PlaceLite[]);
          }
          return { km, coord, stations: found.length ? found : stations };
        }),
      );

      const usedIds = new Set<string>([destination.id]);
      const evStops: EVRouteStop[] = [];
      for (const { km, coord, stations: candidates } of evBatches) {
        const selected = selectEVStationForRouteCheckpoint(coord, candidates, usedIds);
        if (selected) {
          usedIds.add(selected.id);
          evStops.push({ place: selected, checkpointKm: km });
        }
      }

      if (evStops.length === 0) throw new Error("no-ev-station");

      const route = await computeRouteWithKey(
        key,
        origin,
        destination,
        "DRIVE",
        evStops.map((s) => ({ lat: s.place.lat, lng: s.place.lng })),
      );
      return {
        ...route,
        evStation: evStops[0].place,
        evStations: evStops.map((s) => s.place),
        evStops,
        evIntervalKm: LONG_EV_ROUTE_INTERVAL_KM,
      };
    }
  }

  const station = selectEVStation(origin, destination, stations, rangeKm);
  if (!station) throw new Error("no-ev-station");
  const route = await computeRouteWithKey(key, origin, destination, "DRIVE", [station]);
  return {
    ...route,
    evStation: station,
    evStations: [station],
    evStops: [{ place: station }],
  };
}

async function searchPlacesNearPointWithKey(
  key: string,
  query: string,
  center: { lat: number; lng: number },
  radiusMeters: number,
  maxResultCount = 10,
): Promise<PlaceLite[]> {
  const json = await call(`${PLACES}/places:searchText`, key, LITE_MASK, {
    textQuery: query,
    maxResultCount,
    regionCode: "IN",
    locationBias: {
      circle: {
        center: { latitude: center.lat, longitude: center.lng },
        radius: Math.min(50000, Math.max(1000, Math.round(radiusMeters))),
      },
    },
  });
  return (json.places ?? []).map(toLite);
}

/**
 * Plans a full tour route from `origin` to `destination` that includes:
 * - Top 5 rated places matching the selected tour categories along the route path
 * - Optional EV charging stations for every `evIntervalKm` (default 150 km) when `includeEV` is enabled
 */
export async function computeTourRouteWithKey(
  key: string,
  origin: { lat: number; lng: number },
  destination: PlaceLite,
  options?: {
    topPlaceCount?: number;
    evIntervalKm?: number;
    categories?: TourCategory[];
    includeEV?: boolean;
    includeAtDestination?: boolean;
  },
): Promise<TourPlanResult> {
  explorationSignal();
  const topPlaceCount = options?.topPlaceCount ?? 5;
  const evIntervalKm = options?.evIntervalKm ?? 150;
  const includeEV = options?.includeEV ?? false;
  const includeAtDestination = options?.includeAtDestination ?? false;
  const resolvedCategories: TourCategory[] =
    options?.categories && options.categories.length > 0
      ? options.categories
      : ["all"];
  const searchQueries = getTourSearchQueries(resolvedCategories);

  // 1. Compute direct base route to get the encoded path and total road distance.
  const baseRoute = await computeRouteWithKey(key, origin, destination, "DRIVE");
  const decoded = decodePolyline(baseRoute.polyline);
  const path = decoded.length >= 2 ? decoded : [origin, { lat: destination.lat, lng: destination.lng }];
  const cumMeters = buildCumulativeDistances(path);
  const pathTotalMeters = cumMeters[cumMeters.length - 1] ?? 0;
  const routeDistanceMeters = baseRoute.distanceMeters ?? pathTotalMeters;

  // 2. Determine corridor sample points for Top 5 places & optional 150 km EV checkpoints.
  const samplePoints = getTourSamplePoints(path, cumMeters, topPlaceCount);
  const placeRadius = Math.min(20000, Math.max(5000, Math.round(routeDistanceMeters * 0.12)));
  const checkpointDistancesKm = includeEV
    ? getEVCheckpointDistancesKm(routeDistanceMeters, evIntervalKm)
    : [];
  const scaleRatio = routeDistanceMeters > 0 ? pathTotalMeters / routeDistanceMeters : 1;

  // 3. Query Places API in parallel for category-matched attractions along the corridor and optional EV stations.
  const placeTasks = samplePoints.flatMap((pt) =>
    searchQueries.map((q) =>
      searchPlacesNearPointWithKey(
        key,
        q,
        pt,
        placeRadius,
        8,
      ).catch(() => [] as PlaceLite[]),
    ),
  );

  const destinationQueries = includeAtDestination
    ? [
        "top rated sightseeing places",
        "famous tourist attractions",
        "must visit places landmarks viewpoints",
      ]
    : [];

  const [placeBatches, evBatches, destinationBatches] = await Promise.all([
    Promise.all(placeTasks),
    Promise.all(
      checkpointDistancesKm.map(async (km) => {
        const targetMeters = km * 1000 * scaleRatio;
        const coord = pointAtDistance(path, cumMeters, targetMeters);
        let stations = await searchPlacesNearPointWithKey(
          key,
          "electric car charging station",
          coord,
          15000,
          8,
        ).catch(() => [] as PlaceLite[]);
        if (!stations.length) {
          stations = await searchPlacesNearPointWithKey(
            key,
            "electric car charging station",
            coord,
            35000,
            8,
          ).catch(() => [] as PlaceLite[]);
        }
        return { km, coord, stations };
      }),
    ),
    Promise.all(
      destinationQueries.map((q) =>
        searchPlacesNearPointWithKey(
          key,
          q,
          { lat: destination.lat, lng: destination.lng },
          15000,
          10,
        ).catch(() => [] as PlaceLite[]),
      ),
    ),
  ]);

  // 4. Select Top 5 rated places along the path and one EV charging station per 150 km interval if enabled.
  const allCandidatePlaces = placeBatches.flat();
  const topPlaceStops = rankAndSelectTopPlaces(
    allCandidatePlaces,
    destination.id,
    path,
    cumMeters,
    topPlaceCount,
  );

  const usedEVIds = new Set<string>([destination.id]);
  const evStops: TourStop[] = [];
  if (includeEV) {
    for (const { km, coord, stations } of evBatches) {
      const selected = selectEVStationForCheckpoint(coord, km, stations, usedEVIds);
      if (selected) {
        usedEVIds.add(selected.place.id);
        evStops.push(selected);
      }
    }
  }

  const orderedStops = mergeTourStops(topPlaceStops, evStops, 25);

  // 5. Recompute final route through all ordered tour stops.
  const finalRoute =
    orderedStops.length > 0
      ? await computeRouteWithKey(
          key,
          origin,
          destination,
          "DRIVE",
          orderedStops.map((s) => ({ lat: s.place.lat, lng: s.place.lng })),
        )
      : baseRoute;

  const destinationSpots = includeAtDestination
    ? rankDestinationPlaces(destinationBatches.flat(), destination, 10)
    : [];

  // 6. If total travel time exceeds 10 hours, suggest top-rated hotels along the way to take rest.
  const effectiveDurationSeconds = Math.max(
    baseRoute.durationSeconds ?? 0,
    finalRoute.durationSeconds ?? 0,
  );
  const isLongJourney = effectiveDurationSeconds > LONG_JOURNEY_THRESHOLD_SECONDS;
  const hotelCheckpoints = isLongJourney
    ? getHotelRestCheckpoints(effectiveDurationSeconds, routeDistanceMeters)
    : [];

  const hotelBatches = hotelCheckpoints.length
    ? await Promise.all(
        hotelCheckpoints.map(async (cp) => {
          const targetMeters = cp.distanceKm * 1000 * scaleRatio;
          const coord = pointAtDistance(path, cumMeters, targetMeters);
          let hotels = await searchPlacesNearPointWithKey(
            key,
            "best rated hotel lodge stay",
            coord,
            15000,
            8,
          ).catch(() => [] as PlaceLite[]);
          if (!hotels.length) {
            hotels = await searchPlacesNearPointWithKey(
              key,
              "hotel stay resort",
              coord,
              30000,
              8,
            ).catch(() => [] as PlaceLite[]);
          }
          return { cp, coord, hotels };
        }),
      )
    : [];

  const usedHotelIds = new Set<string>([
    destination.id,
    ...orderedStops.map((s) => s.place.id),
  ]);
  const hotelOptions: HotelRestOption[] = [];
  for (const { cp, coord, hotels } of hotelBatches) {
    const ranked = rankHotelsForRestStop(
      hotels,
      coord,
      cp.distanceKm,
      cp.restStopIndex,
      cp.approxHours,
      usedHotelIds,
      4,
    );
    for (const opt of ranked) {
      usedHotelIds.add(opt.place.id);
      hotelOptions.push(opt);
    }
  }

  return {
    ...finalRoute,
    tourStops: orderedStops,
    topPlaces: orderedStops.filter((s) => s.kind === "place").map((s) => s.place),
    evStations: orderedStops.filter((s) => s.kind === "ev").map((s) => s.place),
    evIntervalKm,
    includeEV,
    includeAtDestination,
    destinationSpots,
    isLongJourney,
    hotelOptions,
    categories: resolvedCategories,
  };
}


export type CustomTourDiscoveryResult = {
  candidates: CustomTourCandidate[];
  baseRoute: RouteResult | null;
  routeDistanceMeters: number;
};

/**
 * Discovers famous & must-visit places across all 5 custom categories
 * (famous, hill stations, waterfalls, temples, meditation) both around
 * the destination and optionally along the corridor from origin to destination.
 */
export async function discoverCustomTourPlacesWithKey(
  key: string,
  origin: { lat: number; lng: number },
  destination: PlaceLite,
  options?: {
    scope?: CustomTourScope;
  },
): Promise<CustomTourDiscoveryResult> {
  explorationSignal();
  const scope: CustomTourScope = options?.scope ?? "both";
  let baseRoute: RouteResult | null = null;
  let path: Coordinates[] = [origin, { lat: destination.lat, lng: destination.lng }];
  let cumMeters = buildCumulativeDistances(path);
  let routeDistanceMeters = cumMeters[cumMeters.length - 1] ?? 0;

  if (scope !== "at_destination" && haversineMeters(origin, destination) > 5000) {
    try {
      baseRoute = await computeRouteWithKey(key, origin, destination, "DRIVE");
      const decoded = decodePolyline(baseRoute.polyline);
      if (decoded.length >= 2) {
        path = decoded;
        cumMeters = buildCumulativeDistances(path);
      }
      routeDistanceMeters = baseRoute.distanceMeters ?? (cumMeters[cumMeters.length - 1] ?? 0);
    } catch {
      baseRoute = null;
    }
  }

  const destCenter = { lat: destination.lat, lng: destination.lng };
  const destTasks =
    scope === "along_route"
      ? []
      : CUSTOM_TOUR_CATEGORIES.map((cat) =>
          searchPlacesNearPointWithKey(key, cat.destinationQuery, destCenter, 25000, 10)
            .then((places) =>
              places.map((place) => ({
                place,
                category: cat.key,
                placement: "at_destination" as const,
              })),
            )
            .catch(() => [] as Array<{ place: PlaceLite; category: CustomTourCategory; placement: "at_destination" }>),
        );

  const samplePoints =
    scope === "at_destination" || routeDistanceMeters < 15000
      ? []
      : getTourSamplePoints(path, cumMeters, 3);
  const corridorRadius = Math.min(25000, Math.max(8000, Math.round(routeDistanceMeters * 0.14)));

  const corridorTasks = samplePoints.flatMap((pt) =>
    CUSTOM_TOUR_CATEGORIES.map((cat) =>
      searchPlacesNearPointWithKey(key, cat.query, pt, corridorRadius, 6)
        .then((places) =>
          places.map((place) => ({
            place,
            category: cat.key,
            placement: "along_route" as const,
          })),
        )
        .catch(() => [] as Array<{ place: PlaceLite; category: CustomTourCategory; placement: "along_route" }>),
    ),
  );

  const batches = await Promise.all([...destTasks, ...corridorTasks]);
  const candidates = rankCustomTourCandidates(
    batches.flat(),
    destination,
    path,
    cumMeters,
  );

  return {
    candidates,
    baseRoute,
    routeDistanceMeters,
  };
}

/**
 * Builds a complete custom tour plan from user-selected places.
 * Supports both:
 * - "origin_to_destination": best route from origin through all chosen stops to destination
 *   (with optional EV stations every 150 km and rest hotels for >10 hr drives)
 * - "at_destination": best optimized sightseeing route visiting all chosen places at the destination
 */
export async function computeCustomTourRouteWithKey(
  key: string,
  origin: { lat: number; lng: number },
  destination: PlaceLite,
  selectedPlaces: PlaceLite[],
  options?: {
    routeMode?: CustomTourRouteMode;
    includeEV?: boolean;
    evIntervalKm?: number;
    optimizeOrder?: boolean;
    startAtDestination?: boolean;
  },
): Promise<TourPlanResult> {
  explorationSignal();
  const routeMode: CustomTourRouteMode = options?.routeMode ?? "origin_to_destination";
  const includeEV = routeMode === "origin_to_destination" ? Boolean(options?.includeEV) : false;
  const evIntervalKm = options?.evIntervalKm ?? 150;
  const optimizeOrder = options?.optimizeOrder ?? true;
  const startAtDestination = options?.startAtDestination ?? true;

  if (routeMode === "at_destination") {
    const startPoint: Coordinates = startAtDestination
      ? { lat: destination.lat, lng: destination.lng }
      : origin;
    const orderedPlaces = optimizeOrder
      ? optimizeStopOrder(startPoint, selectedPlaces)
      : selectedPlaces;

    if (orderedPlaces.length === 0) {
      throw new Error("Select at least one place to build your destination route.");
    }

    const finalStop = orderedPlaces[orderedPlaces.length - 1];
    const intermediates = orderedPlaces
      .slice(0, -1)
      .map((p) => ({ lat: p.lat, lng: p.lng }));

    const finalRoute = await computeRouteWithKey(
      key,
      startPoint,
      { lat: finalStop.lat, lng: finalStop.lng },
      "DRIVE",
      intermediates,
    );

    let cumulativeMeters = 0;
    let prevCoord = startPoint;
    const tourStops: TourStop[] = orderedPlaces.map((place, idx) => {
      cumulativeMeters += haversineMeters(prevCoord, place);
      prevCoord = place;
      return {
        kind: "place",
        place,
        distanceAlongKm: Math.round((cumulativeMeters / 1000) * 10) / 10,
        rank: idx + 1,
      };
    });

    return {
      ...finalRoute,
      tourStops,
      topPlaces: orderedPlaces,
      evStations: [],
      evIntervalKm,
      includeEV: false,
      includeAtDestination: true,
      destinationSpots: orderedPlaces.map((place, idx) => ({
        place,
        distanceFromDestKm:
          Math.round((haversineMeters(destination, place) / 1000) * 10) / 10,
        rank: idx + 1,
      })),
      isLongJourney: (finalRoute.durationSeconds ?? 0) > LONG_JOURNEY_THRESHOLD_SECONDS,
      hotelOptions: [],
      categories: ["all"],
      isCustom: true,
      routeMode: "at_destination",
    };
  }

  // Full origin -> custom stops -> destination route
  const orderedPlaces = optimizeOrder
    ? optimizeStopOrder(origin, selectedPlaces, { lat: destination.lat, lng: destination.lng })
    : selectedPlaces;

  const initialRoute = await computeRouteWithKey(
    key,
    origin,
    { lat: destination.lat, lng: destination.lng },
    "DRIVE",
    orderedPlaces.map((p) => ({ lat: p.lat, lng: p.lng })),
  );

  const decoded = decodePolyline(initialRoute.polyline);
  const path =
    decoded.length >= 2
      ? decoded
      : [origin, ...orderedPlaces.map((p) => ({ lat: p.lat, lng: p.lng })), { lat: destination.lat, lng: destination.lng }];
  const cumMeters = buildCumulativeDistances(path);
  const pathTotalMeters = cumMeters[cumMeters.length - 1] ?? 0;
  const routeDistanceMeters = initialRoute.distanceMeters ?? pathTotalMeters;
  const scaleRatio = routeDistanceMeters > 0 ? pathTotalMeters / routeDistanceMeters : 1;

  const customStops: TourStop[] = orderedPlaces.map((place, idx) => {
    const projected = projectOntoPath(place, path, cumMeters);
    return {
      kind: "place",
      place,
      distanceAlongKm: Math.round((projected.distanceAlongMeters / 1000) * 10) / 10,
      rank: idx + 1,
    };
  });

  const evStops: TourStop[] = [];
  if (includeEV) {
    const checkpointDistancesKm = getEVCheckpointDistancesKm(routeDistanceMeters, evIntervalKm);
    const evBatches = await Promise.all(
      checkpointDistancesKm.map(async (km) => {
        const targetMeters = km * 1000 * scaleRatio;
        const coord = pointAtDistance(path, cumMeters, targetMeters);
        let stations = await searchPlacesNearPointWithKey(
          key,
          "electric car charging station",
          coord,
          15000,
          8,
        ).catch(() => [] as PlaceLite[]);
        if (!stations.length) {
          stations = await searchPlacesNearPointWithKey(
            key,
            "electric car charging station",
            coord,
            35000,
            8,
          ).catch(() => [] as PlaceLite[]);
        }
        return { km, coord, stations };
      }),
    );

    const usedEVIds = new Set<string>([
      destination.id,
      ...orderedPlaces.map((p) => p.id),
    ]);
    for (const { km, coord, stations } of evBatches) {
      const selected = selectEVStationForCheckpoint(coord, km, stations, usedEVIds);
      if (selected) {
        usedEVIds.add(selected.place.id);
        evStops.push(selected);
      }
    }
  }

  const mergedStops =
    evStops.length > 0 ? mergeTourStops(customStops, evStops, 25) : customStops;

  const finalRoute =
    evStops.length > 0
      ? await computeRouteWithKey(
          key,
          origin,
          { lat: destination.lat, lng: destination.lng },
          "DRIVE",
          mergedStops.map((s) => ({ lat: s.place.lat, lng: s.place.lng })),
        )
      : initialRoute;

  const effectiveDurationSeconds = Math.max(
    initialRoute.durationSeconds ?? 0,
    finalRoute.durationSeconds ?? 0,
  );
  const isLongJourney = effectiveDurationSeconds > LONG_JOURNEY_THRESHOLD_SECONDS;
  const hotelCheckpoints = isLongJourney
    ? getHotelRestCheckpoints(effectiveDurationSeconds, routeDistanceMeters)
    : [];

  const hotelBatches = hotelCheckpoints.length
    ? await Promise.all(
        hotelCheckpoints.map(async (cp) => {
          const targetMeters = cp.distanceKm * 1000 * scaleRatio;
          const coord = pointAtDistance(path, cumMeters, targetMeters);
          const hotels = await searchPlacesNearPointWithKey(
            key,
            "best rated hotel lodge stay",
            coord,
            18000,
            8,
          ).catch(() => [] as PlaceLite[]);
          return { cp, coord, hotels };
        }),
      )
    : [];

  const usedHotelIds = new Set<string>([
    destination.id,
    ...mergedStops.map((s) => s.place.id),
  ]);
  const hotelOptions: HotelRestOption[] = [];
  for (const { cp, coord, hotels } of hotelBatches) {
    const ranked = rankHotelsForRestStop(
      hotels,
      coord,
      cp.distanceKm,
      cp.restStopIndex,
      cp.approxHours,
      usedHotelIds,
      4,
    );
    for (const opt of ranked) {
      usedHotelIds.add(opt.place.id);
      hotelOptions.push(opt);
    }
  }

  return {
    ...finalRoute,
    tourStops: mergedStops,
    topPlaces: mergedStops.filter((s) => s.kind === "place").map((s) => s.place),
    evStations: mergedStops.filter((s) => s.kind === "ev").map((s) => s.place),
    evIntervalKm,
    includeEV,
    includeAtDestination: false,
    destinationSpots: [],
    isLongJourney,
    hotelOptions,
    categories: ["all"],
    isCustom: true,
    routeMode: "origin_to_destination",
  };
}

function estimateFareRange(
  distanceMeters: number,
  baseFare: number,
  includedKm: number,
  perKm: number,
) {
  const distanceKm = distanceMeters / 1000;
  const estimated = baseFare + Math.max(0, distanceKm - includedKm) * perKm;
  const low = Math.max(baseFare, Math.round((estimated * 0.9) / 10) * 10);
  const high = Math.max(low + 20, Math.round((estimated * 1.2) / 10) * 10);
  return `₹${low.toLocaleString("en-IN")}–₹${high.toLocaleString("en-IN")}`;
}

function estimateCabFares(distanceMeters: number): RouteResult["fareEstimates"] {
  return [
    { type: "Auto", estimateText: estimateFareRange(distanceMeters, 35, 2, 15) },
    { type: "Mini", estimateText: estimateFareRange(distanceMeters, 75, 2, 18) },
    { type: "Sedan", estimateText: estimateFareRange(distanceMeters, 100, 2, 22) },
    { type: "SUV", estimateText: estimateFareRange(distanceMeters, 150, 2, 28) },
  ];
}

export async function computeRouteWithKey(
  key: string,
  origin: { lat: number; lng: number },
  destination: { lat: number; lng: number },
  mode: "DRIVE" | "WALK" | "TWO_WHEELER" = "DRIVE",
  intermediates: Array<{ lat: number; lng: number }> = [],
): Promise<RouteResult> {
  trackGoogleApiUsage({ actionType: "route", apiKey: key, queryText: intermediates.length ? `${mode} (${intermediates.length} stops)` : mode });
  const json: any = await call(
    ROUTES,
    key,
    "routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline",
    {
      origin: { location: { latLng: { latitude: origin.lat, longitude: origin.lng } } },
      destination: {
        location: { latLng: { latitude: destination.lat, longitude: destination.lng } },
      },
      intermediates: intermediates.map((s) => ({
        location: { latLng: { latitude: s.lat, longitude: s.lng } },
      })),
      travelMode: mode,
      routingPreference: mode === "WALK" ? undefined : "TRAFFIC_AWARE",
      languageCode: "en-IN",
      units: "METRIC",
    },
  );
  const route = json.routes?.[0];
  if (!route) throw new Error("No route found.");
  const meters = route.distanceMeters ?? 0;
  const seconds = Number(String(route.duration ?? "0s").replace("s", ""));
  return {
    distanceMeters: meters,
    durationSeconds: seconds,
    distanceText: meters >= 1000 ? `${(meters / 1000).toFixed(1)} km` : `${meters} m`,
    durationText:
      seconds >= 3600
        ? `${Math.floor(seconds / 3600)} hr ${Math.round((seconds % 3600) / 60)} min`
        : `${Math.max(1, Math.round(seconds / 60))} min`,
    fareEstimates: estimateCabFares(meters),
    polyline: route.polyline?.encodedPolyline ?? "",
  };
}