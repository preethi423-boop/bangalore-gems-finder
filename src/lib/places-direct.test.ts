import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { autocompletePlacesWithKey, getNearbyWithKey, getPlaceDetailsWithKey, getPlacePhotoWithKey } from "./places-direct";
import { updateExplorationAccess } from "./access-session";

beforeEach(() => updateExplorationAccess(true));
afterEach(() => { updateExplorationAccess(false); vi.unstubAllGlobals(); });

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
