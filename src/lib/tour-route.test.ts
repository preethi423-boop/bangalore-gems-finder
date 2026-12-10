import { describe, expect, it } from "vitest";
import {
  CUSTOM_TOUR_CATEGORIES,
  getTourSearchQueries,
  optimizeStopOrder,
  rankCustomTourCandidates,
  haversineMeters,
} from "./tour-route";
import type { PlaceLite } from "./places.functions";

function makePlace(id: string, name: string, lat: number, lng: number, rating = 4.5, ratingCount = 200): PlaceLite {
  return {
    id,
    name,
    address: `${name} Road, Karnataka`,
    lat,
    lng,
    rating,
    ratingCount,
  };
}

describe("custom tour route helpers", () => {
  it("includes all 5 requested custom categories including meditation", () => {
    const keys = CUSTOM_TOUR_CATEGORIES.map((c) => c.key);
    expect(keys).toEqual([
      "famous",
      "hill_stations",
      "waterfalls",
      "temples",
      "meditation",
    ]);
    const medQueries = getTourSearchQueries(["meditation"]);
    expect(medQueries[0]).toContain("meditation");
  });

  it("deduplicates and merges categories in rankCustomTourCandidates", () => {
    const dest = makePlace("dest", "Coorg", 12.4244, 75.7382);
    const abbey = makePlace("abbey", "Abbey Falls", 12.4586, 75.7166, 4.6, 12000);
    const temple = makePlace("omkareshwara", "Omkareshwara Temple", 12.4209, 75.7434, 4.7, 8000);

    const ranked = rankCustomTourCandidates(
      [
        { place: abbey, category: "waterfalls", placement: "at_destination" },
        { place: abbey, category: "famous", placement: "at_destination" },
        { place: temple, category: "temples", placement: "at_destination" },
        { place: dest, category: "famous", placement: "at_destination" },
      ],
      dest,
    );

    expect(ranked).toHaveLength(2);
    const abbeyEntry = ranked.find((c) => c.place.id === "abbey");
    expect(abbeyEntry?.categories).toEqual(["waterfalls", "famous"]);
    expect(abbeyEntry?.placement).toBe("at_destination");
  });

  it("optimizes stop order for best route at destination (eliminating zig-zag backtracking)", () => {
    const start = { lat: 12.4244, lng: 75.7382 };
    const p1 = makePlace("p1", "Near North", 12.45, 75.74);
    const p2 = makePlace("p2", "Mid North", 12.50, 75.75);
    const p3 = makePlace("p3", "Far North", 12.58, 75.76);
    const p4 = makePlace("p4", "Further North", 12.65, 75.77);

    // Give scrambled zig-zag input
    const scrambled = [p3, p1, p4, p2];
    const optimized = optimizeStopOrder(start, scrambled);

    expect(optimized.map((p) => p.id)).toEqual(["p1", "p2", "p3", "p4"]);

    const dist = (list: PlaceLite[]) => {
      let total = haversineMeters(start, list[0]);
      for (let i = 1; i < list.length; i++) {
        total += haversineMeters(list[i - 1], list[i]);
      }
      return total;
    };
    expect(dist(optimized)).toBeLessThan(dist(scrambled));
  });

  it("optimizes stop order from origin to destination", () => {
    const origin = { lat: 12.9716, lng: 77.5946 }; // Bengaluru
    const dest = { lat: 12.2958, lng: 76.6394 }; // Mysuru
    const ramanagara = makePlace("ram", "Ramanagara", 12.7159, 77.2812);
    const channapatna = makePlace("cha", "Channapatna", 12.6518, 77.2067);
    const mandya = makePlace("man", "Mandya", 12.5218, 76.8951);

    const optimized = optimizeStopOrder(origin, [mandya, ramanagara, channapatna], dest);
    expect(optimized.map((p) => p.id)).toEqual(["ram", "cha", "man"]);
  });
});


describe("saved tour plans library (custom & auto)", () => {
  it("saves, lists, updates, and deletes custom and automatic tour plans", async () => {
    const store = new Map<string, string>();
    const mockWindow = {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
        removeItem: (k: string) => store.delete(k),
      },
    };
    (globalThis as unknown as { window: typeof mockWindow }).window = mockWindow;

    const mod = await import("./tour-route");
    const dest = { id: "d1", name: "Coorg", address: "Coorg, KA", lat: 12.42, lng: 75.73 };
    const basePlan = {
      distanceMeters: 250000,
      durationSeconds: 18000,
      distanceText: "250.0 km",
      durationText: "5 hr 0 min",
      polyline: "",
      fareEstimates: [],
      tourStops: [],
      topPlaces: [],
      evStations: [],
      evIntervalKm: 150,
      includeEV: false,
      includeAtDestination: false,
      destinationSpots: [],
      isLongJourney: false,
      hotelOptions: [],
      categories: ["all" as const],
    };

    mod.upsertSavedTourPlan({
      id: "plan-auto-1",
      name: "Coorg — Auto Tour",
      kind: "auto",
      savedAt: "2026-12-10T10:00:00.000Z",
      destination: dest,
      routeMode: "origin_to_destination",
      includeEV: false,
      selectedPlaces: [],
      plan: basePlan,
    });
    mod.upsertSavedTourPlan({
      id: "plan-custom-1",
      name: "Coorg — Custom Tour",
      kind: "custom",
      savedAt: "2026-12-10T10:05:00.000Z",
      destination: dest,
      routeMode: "at_destination",
      includeEV: false,
      selectedPlaces: [],
      plan: { ...basePlan, isCustom: true, routeMode: "at_destination" },
    });

    const list = mod.listSavedTourPlans();
    expect(list).toHaveLength(2);
    expect(list[0].id).toBe("plan-custom-1");
    expect(list[1].kind).toBe("auto");

    const afterDelete = mod.deleteSavedTourPlan("plan-auto-1");
    expect(afterDelete).toHaveLength(1);
    expect(afterDelete[0].id).toBe("plan-custom-1");
  });
});
