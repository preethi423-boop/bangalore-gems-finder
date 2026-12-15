export type LatLng = { lat: number; lng: number };

export type LocationErrorCode =
  | "geo-unsupported"
  | "geo-denied"
  | "geo-unavailable"
  | "geo-timeout";

export type NearbyPlaceResult = {
  id: string;
  name: string;
  address: string;
  location: LatLng;
  rating?: number;
  userRatingCount?: number;
  category?: string;
  mapsUrl?: string;
};

const NEARBY_PATTERN = /\b(nearby|near me|around me|closest|nearest|near here)\b/i;

export function parseNearbyQuery(rawQuery: string): {
  isNearby: boolean;
  cleanedQuery: string;
} {
  const trimmed = rawQuery.trim();
  const isNearby = NEARBY_PATTERN.test(trimmed);
  const cleanedQuery =
    trimmed
      .replace(/\b(nearby|near me|around me|closest|nearest|near here)\b/gi, "")
      .replace(/\s{2,}/g, " ")
      .trim() || trimmed;

  return { isNearby, cleanedQuery };
}

function getPositionOnce(options: PositionOptions): Promise<LatLng> {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        }),
      (err) => reject(err),
      options,
    );
  });
}

function mapGeoErrorCode(err: unknown): LocationErrorCode {
  const code =
    typeof err === "object" && err !== null && "code" in err
      ? Number((err as { code?: unknown }).code)
      : NaN;
  if (code === 1) return "geo-denied";
  if (code === 3) return "geo-timeout";
  return "geo-unavailable";
}

/**
 * Fetches the user's current position with a fresh-cache window and automatic fallback
 * from high-accuracy GPS to low-accuracy (Wi-Fi/cell/approximate) on timeout or
 * unavailable errors, which is common indoors or when Android grants Approximate location.
 */
export async function requestCurrentLocation(timeoutMs = 10_000): Promise<LatLng> {
  if (typeof navigator === "undefined" || !navigator.geolocation) {
    throw new Error("geo-unsupported");
  }

  try {
    return await getPositionOnce({
      enableHighAccuracy: true,
      timeout: timeoutMs,
      maximumAge: 60_000,
    });
  } catch (primaryErr) {
    if (mapGeoErrorCode(primaryErr) === "geo-denied") {
      throw new Error("geo-denied");
    }

    try {
      return await getPositionOnce({
        enableHighAccuracy: false,
        timeout: Math.max(timeoutMs, 15_000),
        maximumAge: 300_000,
      });
    } catch (fallbackErr) {
      throw new Error(mapGeoErrorCode(fallbackErr));
    }
  }
}

export async function getUserLocation(timeoutMs = 8000): Promise<LatLng | null> {
  try {
    return await requestCurrentLocation(timeoutMs);
  } catch {
    return null;
  }
}

export async function searchPlacesWithLocation(params: {
  query: string;
  apiKey: string;
  fallbackCenter: LatLng;
  radiusKm?: number;
}): Promise<{ origin: LatLng; usedCurrentLocation: boolean; places: NearbyPlaceResult[] }> {
  const { isNearby, cleanedQuery } = parseNearbyQuery(params.query);
  const userLoc = isNearby ? await getUserLocation() : null;
  const origin = userLoc ?? params.fallbackCenter;
  const radiusMeters = Math.min(Math.max((params.radiusKm ?? 5) * 1000, 500), 50_000);

  const response = await fetch("https://places.googleapis.com/v1/places:searchText", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": params.apiKey,
      "X-Goog-FieldMask":
        "places.id,places.displayName,places.formattedAddress,places.location,places.rating,places.userRatingCount,places.primaryTypeDisplayName,places.googleMapsUri",
    },
    body: JSON.stringify({
      textQuery: cleanedQuery,
      maxResultCount: 15,
      rankPreference: isNearby ? "DISTANCE" : "RELEVANCE",
      locationBias: {
        circle: {
          center: { latitude: origin.lat, longitude: origin.lng },
          radius: radiusMeters,
        },
      },
    }),
  });

  if (!response.ok) {
    throw new Error(`Place search failed (${response.status})`);
  }

  const data = (await response.json()) as {
    places?: Array<{
      id?: string;
      displayName?: { text?: string };
      formattedAddress?: string;
      location?: { latitude?: number; longitude?: number };
      rating?: number;
      userRatingCount?: number;
      primaryTypeDisplayName?: { text?: string };
      googleMapsUri?: string;
    }>;
  };

  const places: NearbyPlaceResult[] = (data.places ?? [])
    .filter((p) => p.location?.latitude != null && p.location?.longitude != null)
    .map((p) => ({
      id: p.id ?? crypto.randomUUID(),
      name: p.displayName?.text ?? "Unnamed place",
      address: p.formattedAddress ?? "",
      location: {
        lat: p.location!.latitude!,
        lng: p.location!.longitude!,
      },
      rating: p.rating,
      userRatingCount: p.userRatingCount,
      category: p.primaryTypeDisplayName?.text,
      mapsUrl: p.googleMapsUri,
    }));

  return { origin, usedCurrentLocation: Boolean(userLoc), places };
}

export function inferMarkerKind(query: string): string {
  const q = query.toLowerCase();
  if (/\b(ev|charging|charger)\b/.test(q)) return "evcar";
  if (/\b(parking|park my)\b/.test(q)) return "parking";
  if (/\b(hotel|resort|homestay|lodge|hostel|motel|guest house|stay|accommodation|inn)\b/.test(q)) return "stays";
  if (/\b(mall|shop|shopping|store|market|supermarket)\b/.test(q)) return "shopping";
  if (/\b(food|restaurant|eatery|biryani|dosa|chaat)\b/.test(q)) return "streetfood";
  if (/\b(cafe|coffee|tea|bakery)\b/.test(q)) return "cafes";
  return "sights";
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

export function getUserLocation(timeoutMs = 10000): Promise<LatLng | null> {
  if (typeof navigator === "undefined" || !navigator.geolocation) {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        }),
      () => resolve(null),
      {
        enableHighAccuracy: true,
        timeout: timeoutMs,
        maximumAge: 60_000,
      },
    );
  });
}

export async function searchPlacesWithLocation(params: {
  query: string;
  apiKey: string;
  fallbackCenter: LatLng;
  radiusKm?: number;
  strictRadius?: boolean;
}): Promise<{
  origin: LatLng;
  usedCurrentLocation: boolean;
  radiusKm: number;
  places: NearbyPlaceResult[];
}> {
  const { cleanedQuery } = parseNearbyQuery(params.query);
  const userLoc = await getUserLocation();
  const origin = userLoc ?? params.fallbackCenter;
  const radiusKm = params.radiusKm && params.radiusKm > 0 ? params.radiusKm : 5;
  const radiusMeters = Math.min(Math.max(radiusKm * 1000, 500), 50_000);

  const response = await fetch("https://places.googleapis.com/v1/places:searchText", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": params.apiKey,
      "X-Goog-FieldMask":
        "places.id,places.displayName,places.formattedAddress,places.location,places.rating,places.userRatingCount,places.primaryTypeDisplayName,places.googleMapsUri",
    },
    body: JSON.stringify({
      textQuery: cleanedQuery,
      regionCode: "IN",
      maxResultCount: 20,
      rankPreference: "DISTANCE",
      locationBias: {
        circle: {
          center: { latitude: origin.lat, longitude: origin.lng },
          radius: radiusMeters,
        },
      },
    }),
  });

  if (!response.ok) {
    throw new Error(`Place search failed (${response.status})`);
  }

  const data = (await response.json()) as {
    places?: Array<{
      id?: string;
      displayName?: { text?: string };
      formattedAddress?: string;
      location?: { latitude?: number; longitude?: number };
      rating?: number;
      userRatingCount?: number;
      primaryTypeDisplayName?: { text?: string };
      googleMapsUri?: string;
    }>;
  };

  const mapped: NearbyPlaceResult[] = (data.places ?? [])
    .filter((p) => p.location?.latitude != null && p.location?.longitude != null)
    .map((p) => {
      const lat = p.location!.latitude!;
      const lng = p.location!.longitude!;
      return {
        id: p.id ?? crypto.randomUUID(),
        name: p.displayName?.text ?? "Unnamed place",
        address: p.formattedAddress ?? "",
        lat,
        lng,
        rating: p.rating,
        ratingCount: p.userRatingCount,
        primaryType: p.primaryTypeDisplayName?.text,
        mapsUri: p.googleMapsUri,
        distanceKm: Number(haversineKm(origin, { lat, lng }).toFixed(2)),
      };
    })
    .sort((a, b) => a.distanceKm - b.distanceKm);

  const strict = params.strictRadius ?? true;
  const places = strict ? mapped.filter((p) => p.distanceKm <= radiusKm) : mapped;

  return {
    origin,
    usedCurrentLocation: Boolean(userLoc),
    radiusKm,
    places,
  };
}
