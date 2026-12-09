import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  getEVRouteCheckpointDistancesKm,
  getEVRouteCheckpoints,
  selectEVStation,
  selectEVStationForRouteCheckpoint,
} from "./ev-route";
import { computeEVRouteWithKey } from "./places-direct";
import { updateExplorationAccess } from "./access-session";

const origin = { lat: 12.97, lng: 77.50 };
const destination = { id: "visit", name: "Visit", address: "Bengaluru", lat: 12.97, lng: 77.59 };
const station = { ...destination, id: "charger", name: "EV Station", lng: 77.58 };
beforeEach(() => updateExplorationAccess(true));
afterEach(() => { updateExplorationAccess(false); vi.unstubAllGlobals(); });

it("selects a real nearby charger with the smaller approximate detour", () => {
  const detour = { ...station, id: "detour", lat: 13.00 };
  expect(selectEVStation(origin, destination, [detour, station], 5)?.id).toBe("charger");
});

it("does not select the destination or a charger outside the selected range", () => {
  expect(selectEVStation(origin, destination, [destination, { ...station, lat: 13.2 }], 5)).toBeUndefined();
});

it("computes 100 km checkpoints only when total distance exceeds 120 km", () => {
  expect(getEVRouteCheckpointDistancesKm(100_000)).toEqual([]);
  expect(getEVRouteCheckpointDistancesKm(120_000)).toEqual([]);
  expect(getEVRouteCheckpointDistancesKm(121_000)).toEqual([100]);
  expect(getEVRouteCheckpointDistancesKm(240_000)).toEqual([100, 200]);
  expect(getEVRouteCheckpointDistancesKm(350_000)).toEqual([100, 200, 300]);
});

it("interpolates 100 km checkpoints along a long route", () => {
  const longOrigin = { lat: 12.9716, lng: 77.5946 };
  const longDest = { lat: 12.9716, lng: 80.2707 }; // ~290 km east (Bengaluru -> Chennai)
  const checkpoints = getEVRouteCheckpoints(longOrigin, longDest, "", 350_000);
  expect(checkpoints.map((c) => c.km)).toEqual([100, 200, 300]);
  expect(checkpoints[0].coord.lng).toBeGreaterThan(longOrigin.lng);
  expect(checkpoints[1].coord.lng).toBeGreaterThan(checkpoints[0].coord.lng);
  expect(checkpoints[2].coord.lng).toBeLessThan(longDest.lng);
});

it("selects the closest non-duplicate EV station near a checkpoint", () => {
  const cp = { lat: 12.97, lng: 78.50 };
  const near = { id: "ev1", name: "EV 1", address: "NH44", lat: 12.98, lng: 78.51, rating: 4.2 };
  const far = { id: "ev2", name: "EV 2", address: "NH44", lat: 13.20, lng: 78.50, rating: 4.9 };
  expect(selectEVStationForRouteCheckpoint(cp, [far, near], new Set())?.id).toBe("ev1");
  expect(selectEVStationForRouteCheckpoint(cp, [far, near], new Set(["ev1"]))?.id).toBe("ev2");
});

it("routes through the EV charger and reports the entire driving journey for <= 120 km", async () => {
  const fetchRoute = vi.fn(async (_url: unknown, _options: RequestInit) => Response.json({ routes: [{ duration: "1800s", distanceMeters: 12000, polyline: { encodedPolyline: "route" } }] }));
  vi.stubGlobal("fetch", fetchRoute);
  const result = await computeEVRouteWithKey("test", origin, destination, [station], 5);
  const request = JSON.parse(fetchRoute.mock.calls[0]?.[1]?.body as string);
  expect(request.intermediates).toEqual([{ location: { latLng: { latitude: station.lat, longitude: station.lng } } }]);
  expect(request.destination.location.latLng).toEqual({ latitude: destination.lat, longitude: destination.lng });
  expect(result.durationText).toBe("30 min");
  expect(result.distanceText).toBe("12.0 km");
  expect(result.evStation?.id).toBe("charger");
  expect(result.evStations?.map((s) => s.id)).toEqual(["charger"]);
  expect(result.evIntervalKm).toBeUndefined();
});

it("adds an EV charging station every 100 km when destination is more than 120 km away", async () => {
  const longOrigin = { lat: 12.9716, lng: 77.5946 };
  const longDest = { id: "chennai", name: "Chennai", address: "Tamil Nadu", lat: 13.0827, lng: 80.2707 };

  let routeCallCount = 0;
  let placesCallCount = 0;
  const fetchMock = vi.fn(async (url: unknown, options?: RequestInit) => {
    const urlStr = String(url);
    if (urlStr.includes("computeRoutes")) {
      routeCallCount += 1;
      if (routeCallCount === 1) {
        // Base route: 350 km -> checkpoints at 100 km, 200 km, 300 km
        return Response.json({
          routes: [{ duration: "21600s", distanceMeters: 350000, polyline: { encodedPolyline: "" } }],
        });
      }
      // Final route with 3 EV charging waypoints
      const body = JSON.parse(String(options?.body ?? "{}"));
      expect(body.intermediates).toHaveLength(3);
      return Response.json({
        routes: [{ duration: "22800s", distanceMeters: 362000, polyline: { encodedPolyline: "ev_long_poly" } }],
      });
    }
    if (urlStr.includes("places:searchText")) {
      placesCallCount += 1;
      const body = JSON.parse(String(options?.body ?? "{}"));
      const center = body.locationBias.circle.center;
      return Response.json({
        places: [
          {
            id: `ev-cp-${placesCallCount}`,
            displayName: { text: `Highway EV Charger ${placesCallCount}` },
            formattedAddress: `NH48 Stop ${placesCallCount}`,
            location: { latitude: center.latitude, longitude: center.longitude },
            rating: 4.5,
          },
        ],
      });
    }
    throw new Error(`Unexpected URL: ${urlStr}`);
  });
  vi.stubGlobal("fetch", fetchMock);

  const result = await computeEVRouteWithKey("test", longOrigin, longDest, [], 5);
  expect(routeCallCount).toBe(2);
  expect(result.evIntervalKm).toBe(100);
  expect(result.evStations).toHaveLength(3);
  expect(result.evStops?.map((s) => s.checkpointKm)).toEqual([100, 200, 300]);
  expect(result.evStation?.id).toBe(result.evStations?.[0]?.id);
  expect(result.distanceText).toBe("362.0 km");
  expect(result.polyline).toBe("ev_long_poly");
});

it("does not silently build a normal route when no charger is available", async () => {
  const fetchRoute = vi.fn();
  vi.stubGlobal("fetch", fetchRoute);
  await expect(computeEVRouteWithKey("test", origin, destination, [], 5)).rejects.toThrow("no-ev-station");
  expect(fetchRoute).not.toHaveBeenCalled();
});

it("blocks EV routing after access expiry before calling Google", async () => {
  const fetchRoute = vi.fn();
  vi.stubGlobal("fetch", fetchRoute);
  updateExplorationAccess(true, Date.now() - 1);
  await expect(computeEVRouteWithKey("test", origin, destination, [station], 5)).rejects.toThrow("Your access has ended");
  expect(fetchRoute).not.toHaveBeenCalled();
});
