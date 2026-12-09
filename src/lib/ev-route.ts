import type { PlaceLite } from "./places.functions";

export type Coordinates = { lat: number; lng: number };

export type EVRouteStop = {
  place: PlaceLite;
  checkpointKm?: number;
};

export const LONG_EV_ROUTE_THRESHOLD_KM = 120;
export const LONG_EV_ROUTE_INTERVAL_KM = 100;
export const LONG_EV_ROUTE_PRECHECK_KM = 80;
export const MAX_EV_ROUTE_WAYPOINTS = 25;

export function haversineMeters(a: Coordinates, b: Coordinates): number {
  const radians = Math.PI / 180;
  const dLat = (b.lat - a.lat) * radians;
  const dLng = (b.lng - a.lng) * radians;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * radians) * Math.cos(b.lat * radians) * Math.sin(dLng / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
}

// Routes calculates actual driving time; this ranks candidates by approximate detour.
export function selectEVStation(
  origin: Coordinates,
  destination: PlaceLite,
  stations: PlaceLite[],
  rangeKm: number,
) {
  return stations
    .filter(
      (p) =>
        p.id !== destination.id &&
        Number.isFinite(p.lat) &&
        Number.isFinite(p.lng) &&
        haversineMeters(p, destination) <= rangeKm * 1000,
    )
    .sort(
      (a, b) =>
        haversineMeters(origin, a) +
        haversineMeters(a, destination) -
        (haversineMeters(origin, b) + haversineMeters(b, destination)),
    )[0];
}

/**
 * Decodes a Google Encoded Polyline string into lat/lng coordinates.
 */
export function decodeEVRoutePolyline(encoded: string): Coordinates[] {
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

/**
 * Returns EV checkpoint distances in km (every `intervalKm`, default 100 km)
 * when the total route distance strictly exceeds `thresholdKm` (default 120 km).
 */
export function getEVRouteCheckpointDistancesKm(
  totalDistanceMeters: number,
  thresholdKm = LONG_EV_ROUTE_THRESHOLD_KM,
  intervalKm = LONG_EV_ROUTE_INTERVAL_KM,
  maxWaypoints = MAX_EV_ROUTE_WAYPOINTS,
): number[] {
  if (
    !Number.isFinite(totalDistanceMeters) ||
    thresholdKm <= 0 ||
    intervalKm <= 0 ||
    maxWaypoints <= 0
  ) {
    return [];
  }
  const totalKm = totalDistanceMeters / 1000;
  if (totalKm <= thresholdKm) return [];

  const checkpoints: number[] = [];
  for (let km = intervalKm; km < totalKm && checkpoints.length < maxWaypoints; km += intervalKm) {
    checkpoints.push(km);
  }
  return checkpoints;
}

/**
 * Interpolates checkpoint coordinates along a route polyline (or straight-line fallback).
 */
export function getEVRouteCheckpoints(
  origin: Coordinates,
  destination: Coordinates,
  polyline: string,
  totalDistanceMeters: number,
  thresholdKm = LONG_EV_ROUTE_THRESHOLD_KM,
  intervalKm = LONG_EV_ROUTE_INTERVAL_KM,
): Array<{ km: number; coord: Coordinates }> {
  const checkpointKms = getEVRouteCheckpointDistancesKm(
    totalDistanceMeters,
    thresholdKm,
    intervalKm,
  );
  if (checkpointKms.length === 0) return [];

  const decoded = decodeEVRoutePolyline(polyline);
  const path = decoded.length >= 2 ? decoded : [origin, destination];

  const cumMeters = [0];
  for (let i = 1; i < path.length; i++) {
    cumMeters.push(cumMeters[i - 1] + haversineMeters(path[i - 1], path[i]));
  }
  const pathTotal = cumMeters[cumMeters.length - 1] ?? 0;

  return checkpointKms.map((km) => {
    const ratio = totalDistanceMeters > 0 ? Math.min(1, (km * 1000) / totalDistanceMeters) : 0;
    const targetMeters = pathTotal * ratio;
    let coord = path[path.length - 1];
    if (path.length === 1 || targetMeters <= 0) {
      coord = path[0];
    } else if (targetMeters < pathTotal) {
      for (let i = 1; i < cumMeters.length; i++) {
        if (cumMeters[i] >= targetMeters) {
          const segStart = cumMeters[i - 1];
          const segLen = cumMeters[i] - segStart;
          const segRatio = segLen > 0 ? (targetMeters - segStart) / segLen : 0;
          coord = {
            lat: path[i - 1].lat + (path[i].lat - path[i - 1].lat) * segRatio,
            lng: path[i - 1].lng + (path[i].lng - path[i - 1].lng) * segRatio,
          };
          break;
        }
      }
    }
    return { km, coord };
  });
}

/**
 * Selects the best EV charging station closest to a 100 km route checkpoint,
 * avoiding duplicates already selected for earlier checkpoints.
 */
export function selectEVStationForRouteCheckpoint(
  checkpoint: Coordinates,
  stations: PlaceLite[],
  excludedIds: Set<string>,
  maxDistanceMeters = 45000,
): PlaceLite | undefined {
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
    .filter((entry) => entry.distMeters <= maxDistanceMeters)
    .sort((a, b) => {
      const distDiff = a.distMeters - b.distMeters;
      if (Math.abs(distDiff) > 1500) return distDiff;
      return (b.station.rating ?? 0) - (a.station.rating ?? 0);
    });

  return valid[0]?.station;
}
