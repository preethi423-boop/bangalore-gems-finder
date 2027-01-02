import type { RouteResult } from "@/lib/places-direct";

export type Coord = { lat: number; lng: number };

function encodeSignedNumber(num: number): string {
  let sgnNum = num << 1;
  if (num < 0) sgnNum = ~sgnNum;
  let encoded = "";
  while (sgnNum >= 0x20) {
    encoded += String.fromCharCode((0x20 | (sgnNum & 0x1f)) + 63);
    sgnNum >>= 5;
  }
  encoded += String.fromCharCode(sgnNum + 63);
  return encoded;
}

/** Encodes lat/lng points into Google/MapLibre standard precision-5 polyline. */
export function encodePolyline5(points: Coord[]): string {
  let lastLat = 0;
  let lastLng = 0;
  let result = "";
  for (const pt of points) {
    const lat = Math.round(pt.lat * 1e5);
    const lng = Math.round(pt.lng * 1e5);
    result += encodeSignedNumber(lat - lastLat) + encodeSignedNumber(lng - lastLng);
    lastLat = lat;
    lastLng = lng;
  }
  return result;
}

/** Decodes Valhalla's precision-6 polyline into coordinates. */
export function decodePolyline6(encoded: string): Coord[] {
  const points: Coord[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let byte: number;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lat += result & 1 ? ~(result >> 1) : result >> 1;

    shift = 0;
    result = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lng += result & 1 ? ~(result >> 1) : result >> 1;

    points.push({ lat: lat / 1e6, lng: lng / 1e6 });
  }
  return points;
}

function haversineMeters(a: Coord, b: Coord): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s1 = Math.sin(dLat / 2);
  const s2 = Math.sin(dLng / 2);
  const h = s1 * s1 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * s2 * s2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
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

function buildRouteResult(meters: number, seconds: number, polyline: string): RouteResult {
  return {
    distanceMeters: Math.round(meters),
    durationSeconds: Math.round(seconds),
    distanceText: meters >= 1000 ? `${(meters / 1000).toFixed(1)} km` : `${Math.round(meters)} m`,
    durationText:
      seconds >= 3600
        ? `${Math.floor(seconds / 3600)} hr ${Math.round((seconds % 3600) / 60)} min`
        : `${Math.max(1, Math.round(seconds / 60))} min`,
    fareEstimates: [
      { type: "Auto", estimateText: estimateFareRange(meters, 35, 2, 15) },
      { type: "Mini", estimateText: estimateFareRange(meters, 75, 2, 18) },
      { type: "Sedan", estimateText: estimateFareRange(meters, 100, 2, 22) },
      { type: "SUV", estimateText: estimateFareRange(meters, 150, 2, 28) },
    ],
    polyline,
  };
}

function fallbackRoadEstimate(
  points: Coord[],
  mode: "DRIVE" | "WALK" | "TWO_WHEELER",
): RouteResult {
  let rawMeters = 0;
  for (let i = 0; i < points.length - 1; i++) {
    rawMeters += haversineMeters(points[i], points[i + 1]);
  }
  const roadMeters = rawMeters * 1.28;
  const speedKmh = mode === "WALK" ? 4.8 : mode === "TWO_WHEELER" ? 36 : 42;
  const seconds = (roadMeters / 1000 / speedKmh) * 3600;
  return buildRouteResult(roadMeters, seconds, encodePolyline5(points));
}

function getRoutingBaseUrl(): string {
  const url =
    (typeof import.meta !== "undefined" && import.meta.env
      ? String(import.meta.env.VITE_SELF_HOSTED_ROUTING_URL ?? "")
      : "") ||
    (typeof process !== "undefined" && process.env
      ? String(process.env.VITE_SELF_HOSTED_ROUTING_URL ?? "")
      : "");
  return url.trim().replace(/\/+$/, "");
}

function getRoutingEngine(): "valhalla" | "osrm" {
  const raw =
    (typeof import.meta !== "undefined" && import.meta.env
      ? String(import.meta.env.VITE_ROUTING_ENGINE ?? "")
      : "") || "valhalla";
  return raw.trim().toLowerCase() === "osrm" ? "osrm" : "valhalla";
}

/**
 * Computes routes using your self-hosted Valhalla or OSRM server (₹0 per request).
 * Falls back cleanly to a road-factor estimate if no routing server URL is set yet.
 */
export async function computeSelfHostedOsmRoute(
  origin: Coord,
  destination: Coord,
  mode: "DRIVE" | "WALK" | "TWO_WHEELER" = "DRIVE",
  intermediates: Coord[] = [],
): Promise<RouteResult> {
  const allPoints = [origin, ...intermediates, destination];
  const baseUrl = getRoutingBaseUrl();
  if (!baseUrl) {
    return fallbackRoadEstimate(allPoints, mode);
  }

  const engine = getRoutingEngine();
  try {
    if (engine === "osrm") {
      const profile = mode === "WALK" ? "foot" : "driving";
      const coordsStr = allPoints.map((p) => `${p.lng},${p.lat}`).join(";");
      const res = await fetch(
        `${baseUrl}/route/v1/${profile}/${coordsStr}?overview=full&geometries=polyline`,
      );
      if (!res.ok) throw new Error(`OSRM ${res.status}`);
      const json = (await res.json()) as {
        routes?: Array<{ distance: number; duration: number; geometry: string }>;
      };
      const route = json.routes?.[0];
      if (!route) throw new Error("No OSRM route");
      return buildRouteResult(route.distance, route.duration, route.geometry);
    }

    // Default: Valhalla POST /route
    const costing =
      mode === "WALK" ? "pedestrian" : mode === "TWO_WHEELER" ? "motorcycle" : "auto";
    const res = await fetch(`${baseUrl}/route`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        locations: allPoints.map((p) => ({ lat: p.lat, lon: p.lng })),
        costing,
        units: "kilometers",
      }),
    });
    if (!res.ok) throw new Error(`Valhalla ${res.status}`);
    const json = (await res.json()) as {
      trip?: {
        summary?: { length?: number; time?: number };
        legs?: Array<{ shape?: string }>;
      };
    };
    const legs = json.trip?.legs ?? [];
    if (!legs.length) throw new Error("No Valhalla route");
    const decodedAll: Coord[] = [];
    for (const leg of legs) {
      if (!leg.shape) continue;
      const pts = decodePolyline6(leg.shape);
      if (decodedAll.length && pts.length) decodedAll.push(...pts.slice(1));
      else decodedAll.push(...pts);
    }
    const meters = (json.trip?.summary?.length ?? 0) * 1000;
    const seconds = json.trip?.summary?.time ?? 0;
    return buildRouteResult(meters, seconds, encodePolyline5(decodedAll.length >= 2 ? decodedAll : allPoints));
  } catch (err) {
    console.warn("[osm-route] Self-hosted routing unavailable, using road-factor estimate:", err);
    return fallbackRoadEstimate(allPoints, mode);
  }
}
