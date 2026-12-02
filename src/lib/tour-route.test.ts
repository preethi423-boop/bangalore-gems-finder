import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildCumulativeDistances,
  decodePolyline,
  getEVCheckpointDistancesKm,
  getTourSamplePoints,
  mergeTourStops,
  pointAtDistance,
  rankAndSelectTopPlaces,
  selectEVStationForCheckpoint,
} from "./tour-route";
import { computeTourRouteWithKey } from "./places-direct";
import { updateExplorationAccess } from "./access-session";
import type { PlaceLite } from "./places.functions";

function makePlace(
  id: string,
  name: string,
  lat: number,
  lng: number,
  rating = 4.5,
  ratingCount = 200,
): PlaceLite {
  return { id, name, address: `${name}, Karnataka`, lat, lng, rating, ratingCount };
}

describe("tour-route geometry & selection", () => {
  it("decodes a standard Google encoded polyline", () => {
    // Classic Google docs sample: (38.5, -120.2), (40.7, -120.95), (43.252, -126.453)
    const pts = decodePolyline("_p~iF~ps|U_ulLnnqC_mqNvxq`@");
    expect(pts).toHaveLength(3);
    expect(pts[0].lat).toBeCloseTo(38.5, 4);
    expect(pts[0].lng).toBeCloseTo(-120.2, 4);
    expect(pts[2].lat).toBeCloseTo(43.252, 3);
    expect(pts[2].lng).toBeCloseTo(-126.453, 3);
  });

  it("computes EV checkpoints every 100 km strictly before the destination", () => {
    expect(getEVCheckpointDistancesKm(85_000, 100)).toEqual([]);
    expect(getEVCheckpointDistancesKm(100_000, 100)).toEqual([]);
    expect(getEVCheckpointDistancesKm(145_000, 100)).toEqual([100]);
    expect(getEVCheckpointDistancesKm(350_000, 100)).toEqual([100, 200, 300]);
  });

  it("interpolates coordinates along a multi-point route and samples corridor points", () => {
    const path = [
      { lat: 12.97, lng: 77.59 },
      { lat: 12.60, lng: 77.15 },
      { lat: 12.30, lng: 76.64 },
    ];
    const cum = buildCumulativeDistances(path);
    const total = cum[cum.length - 1];
    expect(total).toBeGreaterThan(100_000);

    const at100k = pointAtDistance(path, cum, 100_000);
    expect(at100k.lat).toBeGreaterThan(12.3);
    expect(at100k.lat).toBeLessThan(12.97);

    const samples = getTourSamplePoints(path, cum, 5);
    expect(samples).toHaveLength(5);
  });

  it("ranks top 5 places along the path, excludes destination, and orders along the route", () => {
    const path = [
      { lat: 12.97, lng: 77.59 },
      { lat: 12.80, lng: 77.35 },
      { lat: 12.60, lng: 77.15 },
      { lat: 12.45, lng: 76.90 },
      { lat: 12.30, lng: 76.64 },
    ];
    const cum = buildCumulativeDistances(path);
    const candidates: PlaceLite[] = [
      makePlace("dest", "Mysore Palace", 12.30, 76.64, 4.9, 50000),
      makePlace("p1", "Ranganathittu Bird Sanctuary", 12.42, 76.86, 4.6, 8000),
      makePlace("p2", "Ramanagara Hills", 12.72, 77.28, 4.5, 4500),
      makePlace("p3", "Channapatna Toy Town", 12.65, 77.20, 4.4, 3000),
      makePlace("p4", "Wonderla", 12.83, 77.40, 4.5, 25000),
      makePlace("p5", "Maddur Tiffany", 12.58, 77.05, 4.3, 6000),
      makePlace("p6", "Low Rated Spot", 12.70, 77.25, 2.8, 12),
    ];

    const top = rankAndSelectTopPlaces(candidates, "dest", path, cum, 5);
    expect(top).toHaveLength(5);
    expect(top.map((s) => s.place.id)).not.toContain("dest");
    expect(top.map((s) => s.place.id)).not.toContain("p6");
    // Ordered along route from Bengaluru (0 km) toward Mysuru
    for (let i = 1; i < top.length; i++) {
      expect(top[i].distanceAlongKm).toBeGreaterThanOrEqual(top[i - 1].distanceAlongKm);
    }
    expect(top.map((s) => s.rank)).toEqual([1, 2, 3, 4, 5]);
  });

  it("selects nearest unique EV station per 100 km checkpoint and merges stops in route order", () => {
    const checkpoint = { lat: 12.50, lng: 77.00 };
    const stations = [
      makePlace("ev-far", "Far Charger", 12.60, 77.10, 4.8, 50),
      makePlace("ev-near", "Highway Fast EV", 12.505, 77.002, 4.4, 120),
    ];
    const excluded = new Set<string>();
    const chosen = selectEVStationForCheckpoint(checkpoint, 100, stations, excluded);
    expect(chosen?.place.id).toBe("ev-near");
    expect(chosen?.checkpointKm).toBe(100);

    const merged = mergeTourStops(
      [
        { kind: "place", place: makePlace("p1", "Place 1", 12.8, 77.4), distanceAlongKm: 35, rank: 1 },
        { kind: "place", place: makePlace("p2", "Place 2", 12.4, 76.8), distanceAlongKm: 120, rank: 2 },
      ],
      [chosen!],
    );
    expect(merged.map((s) => s.place.id)).toEqual(["p1", "ev-near", "p2"]);
  });
});

describe("computeTourRouteWithKey", () => {
  beforeEach(() => updateExplorationAccess(true));
  afterEach(() => {
    updateExplorationAccess(false);
    vi.unstubAllGlobals();
  });

  it("builds a tour route with top 5 places and EV charging stations every 100 km", async () => {
    const origin = { lat: 12.9716, lng: 77.5946 };
    const destination = makePlace("dest", "Mysore Palace", 12.3051, 76.6551, 4.7, 90000);
    // Encoded polyline with 3 points along BLR -> Mysuru (~130 km)
    const encodedBase = "_p~iF~ps|U_ulLnnqC_mqNvxq`@";

    let routeCallCount = 0;
    const mockFetch = vi.fn(async (url: unknown, init?: RequestInit) => {
      const u = String(url);
      const body = init?.body ? JSON.parse(String(init.body)) : {};

      if (u.includes("computeRoutes")) {
        routeCallCount++;
        if (routeCallCount === 1) {
          return Response.json({
            routes: [
              {
                duration: "10800s",
                distanceMeters: 240_000, // 240 km -> expects 100 km & 200 km EV checkpoints
                polyline: { encodedPolyline: encodedBase },
              },
            ],
          });
        }
        return Response.json({
          routes: [
            {
              duration: "12600s",
              distanceMeters: 255_000,
              polyline: { encodedPolyline: "final_tour_polyline" },
            },
          ],
        });
      }

      if (u.includes("places:searchText")) {
        const q = String(body.textQuery ?? "").toLowerCase();
        if (q.includes("charging")) {
          const lat = body.locationBias?.circle?.center?.latitude ?? 39;
          const lng = body.locationBias?.circle?.center?.longitude ?? -121;
          return Response.json({
            places: [
              {
                id: `ev-${Math.round(lat * 100)}`,
                displayName: { text: `Fast EV Charger ${Math.round(lat)}` },
                formattedAddress: "NH Highway",
                location: { latitude: lat + 0.005, longitude: lng + 0.005 },
                rating: 4.5,
                userRatingCount: 80,
              },
            ],
          });
        }
        // Tourist attractions
        return Response.json({
          places: [
            { id: "t1", displayName: { text: "Spot One" }, formattedAddress: "Route", location: { latitude: 38.8, longitude: -120.3 }, rating: 4.8, userRatingCount: 500 },
            { id: "t2", displayName: { text: "Spot Two" }, formattedAddress: "Route", location: { latitude: 39.5, longitude: -120.6 }, rating: 4.7, userRatingCount: 400 },
            { id: "t3", displayName: { text: "Spot Three" }, formattedAddress: "Route", location: { latitude: 40.5, longitude: -120.9 }, rating: 4.6, userRatingCount: 300 },
            { id: "t4", displayName: { text: "Spot Four" }, formattedAddress: "Route", location: { latitude: 41.5, longitude: -123.0 }, rating: 4.5, userRatingCount: 250 },
            { id: "t5", displayName: { text: "Spot Five" }, formattedAddress: "Route", location: { latitude: 42.5, longitude: -125.0 }, rating: 4.4, userRatingCount: 200 },
            { id: "t6", displayName: { text: "Spot Six" }, formattedAddress: "Route", location: { latitude: 42.8, longitude: -125.5 }, rating: 3.1, userRatingCount: 10 },
          ],
        });
      }

      return Response.json({});
    });

    vi.stubGlobal("fetch", mockFetch);

    const plan = await computeTourRouteWithKey("test-key", origin, destination);
    expect(plan.topPlaces).toHaveLength(5);
    expect(plan.evStations).toHaveLength(2); // 100 km and 200 km for 240 km route
    expect(plan.evIntervalKm).toBe(100);
    expect(plan.tourStops).toHaveLength(7);
    expect(plan.polyline).toBe("final_tour_polyline");
    expect(plan.distanceText).toBe("255.0 km");
    expect(routeCallCount).toBe(2);
  });
});
