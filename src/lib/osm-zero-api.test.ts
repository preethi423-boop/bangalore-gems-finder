import { describe, expect, it } from "vitest";
import { inferOsmCategoriesFromQuery } from "./osm-places";
import { computeSelfHostedOsmRoute, decodePolyline6, encodePolyline5 } from "./osm-route";

describe("Zero-Google-API OSM helpers", () => {
  it("infers OSM categories for EV, hotels, parking, and food", () => {
    expect(inferOsmCategoriesFromQuery("EV charging near me")).toEqual(["ev_charger"]);
    expect(inferOsmCategoriesFromQuery("best hotel stay")).toContain("hotel");
    expect(inferOsmCategoriesFromQuery("car parking")).toEqual(["parking"]);
    expect(inferOsmCategoriesFromQuery("street food dosa")).toContain("streetfood");
  });

  it("encodes precision-5 polylines and computes fallback route without Google APIs", async () => {
    const encoded = encodePolyline5([
      { lat: 12.9716, lng: 77.5946 },
      { lat: 12.2958, lng: 76.6394 },
    ]);
    expect(encoded.length).toBeGreaterThan(5);
    expect(decodePolyline6("_p~iF~ps|U")).toHaveLength(1);

    const route = await computeSelfHostedOsmRoute(
      { lat: 12.9716, lng: 77.5946 },
      { lat: 12.2958, lng: 76.6394 },
      "DRIVE",
    );
    expect(route.distanceMeters).toBeGreaterThan(100_000);
    expect(route.fareEstimates).toHaveLength(4);
    expect(route.polyline.length).toBeGreaterThan(0);
  });
});
