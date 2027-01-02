/* eslint-disable @typescript-eslint/no-explicit-any */
import type { PlaceDetails, PlaceLite, PlaceSuggestion } from "@/lib/places.functions";
import { supabase } from "@/integrations/supabase/client";

export type OsmPlaceRow = {
  osm_id: string;
  name: string;
  category: string;
  subcategory?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  lat: number;
  lng: number;
  phone?: string | null;
  website?: string | null;
  opening_hours?: string | null;
  wheelchair?: boolean | null;
  parking_info?: string | null;
  image_url?: string | null;
  osm_url?: string | null;
  distance_km?: number | null;
};

const BLR_DEFAULT = { lat: 12.9716, lng: 77.5946 };

const CATEGORY_TO_OSM: Record<string, string[]> = {
  parking: ["parking"],
  streetfood: ["streetfood", "restaurant", "fast_food"],
  shopping: ["shopping", "mall", "market"],
  sights: ["sights", "temple", "waterfall", "viewpoint", "park", "heritage"],
  stays: ["hotel", "resort", "homestay", "guest_house"],
  cafes: ["cafe", "restaurant", "bakery"],
  evcar: ["ev_charger"],
  evbike: ["ev_charger"],
};

export function inferOsmCategoriesFromQuery(query: string): string[] | null {
  const q = query.toLowerCase();
  if (/(ev|charging|charger|electric)/.test(q)) return ["ev_charger"];
  if (/(parking|park my)/.test(q)) return ["parking"];
  if (/(hotel|resort|homestay|lodge|hostel|motel|guest house|stay|accommodation|inn)/.test(q)) {
    return ["hotel", "resort", "homestay", "guest_house"];
  }
  if (/(temple|church|mosque|ashram|meditation|shrine)/.test(q)) return ["temple", "sights"];
  if (/(waterfall|falls|lake|hill|viewpoint|fort|palace|park|garden|beach|attraction|landmark|must see)/.test(q)) {
    return ["sights", "waterfall", "viewpoint", "park", "heritage"];
  }
  if (/(mall|shop|shopping|store|market|supermarket)/.test(q)) return ["shopping", "mall", "market"];
  if (/(cafe|coffee|tea|bakery)/.test(q)) return ["cafe", "bakery"];
  if (/(food|restaurant|eatery|biryani|dosa|chaat|dhaba|street food|meals|tiffin)/.test(q)) {
    return ["streetfood", "restaurant", "fast_food", "cafe"];
  }
  if (/(petrol|fuel|diesel|gas station)/.test(q)) return ["fuel"];
  return null;
}

export function mapNammaCategoryToOsm(categoryKey: string): string[] {
  return CATEGORY_TO_OSM[categoryKey] ?? ["sights"];
}

export function osmPlaceToLite(row: OsmPlaceRow): PlaceLite {
  const addressParts = [row.address, row.city, row.state]
    .map((v) => (v ?? "").trim())
    .filter(Boolean);
  const fullAddress =
    row.address && row.address.includes(",")
      ? row.address
      : Array.from(new Set(addressParts)).join(", ");
  return {
    id: row.osm_id,
    name: row.name || "Unnamed place",
    address: fullAddress || "India",
    lat: Number(row.lat),
    lng: Number(row.lng),
    primaryType: row.subcategory || row.category || "Place",
    photoName: row.image_url?.startsWith("https://") ? row.image_url : undefined,
  };
}

export function osmPlaceToDetails(row: OsmPlaceRow): PlaceDetails {
  const lite = osmPlaceToLite(row);
  const hasParking = Boolean(row.parking_info && row.parking_info.trim());
  return {
    ...lite,
    photos: row.image_url?.startsWith("https://")
      ? [{ name: row.image_url, authors: [{ name: "Wikimedia / OpenStreetMap" }] }]
      : [],
    summary: row.subcategory ? `${row.subcategory} listed on OpenStreetMap` : undefined,
    phone: row.phone || undefined,
    website: row.website || undefined,
    mapsUri:
      row.osm_url ||
      `https://www.openstreetmap.org/?mlat=${lite.lat}&mlon=${lite.lng}#map=16/${lite.lat}/${lite.lng}`,
    reviews: [],
    wheelchair: typeof row.wheelchair === "boolean" ? row.wheelchair : undefined,
    parkingStatus: hasParking ? "available" : "unknown",
    parkingTypes: hasParking ? [row.parking_info!.trim()] : [],
    hours: row.opening_hours ? [row.opening_hours] : [],
  };
}

export async function searchOsmPlaces(params: {
  query: string;
  center?: { lat: number; lng: number } | null;
  category?: string | null;
  limit?: number;
}): Promise<PlaceLite[]> {
  const q = params.query.trim();
  if (!q) return [];
  const center = params.center ?? BLR_DEFAULT;
  const db = supabase as any;
  const { data, error } = await db.rpc("search_osm_places", {
    query_text: q,
    center_lat: center.lat,
    center_lng: center.lng,
    filter_category: params.category ?? null,
    max_results: params.limit ?? 20,
  });
  if (error) {
    console.warn("[osm-places] search_osm_places failed:", error.message);
    return [];
  }
  return ((data ?? []) as OsmPlaceRow[]).map(osmPlaceToLite);
}

export async function autocompleteOsmPlaces(
  query: string,
  center?: { lat: number; lng: number } | null,
): Promise<PlaceSuggestion[]> {
  const q = query.trim();
  if (q.length < 3) return [];
  const places = await searchOsmPlaces({ query: q, center, limit: 6 });
  return places.map((p) => ({
    placeId: p.id,
    mainText: p.name,
    secondaryText: p.address,
    fullText: p.address ? `${p.name}, ${p.address}` : p.name,
  }));
}

export async function getOsmPlaceDetailsById(placeId: string): Promise<PlaceDetails> {
  const db = supabase as any;
  const { data, error } = await db
    .from("osm_places")
    .select(
      "osm_id,name,category,subcategory,address,city,state,lat,lng,phone,website,opening_hours,wheelchair,parking_info,image_url,osm_url",
    )
    .eq("osm_id", placeId)
    .maybeSingle();

  if (error || !data) {
    throw new Error("Place details not found in OpenStreetMap database.");
  }
  return osmPlaceToDetails(data as OsmPlaceRow);
}

export async function nearbyOsmPlaces(params: {
  center: { lat: number; lng: number };
  radiusMeters: number;
  categories?: string[] | null;
  limit?: number;
}): Promise<Array<PlaceLite & { distanceKm: number; mapsUri?: string }>> {
  const db = supabase as any;
  const { data, error } = await db.rpc("nearby_osm_places", {
    center_lat: params.center.lat,
    center_lng: params.center.lng,
    radius_meters: Math.min(50000, Math.max(500, Math.round(params.radiusMeters))),
    filter_categories: params.categories && params.categories.length > 0 ? params.categories : null,
    max_results: params.limit ?? 20,
  });
  if (error) {
    console.warn("[osm-places] nearby_osm_places failed:", error.message);
    return [];
  }
  return ((data ?? []) as OsmPlaceRow[]).map((row) => ({
    ...osmPlaceToLite(row),
    distanceKm: Number(row.distance_km ?? 0),
    mapsUri:
      row.osm_url ||
      `https://www.openstreetmap.org/?mlat=${row.lat}&mlon=${row.lng}#map=16/${row.lat}/${row.lng}`,
  }));
}
