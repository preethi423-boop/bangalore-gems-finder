/* eslint-disable @typescript-eslint/no-explicit-any */
import type { PlaceLite, PlaceDetails, NearbyGroup, PlaceSuggestion } from "./places.functions";
import { explorationSignal } from "./access-session";
import { photoResource, readPlacePhotos } from "./place-photos";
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

const PLACES = "https://places.googleapis.com/v1";
const ROUTES = "https://routes.googleapis.com/directions/v2:computeRoutes";

export const LITE_MASK =
  "places.id,places.displayName,places.formattedAddress,places.location,places.rating,places.userRatingCount,places.priceLevel,places.primaryTypeDisplayName";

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

export async function getPlaceDetailsWithKey(key: string, placeId: string): Promise<PlaceDetails> {
  const mask =
    "id,displayName,formattedAddress,location,rating,userRatingCount,priceLevel,primaryTypeDisplayName,editorialSummary,nationalPhoneNumber,websiteUri,googleMapsUri,reviews,photos,accessibilityOptions,parkingOptions,regularOpeningHours";
  const p: any = await call(`${PLACES}/places/${encodeURIComponent(placeId)}`, key, mask);
  return {
    ...toLite(p),
    photos: readPlacePhotos(p.photos),
    summary: p.editorialSummary?.text,
    phone: p.nationalPhoneNumber,
    website: p.websiteUri,
    mapsUri: p.googleMapsUri,
    wheelchair: p.accessibilityOptions?.wheelchairAccessibleEntrance,
    ...getParkingDetails(p.parkingOptions),
    hours: p.regularOpeningHours?.weekdayDescriptions ?? [],
    reviews: (p.reviews ?? []).slice(0, 6).map((r: any) => ({
      author: r.authorAttribution?.displayName ?? "Google user",
      rating: r.rating ?? 0,
      text: r.text?.text ?? r.originalText?.text ?? "",
      relative: r.relativePublishTimeDescription ?? "",
    })),
  };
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
): Promise<NearbyGroup[]> {
  const center = { latitude: lat, longitude: lng };
  const scale = (rangeKm > 0 ? rangeKm : 5) / 5;
  return Promise.all(
    CATEGORIES.map(async (c) => {
      const radius = Math.min(50000, Math.round(c.radius * scale));
      try {
        const json = await call(`${PLACES}/places:searchText`, key, LITE_MASK, {
          textQuery: c.query,
          maxResultCount: 8,
          regionCode: "IN",
          locationBias: { circle: { center, radius } },
        });
        return { key: c.key, label: c.label, places: (json.places ?? []).map(toLite) };
      } catch {
        return { key: c.key, label: c.label, places: [] as PlaceLite[], error: "Could not refresh these places. Please try again." };
      }
    }),
  );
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

export async function computeEVRouteWithKey(
  key: string,
  origin: { lat: number; lng: number },
  destination: PlaceLite,
  stations: PlaceLite[],
  rangeKm: number,
): Promise<RouteResult> {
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