import type { PlaceLite } from "@/lib/places.functions";
import { decodePolyline } from "@/lib/tour-route";

export type LatLng = { lat: number; lng: number };

const FOOD_OR_BRAND_RE =
  /\b(kfc|mcdonald'?s?|mcd|five\s*star|5\s*star|burger\s*king|domino'?s?|pizza\s*hut|subway|starbucks|ccd|cafe\s*coffee\s*day|third\s*wave|haldiram'?s?|bikanervala|saravana\s*bhavan|a2b|adyar\s*ananda\s*bhavan|mtr|vidyarthi\s*bhavan|udupi|empire|meghana|nandhana|paradise|barbeque\s*nation|bbq\s*nation|wow\s*momo|chai\s*point|chaayos|baskin\s*robbins|naturals|kanti\s*sweets|polar\s*bear|corner\s*house|truffles|taco\s*bell|popeyes|wendy'?s?|restaurant|restaurants|food|street\s*food|eatery|cafe|coffee|tea|bakery|biryani|dosa|idli|pizza|burger|dhaba|meals|tiffin|snacks|ice\s*cream|juice|sweets|dining|lunch|dinner|breakfast|on\s*the\s*way|en\s*route)\b/i;

export function isFoodOrBrandSearch(query: string): boolean {
  return FOOD_OR_BRAND_RE.test(query.trim());
}

export function haversineKm(a: LatLng, b: LatLng): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function toLocalKm(point: LatLng, refLat: number): { x: number; y: number } {
  const cosLat = Math.cos((refLat * Math.PI) / 180);
  return {
    x: point.lng * 111.32 * cosLat,
    y: point.lat * 110.574,
  };
}

function pointToSegmentKm(
  p: LatLng,
  a: LatLng,
  b: LatLng,
): { distKm: number; t: number } {
  const refLat = (a.lat + b.lat) / 2;
  const P = toLocalKm(p, refLat);
  const A = toLocalKm(a, refLat);
  const B = toLocalKm(b, refLat);
  const dx = B.x - A.x;
  const dy = B.y - A.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-9) {
    return { distKm: Math.hypot(P.x - A.x, P.y - A.y), t: 0 };
  }
  const rawT = ((P.x - A.x) * dx + (P.y - A.y) * dy) / lenSq;
  const t = Math.max(0, Math.min(1, rawT));
  const projX = A.x + t * dx;
  const projY = A.y + t * dy;
  return { distKm: Math.hypot(P.x - projX, P.y - projY), t };
}

/**
 * Returns 1–3 corridor search centers + radius covering the path from origin to destination.
 */
export function getCorridorSearchPoints(
  origin: LatLng,
  destination: LatLng,
  polyline?: string | null,
): Array<{ center: LatLng; radiusKm: number }> {
  const path = polyline ? decodePolyline(polyline) : [origin, destination];
  const pts = path.length >= 2 ? path : [origin, destination];
  const tripKm = Math.max(2, haversineKm(origin, destination));

  if (tripKm <= 35) {
    const mid = pts[Math.floor(pts.length / 2)] ?? {
      lat: (origin.lat + destination.lat) / 2,
      lng: (origin.lng + destination.lng) / 2,
    };
    return [{ center: mid, radiusKm: Math.min(50, Math.max(6, tripKm * 0.7)) }];
  }

  // Long intercity corridor: sample at 25%, 50%, 75% along the route
  const fractions = [0.25, 0.5, 0.75];
  const radiusKm = Math.min(45, Math.max(12, tripKm * 0.28));
  return fractions.map((f) => {
    const idx = Math.min(pts.length - 1, Math.max(0, Math.floor(f * (pts.length - 1))));
    return { center: pts[idx], radiusKm };
  });
}

export type OnTheWayRankedPlace = {
  place: PlaceLite;
  detourKm: number;
  distanceFromOriginKm: number;
  progress: number;
};

/**
 * Filters and ranks search results so places lying along the route from `origin`
 * to `destination` appear first, ordered by minimal detour off the route.
 */
export function rankPlacesOnTheWay(params: {
  places: PlaceLite[];
  origin: LatLng;
  destination: LatLng;
  polyline?: string | null;
}): OnTheWayRankedPlace[] {
  const { places, origin, destination, polyline } = params;
  if (!places.length) return [];

  const decoded = polyline ? decodePolyline(polyline) : [];
  // Downsample long polylines for fast segment projection
  const rawPath = decoded.length >= 2 ? decoded : [origin, destination];
  const step = Math.max(1, Math.floor(rawPath.length / 80));
  const path: LatLng[] = [];
  for (let i = 0; i < rawPath.length; i += step) path.push(rawPath[i]);
  if (path[path.length - 1] !== rawPath[rawPath.length - 1]) {
    path.push(rawPath[rawPath.length - 1]);
  }

  const tripKm = Math.max(1, haversineKm(origin, destination));
  const maxDetourKm = Math.max(3.5, Math.min(18, tripKm * 0.3));

  const scored: OnTheWayRankedPlace[] = places.map((place) => {
    let minDetour = Infinity;
    let bestSegIdx = 0;
    let bestSegT = 0;

    for (let i = 0; i < path.length - 1; i++) {
      const { distKm, t } = pointToSegmentKm(
        { lat: place.lat, lng: place.lng },
        path[i],
        path[i + 1],
      );
      if (distKm < minDetour) {
        minDetour = distKm;
        bestSegIdx = i;
        bestSegT = t;
      }
    }

    const progress =
      path.length > 1 ? (bestSegIdx + bestSegT) / (path.length - 1) : 0.5;

    return {
      place,
      detourKm: Math.round(minDetour * 10) / 10,
      distanceFromOriginKm:
        Math.round(haversineKm(origin, { lat: place.lat, lng: place.lng }) * 10) / 10,
      progress,
    };
  });

  // Primary: places genuinely along the corridor
  const onCorridor = scored.filter(
    (s) => s.detourKm <= maxDetourKm && s.progress >= -0.05 && s.progress <= 1.08,
  );

  const pool = onCorridor.length > 0 ? onCorridor : scored;
  return pool.sort((a, b) => {
    // Prefer minimal detour, then closer to the user along the route
    if (Math.abs(a.detourKm - b.detourKm) > 0.6) {
      return a.detourKm - b.detourKm;
    }
    return a.distanceFromOriginKm - b.distanceFromOriginKm;
  });
}
