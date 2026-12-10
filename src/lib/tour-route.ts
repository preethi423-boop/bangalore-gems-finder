import type { PlaceLite } from "./places.functions";

export type Coordinates = { lat: number; lng: number };

export type TourStopKind = "place" | "ev" | "hotel";

export type TourStop = {
  kind: TourStopKind;
  place: PlaceLite;
  distanceAlongKm: number;
  checkpointKm?: number;
  rank?: number;
};

export type TourCategory =
  | "temples"
  | "famous"
  | "hill_stations"
  | "waterfalls"
  | "meditation"
  | "all";

export type CustomTourCategory =
  | "famous"
  | "hill_stations"
  | "waterfalls"
  | "temples"
  | "meditation";

export type CustomTourScope = "both" | "at_destination" | "along_route";

export type CustomTourRouteMode = "origin_to_destination" | "at_destination";

export type TourCategoryOption = {
  key: TourCategory;
  label: string;
  query: string;
};

export type CustomTourCategoryOption = {
  key: CustomTourCategory;
  label: string;
  shortLabel: string;
  query: string;
  destinationQuery: string;
};

export const TOUR_CATEGORY_OPTIONS: TourCategoryOption[] = [
  { key: "temples", label: "Temples", query: "famous temple shrine" },
  {
    key: "famous",
    label: "Famous tour places",
    query: "famous tourist attraction landmark viewpoint",
  },
  { key: "hill_stations", label: "Hill stations", query: "hill station viewpoint peak" },
  { key: "waterfalls", label: "Waterfalls", query: "waterfall falls scenic spot" },
  {
    key: "meditation",
    label: "Meditation places",
    query: "meditation center ashram yoga retreat spiritual sanctuary",
  },
  {
    key: "all",
    label: "All",
    query: "famous tourist attraction temple hill station waterfall meditation ashram",
  },
];

export const CUSTOM_TOUR_CATEGORIES: CustomTourCategoryOption[] = [
  {
    key: "famous",
    label: "Famous & Must-Visit",
    shortLabel: "Famous",
    query: "famous tourist attraction must visit landmark",
    destinationQuery: "famous must visit tourist attractions landmarks sightseeing",
  },
  {
    key: "hill_stations",
    label: "Hill Stations",
    shortLabel: "Hill stations",
    query: "hill station viewpoint peak scenic mountain",
    destinationQuery: "hill station viewpoint scenic peak sunset point",
  },
  {
    key: "waterfalls",
    label: "Waterfalls",
    shortLabel: "Waterfalls",
    query: "waterfall falls cascade scenic spot",
    destinationQuery: "famous waterfall falls scenic cascade",
  },
  {
    key: "temples",
    label: "Temples",
    shortLabel: "Temples",
    query: "famous temple shrine heritage temple",
    destinationQuery: "famous temple heritage shrine pilgrimage",
  },
  {
    key: "meditation",
    label: "Meditation Places",
    shortLabel: "Meditation",
    query: "meditation center ashram spiritual retreat yoga center",
    destinationQuery: "meditation center ashram spiritual retreat peaceful sanctuary",
  },
];

export type CustomTourCandidate = {
  place: PlaceLite;
  categories: CustomTourCategory[];
  placement: "along_route" | "at_destination";
  distanceAlongKm?: number;
  distanceFromDestKm: number;
  score: number;
};

export type CustomTourSessionDraft = {
  destination: PlaceLite;
  origin?: Coordinates | null;
  includeEV?: boolean;
  includeAtDestination?: boolean;
  routeMode?: CustomTourRouteMode;
};

export type SavedCustomTourPlan = {
  id: string;
  savedAt: string;
  destination: PlaceLite;
  origin: Coordinates;
  routeMode: CustomTourRouteMode;
  startAtDestination?: boolean;
  selectedPlaces: PlaceLite[];
  includeEV: boolean;
  optimizeOrder: boolean;
  plan: {
    distanceMeters: number;
    durationSeconds: number;
    distanceText: string;
    durationText: string;
    polyline: string;
    fareEstimates: Array<{ type: string; estimateText: string }>;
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
};

export const CUSTOM_TOUR_DRAFT_STORAGE_KEY = "namma_spot_custom_tour_draft_v1";
export const CUSTOM_TOUR_PLAN_STORAGE_KEY = "namma_spot_custom_tour_plan_v1";
export const CUSTOM_TOUR_HANDOFF_KEY = "namma_spot_custom_tour_handoff_v1";

export function saveCustomTourDraft(draft: CustomTourSessionDraft): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(CUSTOM_TOUR_DRAFT_STORAGE_KEY, JSON.stringify(draft));
    window.localStorage.setItem(CUSTOM_TOUR_DRAFT_STORAGE_KEY, JSON.stringify(draft));
  } catch {
    // Ignore storage quota errors in restricted WebViews.
  }
}

export function loadCustomTourDraft(): CustomTourSessionDraft | null {
  if (typeof window === "undefined") return null;
  try {
    const raw =
      window.sessionStorage.getItem(CUSTOM_TOUR_DRAFT_STORAGE_KEY) ||
      window.localStorage.getItem(CUSTOM_TOUR_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CustomTourSessionDraft;
    if (!parsed?.destination?.id || !Number.isFinite(parsed.destination.lat)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveCustomTourPlan(saved: SavedCustomTourPlan, markForMapHandoff = false): void {
  if (typeof window === "undefined") return;
  try {
    const serialized = JSON.stringify(saved);
    window.localStorage.setItem(CUSTOM_TOUR_PLAN_STORAGE_KEY, serialized);
    if (markForMapHandoff) {
      window.sessionStorage.setItem(CUSTOM_TOUR_HANDOFF_KEY, serialized);
    }
  } catch {
    // Ignore storage quota errors.
  }
}

export function loadCustomTourPlan(): SavedCustomTourPlan | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(CUSTOM_TOUR_PLAN_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as SavedCustomTourPlan;
  } catch {
    return null;
  }
}


export type SavedTourPlanRecord = {
  id: string;
  name: string;
  kind: "custom" | "auto";
  savedAt: string;
  destination: PlaceLite;
  origin?: Coordinates | null;
  routeMode: CustomTourRouteMode;
  startAtDestination?: boolean;
  includeEV: boolean;
  optimizeOrder?: boolean;
  selectedPlaces: PlaceLite[];
  plan: SavedCustomTourPlan["plan"];
};

export const SAVED_TOUR_PLANS_STORAGE_KEY = "namma_spot_saved_tour_plans_v1";
const MAX_SAVED_TOUR_PLANS = 30;

export function listSavedTourPlans(): SavedTourPlanRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(SAVED_TOUR_PLANS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as SavedTourPlanRecord[])
      .filter((item) => Boolean(item?.id && item?.destination?.id && item?.plan))
      .sort((a, b) => (b.savedAt || "").localeCompare(a.savedAt || ""));
  } catch {
    return [];
  }
}

export function upsertSavedTourPlan(record: SavedTourPlanRecord): SavedTourPlanRecord[] {
  const existing = listSavedTourPlans().filter((item) => item.id !== record.id);
  const next = [record, ...existing].slice(0, MAX_SAVED_TOUR_PLANS);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(SAVED_TOUR_PLANS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors in restricted WebViews.
    }
  }
  return next;
}

export function deleteSavedTourPlan(id: string): SavedTourPlanRecord[] {
  const next = listSavedTourPlans().filter((item) => item.id !== id);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(SAVED_TOUR_PLANS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors.
    }
  }
  return next;
}

export function getSavedTourPlanById(id: string): SavedTourPlanRecord | null {
  return listSavedTourPlans().find((item) => item.id === id) ?? null;
}

export function consumeCustomTourHandoff(): SavedCustomTourPlan | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(CUSTOM_TOUR_HANDOFF_KEY);
    if (!raw) return null;
    window.sessionStorage.removeItem(CUSTOM_TOUR_HANDOFF_KEY);
    return JSON.parse(raw) as SavedCustomTourPlan;
  } catch {
    return null;
  }
}

/**
 * Resolves Google Places search queries for the selected tour categories.
 */
export function getTourSearchQueries(categories?: TourCategory[]): string[] {
  if (!categories || categories.length === 0 || categories.includes("all")) {
    const allOpt = TOUR_CATEGORY_OPTIONS.find((o) => o.key === "all");
    return [
      allOpt?.query ??
        "famous tourist attraction temple hill station waterfall meditation ashram",
    ];
  }
  const unique = Array.from(new Set(categories));
  const queries = unique
    .map((key) => TOUR_CATEGORY_OPTIONS.find((o) => o.key === key)?.query)
    .filter((q): q is string => Boolean(q));
  return queries.length
    ? queries
    : ["famous tourist attraction temple hill station waterfall meditation ashram"];
}

/**
 * Decodes a Google Encoded Polyline string into lat/lng coordinates.
 * Pure TypeScript implementation so routing logic works without window.google.
 */
export function decodePolyline(encoded: string): Coordinates[] {
  const points: Coordinates[] = [];
  if (!encoded) return points;

  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let byte = 0;
    do {
      if (index >= encoded.length) return points;
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lat += result & 1 ? ~(result >> 1) : result >> 1;

    shift = 0;
    result = 0;
    do {
      if (index >= encoded.length) return points;
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lng += result & 1 ? ~(result >> 1) : result >> 1;

    points.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }

  return points;
}

/** Great-circle distance between two coordinates in meters. */
export function haversineMeters(a: Coordinates, b: Coordinates): number {
  const toRad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * toRad;
  const dLng = (b.lng - a.lng) * toRad;
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(a.lat * toRad) * Math.cos(b.lat * toRad) * sinLng * sinLng;
  return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
}

/** Cumulative distance in meters at each vertex along a polyline path. */
export function buildCumulativeDistances(path: Coordinates[]): number[] {
  if (path.length === 0) return [];
  const cum = [0];
  for (let i = 1; i < path.length; i++) {
    cum.push(cum[i - 1] + haversineMeters(path[i - 1], path[i]));
  }
  return cum;
}

/** Interpolates the coordinate at `targetMeters` along a polyline path. */
export function pointAtDistance(
  path: Coordinates[],
  cumMeters: number[],
  targetMeters: number,
): Coordinates {
  if (path.length === 0) return { lat: 0, lng: 0 };
  if (path.length === 1 || targetMeters <= 0) return path[0];
  const total = cumMeters[cumMeters.length - 1] ?? 0;
  if (targetMeters >= total) return path[path.length - 1];

  for (let i = 1; i < cumMeters.length; i++) {
    if (cumMeters[i] >= targetMeters) {
      const segStart = cumMeters[i - 1];
      const segLen = cumMeters[i] - segStart;
      const ratio = segLen > 0 ? (targetMeters - segStart) / segLen : 0;
      return {
        lat: path[i - 1].lat + (path[i].lat - path[i - 1].lat) * ratio,
        lng: path[i - 1].lng + (path[i].lng - path[i - 1].lng) * ratio,
      };
    }
  }
  return path[path.length - 1];
}

/**
 * Finds the nearest vertex on the path to `point`, returning both its
 * cumulative distance along the route and its perpendicular offset in meters.
 */
export function projectOntoPath(
  point: Coordinates,
  path: Coordinates[],
  cumMeters: number[],
): { distanceAlongMeters: number; offsetMeters: number } {
  if (path.length === 0) {
    return { distanceAlongMeters: 0, offsetMeters: Number.POSITIVE_INFINITY };
  }
  let bestIndex = 0;
  let bestOffset = Number.POSITIVE_INFINITY;
  for (let i = 0; i < path.length; i++) {
    const d = haversineMeters(point, path[i]);
    if (d < bestOffset) {
      bestOffset = d;
      bestIndex = i;
    }
  }
  return {
    distanceAlongMeters: cumMeters[bestIndex] ?? 0,
    offsetMeters: bestOffset,
  };
}

/**
 * Computes EV charging checkpoint distances in km for every `intervalKm` (default 150 km)
 * strictly before reaching the destination.
 */
export function getEVCheckpointDistancesKm(
  totalDistanceMeters: number,
  intervalKm = 150,
): number[] {
  if (intervalKm <= 0 || !Number.isFinite(totalDistanceMeters)) return [];
  const totalKm = totalDistanceMeters / 1000;
  const checkpoints: number[] = [];
  for (let km = intervalKm; km < totalKm; km += intervalKm) {
    checkpoints.push(km);
  }
  return checkpoints;
}

/**
 * Returns evenly distributed sample points along the interior of the route
 * (between 15% and 85%) to search for top places along the path.
 */
export function getTourSamplePoints(
  path: Coordinates[],
  cumMeters: number[],
  count = 5,
): Coordinates[] {
  if (path.length === 0 || count <= 0) return [];
  const total = cumMeters[cumMeters.length - 1] ?? 0;
  if (total <= 0) return [path[0]];

  const sampleCount =
    total < 15000 ? Math.min(2, count) : total < 40000 ? Math.min(3, count) : count;
  if (sampleCount === 1) {
    return [pointAtDistance(path, cumMeters, total * 0.5)];
  }

  const startFrac = 0.15;
  const endFrac = 0.85;
  const step = (endFrac - startFrac) / (sampleCount - 1);
  const points: Coordinates[] = [];
  for (let i = 0; i < sampleCount; i++) {
    points.push(pointAtDistance(path, cumMeters, total * (startFrac + step * i)));
  }
  return points;
}

/**
 * Ranks candidate places along the route by rating, review volume, and
 * proximity to the route corridor, returning the top `limit` (default 5) stops.
 */
export function rankAndSelectTopPlaces(
  candidates: PlaceLite[],
  destinationId: string,
  path: Coordinates[],
  cumMeters: number[],
  limit = 5,
): TourStop[] {
  const totalMeters = cumMeters[cumMeters.length - 1] ?? 0;
  const corridorMeters = Math.min(25000, Math.max(5000, totalMeters * 0.15));

  const seen = new Set<string>();
  const scored: Array<{
    place: PlaceLite;
    distanceAlongMeters: number;
    offsetMeters: number;
    score: number;
  }> = [];

  for (const place of candidates) {
    if (
      !place.id ||
      place.id === destinationId ||
      seen.has(place.id) ||
      !Number.isFinite(place.lat) ||
      !Number.isFinite(place.lng)
    ) {
      continue;
    }
    seen.add(place.id);
    const { distanceAlongMeters, offsetMeters } = projectOntoPath(place, path, cumMeters);
    const rating = place.rating ?? 3.5;
    const popularity = Math.log10((place.ratingCount ?? 1) + 10);
    const detourPenalty = (offsetMeters / 10000) * 0.35;
    scored.push({
      place,
      distanceAlongMeters,
      offsetMeters,
      score: rating * popularity - detourPenalty,
    });
  }

  const inCorridor = scored.filter((item) => item.offsetMeters <= corridorMeters);
  const corridorPool = inCorridor.length >= limit ? inCorridor : scored;
  const ratedPool = corridorPool.filter((item) => (item.place.rating ?? 0) > 0);
  const pool = ratedPool.length >= limit ? ratedPool : corridorPool;

  const top = [...pool]
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .sort((a, b) => a.distanceAlongMeters - b.distanceAlongMeters);

  return top.map((item, idx) => ({
    kind: "place" as const,
    place: item.place,
    distanceAlongKm: Math.round((item.distanceAlongMeters / 1000) * 10) / 10,
    rank: idx + 1,
  }));
}

/**
 * Selects the best EV charging station closest to a 150 km checkpoint,
 * avoiding duplicates already selected for earlier checkpoints.
 */
export function selectEVStationForCheckpoint(
  checkpoint: Coordinates,
  checkpointKm: number,
  stations: PlaceLite[],
  excludedIds: Set<string>,
): TourStop | undefined {
  const valid = stations
    .filter(
      (s) =>
        Boolean(s.id) &&
        !excludedIds.has(s.id) &&
        Number.isFinite(s.lat) &&
        Number.isFinite(s.lng),
    )
    .map((station) => ({
      station,
      distMeters: haversineMeters(checkpoint, station),
    }))
    .sort((a, b) => {
      const distDiff = a.distMeters - b.distMeters;
      if (Math.abs(distDiff) > 1500) return distDiff;
      return (b.station.rating ?? 0) - (a.station.rating ?? 0);
    });

  const best = valid[0];
  if (!best) return undefined;

  return {
    kind: "ev",
    place: best.station,
    distanceAlongKm: checkpointKm,
    checkpointKm,
  };
}

/**
 * Merges Top 5 tour places and 150 km EV charging stations in route order
 * from origin to destination, respecting Google Routes' 25-waypoint limit.
 */
export function mergeTourStops(
  topPlaces: TourStop[],
  evStations: TourStop[],
  maxWaypoints = 25,
): TourStop[] {
  const seenIds = new Set<string>();
  const evList: TourStop[] = [];
  for (const ev of evStations) {
    if (!seenIds.has(ev.place.id)) {
      seenIds.add(ev.place.id);
      evList.push(ev);
    }
  }

  const placeList: TourStop[] = [];
  for (const place of topPlaces) {
    if (!seenIds.has(place.place.id)) {
      seenIds.add(place.place.id);
      placeList.push(place);
    }
  }

  const allowedPlaces = Math.max(0, maxWaypoints - evList.length);
  const combined = [...evList.slice(0, maxWaypoints), ...placeList.slice(0, allowedPlaces)];
  return combined.sort((a, b) => a.distanceAlongKm - b.distanceAlongKm);
}

/**
 * Deduplicates and ranks discovered custom tour places across categories
 * (famous, hill stations, waterfalls, temples, meditation) for both
 * along-the-route and at-destination placement.
 */
export function rankCustomTourCandidates(
  entries: Array<{
    place: PlaceLite;
    category: CustomTourCategory;
    placement: "along_route" | "at_destination";
  }>,
  destination: Pick<PlaceLite, "id" | "lat" | "lng">,
  path?: Coordinates[],
  cumMeters?: number[],
): CustomTourCandidate[] {
  const byId = new Map<string, CustomTourCandidate>();
  const hasPath = Boolean(path && path.length >= 2 && cumMeters && cumMeters.length >= 2);

  for (const entry of entries) {
    const { place, category, placement } = entry;
    if (
      !place.id ||
      place.id === destination.id ||
      !Number.isFinite(place.lat) ||
      !Number.isFinite(place.lng)
    ) {
      continue;
    }

    const existing = byId.get(place.id);
    if (existing) {
      if (!existing.categories.includes(category)) {
        existing.categories.push(category);
      }
      // Prefer "at_destination" tag if the spot is within 25 km of the destination
      if (placement === "at_destination" && existing.distanceFromDestKm <= 25) {
        existing.placement = "at_destination";
      }
      continue;
    }

    const distFromDestMeters = haversineMeters(
      { lat: destination.lat, lng: destination.lng },
      { lat: place.lat, lng: place.lng },
    );
    const distanceFromDestKm = Math.round((distFromDestMeters / 1000) * 10) / 10;

    let distanceAlongKm: number | undefined;
    if (hasPath && path && cumMeters) {
      const projected = projectOntoPath(place, path, cumMeters);
      distanceAlongKm = Math.round((projected.distanceAlongMeters / 1000) * 10) / 10;
    }

    const rating = place.rating ?? 3.6;
    const popularity = Math.log10((place.ratingCount ?? 1) + 10);
    const score = rating * popularity;

    byId.set(place.id, {
      place,
      categories: [category],
      placement:
        placement === "at_destination" || distanceFromDestKm <= 20
          ? "at_destination"
          : "along_route",
      distanceAlongKm,
      distanceFromDestKm,
      score,
    });
  }

  const all = Array.from(byId.values());
  const nearby = all.filter((item) => {
    if (item.distanceFromDestKm <= 120) return true;
    if (hasPath && path && cumMeters) {
      const projected = projectOntoPath(item.place, path, cumMeters);
      return projected.offsetMeters <= 60000;
    }
    return false;
  });
  const pool = nearby.length >= 3 ? nearby : all;
  return pool.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return (b.place.rating ?? 0) - (a.place.rating ?? 0);
  });
}

function pathTotalMeters(
  start: Coordinates,
  ordered: PlaceLite[],
  end?: Coordinates,
): number {
  if (ordered.length === 0) return end ? haversineMeters(start, end) : 0;
  let total = haversineMeters(start, ordered[0]);
  for (let i = 1; i < ordered.length; i++) {
    total += haversineMeters(ordered[i - 1], ordered[i]);
  }
  if (end) {
    total += haversineMeters(ordered[ordered.length - 1], end);
  }
  return total;
}

/**
 * Optimizes visit order for custom tour stops using nearest-neighbor
 * initialization followed by 2-opt local search refinement.
 * - When `end` is provided (origin -> stops -> destination), optimizes the open path
 *   from `start` through every stop to `end`.
 * - When `end` is omitted (best route at destination), optimizes the open sightseeing
 *   path starting from `start` through every selected destination stop.
 */
export function optimizeStopOrder(
  start: Coordinates,
  stops: PlaceLite[],
  end?: Coordinates,
): PlaceLite[] {
  const unique: PlaceLite[] = [];
  const seen = new Set<string>();
  for (const s of stops) {
    if (!s.id || seen.has(s.id) || !Number.isFinite(s.lat) || !Number.isFinite(s.lng)) {
      continue;
    }
    seen.add(s.id);
    unique.push(s);
  }

  if (unique.length <= 1) return unique;

  // 1. Nearest-neighbor greedy tour from `start`
  const remaining = [...unique];
  const ordered: PlaceLite[] = [];
  let current: Coordinates = start;

  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestCost = Number.POSITIVE_INFINITY;
    for (let i = 0; i < remaining.length; i++) {
      const d = haversineMeters(current, remaining[i]);
      if (d < bestCost) {
        bestCost = d;
        bestIdx = i;
      }
    }
    const [picked] = remaining.splice(bestIdx, 1);
    ordered.push(picked);
    current = picked;
  }

  // 2. 2-opt refinement to remove crossings and backtracking
  let improved = true;
  let iterations = 0;
  const maxIterations = 60;
  while (improved && iterations < maxIterations) {
    improved = false;
    iterations++;
    let bestDist = pathTotalMeters(start, ordered, end);
    for (let i = 0; i < ordered.length - 1; i++) {
      for (let j = i + 1; j < ordered.length; j++) {
        const candidate = [
          ...ordered.slice(0, i),
          ...ordered.slice(i, j + 1).reverse(),
          ...ordered.slice(j + 1),
        ];
        const candDist = pathTotalMeters(start, candidate, end);
        if (candDist + 1 < bestDist) {
          ordered.splice(0, ordered.length, ...candidate);
          bestDist = candDist;
          improved = true;
        }
      }
    }
  }

  return ordered;
}

export type DestinationSpot = {
  place: PlaceLite;
  distanceFromDestKm: number;
  rank: number;
};

/**
 * Ranks top-rated sightseeing, famous, and must-visit places around the destination
 * by rating and review volume, deduplicating and excluding the destination itself.
 */
export function rankDestinationPlaces(
  candidates: PlaceLite[],
  destination: Pick<PlaceLite, "id" | "lat" | "lng">,
  limit = 10,
): DestinationSpot[] {
  const seen = new Set<string>([destination.id]);
  const scored: Array<{
    place: PlaceLite;
    distanceFromDestKm: number;
    score: number;
  }> = [];

  for (const place of candidates) {
    if (
      !place.id ||
      seen.has(place.id) ||
      !Number.isFinite(place.lat) ||
      !Number.isFinite(place.lng)
    ) {
      continue;
    }
    seen.add(place.id);
    const distMeters = haversineMeters(
      { lat: destination.lat, lng: destination.lng },
      { lat: place.lat, lng: place.lng },
    );
    const rating = place.rating ?? 0;
    const popularity = Math.log10((place.ratingCount ?? 1) + 10);
    scored.push({
      place,
      distanceFromDestKm: Math.round((distMeters / 1000) * 10) / 10,
      score: rating * popularity,
    });
  }

  const rated = scored.filter((item) => (item.place.rating ?? 0) > 0);
  const pool = rated.length >= Math.min(limit, 3) ? rated : scored;

  return [...pool]
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return (b.place.rating ?? 0) - (a.place.rating ?? 0);
    })
    .slice(0, limit)
    .map((item, idx) => ({
      place: item.place,
      distanceFromDestKm: item.distanceFromDestKm,
      rank: idx + 1,
    }));
}

export const LONG_JOURNEY_THRESHOLD_SECONDS = 10 * 3600;

export type HotelRestCheckpoint = {
  restStopIndex: number;
  fraction: number;
  distanceKm: number;
  approxHours: number;
};

export type HotelRestOption = {
  place: PlaceLite;
  distanceAlongKm: number;
  restStopIndex: number;
  approxHoursFromStart: number;
};

/**
 * Computes recommended hotel rest-stop checkpoints along the route when
 * total travel time exceeds 10 hours.
 */
export function getHotelRestCheckpoints(
  totalDurationSeconds: number,
  totalDistanceMeters: number,
): HotelRestCheckpoint[] {
  if (
    !Number.isFinite(totalDurationSeconds) ||
    totalDurationSeconds <= LONG_JOURNEY_THRESHOLD_SECONDS
  ) {
    return [];
  }
  const totalHours = totalDurationSeconds / 3600;
  const totalKm = Math.max(0, totalDistanceMeters) / 1000;
  const count = Math.max(1, Math.min(3, Math.floor(totalHours / 8)));
  const checkpoints: HotelRestCheckpoint[] = [];
  for (let i = 1; i <= count; i++) {
    const fraction = i / (count + 1);
    checkpoints.push({
      restStopIndex: i,
      fraction,
      distanceKm: Math.round(totalKm * fraction),
      approxHours: Math.round(totalHours * fraction * 10) / 10,
    });
  }
  return checkpoints;
}

/**
 * Ranks top-rated hotels near a long-journey rest checkpoint along the route.
 */
export function rankHotelsForRestStop(
  candidates: PlaceLite[],
  checkpoint: Coordinates,
  distanceAlongKm: number,
  restStopIndex: number,
  approxHoursFromStart: number,
  excludedIds: Set<string>,
  limit = 4,
): HotelRestOption[] {
  const seen = new Set<string>(excludedIds);
  const scored: Array<{ place: PlaceLite; score: number }> = [];

  for (const hotel of candidates) {
    if (
      !hotel.id ||
      seen.has(hotel.id) ||
      !Number.isFinite(hotel.lat) ||
      !Number.isFinite(hotel.lng)
    ) {
      continue;
    }
    seen.add(hotel.id);
    const distMeters = haversineMeters(checkpoint, hotel);
    const rating = hotel.rating ?? 3.5;
    const popularity = Math.log10((hotel.ratingCount ?? 1) + 10);
    const detourPenalty = (distMeters / 10000) * 0.3;
    scored.push({
      place: hotel,
      score: rating * popularity - detourPenalty,
    });
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((item) => ({
      place: item.place,
      distanceAlongKm,
      restStopIndex,
      approxHoursFromStart,
    }));
}
