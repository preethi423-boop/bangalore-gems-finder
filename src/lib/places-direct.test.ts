import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { autocompletePlacesWithKey, getNearbyWithKey, getPlaceDetailsWithKey, getPlacePhotoWithKey } from "./places-direct";
import { updateExplorationAccess } from "./access-session";
import { setPlaceApiCacheAdapterForTests, type PlaceApiCacheAdapter } from "./place-api-cache";

function createInMemoryPlaceCacheAdapter(): {
  adapter: PlaceApiCacheAdapter;
  rows: Map<string, { requestCount: number; isCached: boolean; storedFields: string[]; payload: Record<string, any> }>;
} {
  const rows = new Map<
    string,
    { requestCount: number; isCached: boolean; storedFields: string[]; payload: Record<string, any> }
  >();

  const adapter: PlaceApiCacheAdapter = {
    async trackAndGet(params) {
      const existing = rows.get(params.cacheKey);
      const row = existing
        ? { ...existing, requestCount: existing.requestCount + 1 }
        : { requestCount: 1, isCached: false, storedFields: [], payload: {} };
      rows.set(params.cacheKey, row);

      if (!row.isCached) {
        return {
          requestCount: row.requestCount,
          isCached: false,
          cachedPayload: {},
          storedFields: [],
          missingFields: [...params.requestedFields],
          available: true,
        };
      }

      const storedSet = new Set(row.storedFields);
      const missingFields = params.requestedFields.filter((f) => !storedSet.has(f));
      return {
        requestCount: row.requestCount,
        isCached: true,
        cachedPayload: { ...row.payload },
        storedFields: [...row.storedFields],
        missingFields,
        available: true,
      };
    },
    async merge(params) {
      const row = rows.get(params.cacheKey);
      if (!row || row.requestCount < 2) return;
      const mergedFields = Array.from(new Set([...row.storedFields, ...params.newFields]));
      rows.set(params.cacheKey, {
        ...row,
        isCached: true,
        storedFields: mergedFields,
        payload: { ...row.payload, ...params.newPayload },
      });
    },
  };

  return { adapter, rows };
}

beforeEach(() => {
  updateExplorationAccess(true);
  setPlaceApiCacheAdapterForTests(null);
});
afterEach(() => {
  setPlaceApiCacheAdapterForTests(null);
  updateExplorationAccess(false);
  vi.unstubAllGlobals();
});

it("uses a focused street-food query at the selected location", async () => {
  const requests: Record<string, any>[] = [];
  vi.stubGlobal("fetch", vi.fn(async (_url, options) => {
    requests.push(JSON.parse(options.body));
    return Response.json({ places: [] });
  }));
  await getNearbyWithKey("test", 12.97, 77.59, 5);
  const food = requests.find(r => r.textQuery === "street food");
  expect(food?.locationBias.circle).toEqual({ center: { latitude: 12.97, longitude: 77.59 }, radius: 1200 });
});

it("distinguishes failed street-food refresh from no results", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("Unavailable", { status: 503 })));
  const groups = await getNearbyWithKey("test", 12.97, 77.59);
  expect(groups.find(g => g.key === "streetfood")?.error).toBe("Could not refresh these places. Please try again.");
});

it("reads photos from selected place details", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ id: "lalbagh", photos: [{ name: "places/lalbagh/photos/1", authorAttributions: [{ displayName: "Visitor" }] }] })));
  const details = await getPlaceDetailsWithKey("test", "lalbagh");
  expect(details.photos?.[0]).toEqual({ name: "places/lalbagh/photos/1", authors: [{ name: "Visitor", uri: undefined }] });
});

it("blocks photo calls after access expires", async () => {
  const fetchPhoto = vi.fn();
  vi.stubGlobal("fetch", fetchPhoto);
  updateExplorationAccess(true, Date.now() - 1);
  await expect(getPlacePhotoWithKey("test", "places/lalbagh/photos/1")).rejects.toThrow("Your access has ended");
  expect(fetchPhoto).not.toHaveBeenCalled();
});

it("does not call autocomplete until at least 3 characters are typed", async () => {
  const fetchSpy = vi.fn();
  vi.stubGlobal("fetch", fetchSpy);
  expect(await autocompletePlacesWithKey("test", "la")).toEqual([]);
  expect(await autocompletePlacesWithKey("test", "  la  ")).toEqual([]);
  expect(fetchSpy).not.toHaveBeenCalled();
});

it("returns structured autocomplete suggestions for 3+ character queries", async () => {
  vi.stubGlobal("fetch", vi.fn(async (url) => {
    expect(String(url)).toContain("/places:autocomplete");
    return Response.json({
      suggestions: [
        {
          placePrediction: {
            placeId: "place_lalbagh",
            text: { text: "Lalbagh Botanical Garden, Bengaluru, Karnataka, India" },
            structuredFormat: {
              mainText: { text: "Lalbagh Botanical Garden" },
              secondaryText: { text: "Bengaluru, Karnataka, India" },
            },
          },
        },
      ],
    });
  }));
  const items = await autocompletePlacesWithKey("test", "lal", { lat: 12.9716, lng: 77.5946 });
  expect(items).toEqual([
    {
      placeId: "place_lalbagh",
      mainText: "Lalbagh Botanical Garden",
      secondaryText: "Bengaluru, Karnataka, India",
      fullText: "Lalbagh Botanical Garden, Bengaluru, Karnataka, India",
    },
  ]);
});

it("falls back to text search if autocomplete endpoint fails", async () => {
  let callCount = 0;
  vi.stubGlobal("fetch", vi.fn(async (url) => {
    callCount += 1;
    if (callCount === 1) {
      expect(String(url)).toContain("/places:autocomplete");
      return new Response("Forbidden", { status: 403 });
    }
    expect(String(url)).toContain("/places:searchText");
    return Response.json({
      places: [
        {
          id: "place_cubbon",
          displayName: { text: "Cubbon Park" },
          formattedAddress: "Kasturba Rd, Bengaluru",
          location: { latitude: 12.9763, longitude: 77.5929 },
        },
      ],
    });
  }));
  const items = await autocompletePlacesWithKey("test", "cub");
  expect(items).toEqual([
    {
      placeId: "place_cubbon",
      mainText: "Cubbon Park",
      secondaryText: "Kasturba Rd, Bengaluru",
      fullText: "Cubbon Park, Kasturba Rd, Bengaluru",
    },
  ]);
});

it("queries nearby hotels and stays around the selected location", async () => {
  const requests: Record<string, any>[] = [];
  vi.stubGlobal("fetch", vi.fn(async (_url, options) => {
    requests.push(JSON.parse(options.body));
    return Response.json({ places: [] });
  }));
  const groups = await getNearbyWithKey("test", 12.97, 77.59, 5);
  const staysReq = requests.find(r => r.textQuery === "hotel resort homestay lodge guest house stay");
  expect(staysReq?.locationBias.circle).toEqual({ center: { latitude: 12.97, longitude: 77.59 }, radius: 5000 });
  expect(groups.find(g => g.key === "stays")?.label).toBe("Hotels & stays");
});

it("stores place details only from the 2nd request and fetches only missing delta fields", async () => {
  const { adapter, rows } = createInMemoryPlaceCacheAdapter();
  setPlaceApiCacheAdapterForTests(adapter);

  const masks: string[] = [];
  const fetchSpy = vi.fn(async (_url, options) => {
    const mask = String(options?.headers?.["X-Goog-FieldMask"] ?? "");
    masks.push(mask);
    if (mask.includes("reviews") && !mask.includes("displayName")) {
      return Response.json({
        parkingOptions: { freeParkingLot: true },
        reviews: [{ authorAttribution: { displayName: "Asha" }, rating: 5, text: { text: "Great!" } }],
      });
    }
    return Response.json({
      id: "lalbagh",
      displayName: { text: "Lalbagh" },
      formattedAddress: "Mavalli, Bengaluru",
      location: { latitude: 12.9507, longitude: 77.5848 },
      rating: 4.6,
    });
  });
  vi.stubGlobal("fetch", fetchSpy);

  const coreFields = ["id", "displayName", "formattedAddress", "location", "rating"];

  // 1st request: fetches live, does NOT cache payload in DB
  await getPlaceDetailsWithKey("test", "lalbagh", coreFields);
  expect(fetchSpy).toHaveBeenCalledTimes(1);
  expect(rows.get("place:lalbagh")?.isCached).toBe(false);

  // 2nd request: fetches live and promotes to DB cache
  await getPlaceDetailsWithKey("test", "lalbagh", coreFields);
  expect(fetchSpy).toHaveBeenCalledTimes(2);
  expect(rows.get("place:lalbagh")?.isCached).toBe(true);

  // 3rd request for same core fields: 0 external API calls
  const cached = await getPlaceDetailsWithKey("test", "lalbagh", coreFields);
  expect(fetchSpy).toHaveBeenCalledTimes(2);
  expect(cached.name).toBe("Lalbagh");

  // 4th request asking for core + unstored delta fields: requests ONLY missing fields
  const expanded = await getPlaceDetailsWithKey("test", "lalbagh", [
    ...coreFields,
    "parkingOptions",
    "reviews",
  ]);
  expect(fetchSpy).toHaveBeenCalledTimes(3);
  expect(masks[2]).toBe("parkingOptions,reviews");
  expect(expanded.name).toBe("Lalbagh");
  expect(expanded.parkingStatus).toBe("available");
  expect(expanded.reviews[0]?.author).toBe("Asha");
});

it("stores nearby sections on 2nd request and fetches only unstored categories (parking, EV, hotels)", async () => {
  const { adapter, rows } = createInMemoryPlaceCacheAdapter();
  setPlaceApiCacheAdapterForTests(adapter);

  const queries: string[] = [];
  const fetchSpy = vi.fn(async (_url, options) => {
    const body = JSON.parse(options.body);
    queries.push(body.textQuery);
    return Response.json({
      places: [
        {
          id: `p_${body.textQuery.slice(0, 6)}`,
          displayName: { text: body.textQuery },
          formattedAddress: "Bengaluru",
          location: { latitude: 12.97, longitude: 77.59 },
        },
      ],
    });
  });
  vi.stubGlobal("fetch", fetchSpy);

  // 1st hit for parking + stays: live fetch, not persisted yet
  await getNearbyWithKey("test", 12.97, 77.59, 5, ["parking", "stays"]);
  expect(queries).toHaveLength(2);
  expect(rows.get("nearby:12.970:77.590:5km")?.isCached).toBe(false);

  // 2nd hit for parking + stays: live fetch and persisted
  await getNearbyWithKey("test", 12.97, 77.59, 5, ["parking", "stays"]);
  expect(queries).toHaveLength(4);
  expect(rows.get("nearby:12.970:77.590:5km")?.storedFields).toEqual(["parking", "stays"]);

  // 3rd hit requesting parking + stays + evcar + evbike: ONLY evcar & evbike hit Google API
  queries.length = 0;
  const groups = await getNearbyWithKey("test", 12.97, 77.59, 5, ["parking", "stays", "evcar", "evbike"]);
  expect(queries).toEqual([
    "electric car charging station",
    "electric two wheeler scooter bike charging station",
  ]);
  expect(groups.map((g) => g.key)).toEqual(["parking", "stays", "evcar", "evbike"]);
  expect(groups.every((g) => g.places.length === 1)).toBe(true);

  // 4th hit for all 4 sections: 0 external API calls
  queries.length = 0;
  const cachedAll = await getNearbyWithKey("test", 12.97, 77.59, 5, ["parking", "stays", "evcar", "evbike"]);
  expect(queries).toHaveLength(0);
  expect(cachedAll).toHaveLength(4);
});
