import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Search,
  MapPin,
  Star,
  Car,
  UtensilsCrossed,
  ShoppingBag,
  Camera,
  BedDouble,
  Coffee,
  Phone,
  Globe,
  Accessibility,
  Loader2,
  AlertTriangle,
  Navigation,
  Maximize2,
  Minimize2,
  Map as MapIcon,
  Satellite,
  Zap,
  Bike,
  Heart,
  LogIn,
  ShieldCheck,
  CircleParking,
  CircleCheck,
  CircleHelp,
  CircleX,
  IndianRupee,
  Clock3,
  Route as RouteIcon,
  ArrowLeft,
  RefreshCw,
  Plus,
  X,
  ListOrdered,
  LocateFixed,
  Play,
  Compass,
  SlidersHorizontal,
  Bookmark,
  BookmarkCheck,
  Trash2,
  Sparkles,
} from "lucide-react";
import { MapView, type MapMarker } from "@/components/MapView";
import { SharePlaceCard } from "@/components/SharePlaceCard";
import { PlacePhotos } from "@/components/PlacePhotos";
import { AccountMenu } from "@/components/AccountMenu";
import { FavoritesSheet } from "@/components/FavoritesSheet";
import { PromoStrip } from "@/components/PromoStrip";
import { SeasonalTourSuggestions } from "@/components/SeasonalTourSuggestions";
import type { SeasonalTourPlan } from "@/lib/seasonal-tours";
import { SubscriptionGate, useSearchAccess } from "@/components/SubscriptionGate";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { activeUserKey, getUserKey, isMapsKeyRejected } from "@/lib/user-key";
import { isFavorite, toggleFavorite } from "@/lib/favorites";
import { useAuth } from "@/hooks/useAuth";
import { explorationSignal } from "@/lib/access-session";
import {
  inferMarkerKind,
  searchPlacesWithLocation,
} from "@/lib/nearby-search";

import {
  TOUR_CATEGORY_OPTIONS,
  consumeCustomTourHandoff,
  deleteSavedTourPlan,
  listSavedTourPlans,
  saveCustomTourDraft,
  upsertSavedTourPlan,
  type SavedTourPlanRecord,
  type CustomTourRouteMode,
  type HotelRestOption,
  type TourCategory,
  type TourStop,
} from "@/lib/tour-route";
import {
  searchPlacesWithKey,
  autocompletePlacesWithKey,
  getPlaceDetailsWithKey,
  getNearbyWithKey,
  computeRouteWithKey,
  computeEVRouteWithKey,
  computeTourRouteWithKey,
  computeCustomTourRouteWithKey,
  type RouteResult,
  type TourPlanResult,
} from "@/lib/places-direct";
import {
  searchPlaces,
  autocompletePlaces,
  getPlaceDetails,
  getNearby,
  getDefaultMapsKey,
  type PlaceLite,
  type PlaceSuggestion,
  type PlaceDetails,
  type NearbyGroup,
} from "@/lib/places.functions";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Namma Spot — Explore Bengaluru places, parking & street food" },
      {
        name: "description",
        content:
          "Search any place in and around Bengaluru to see ratings, reviews, nearby parking, street food stalls, shopping and must-see spots on one map.",
      },
      { property: "og:title", content: "Namma Spot — Explore Bengaluru places, parking & street food" },
      {
        property: "og:description",
        content:
          "Search any place in and around Bengaluru to see ratings, reviews, nearby parking, street food stalls, shopping and must-see spots on one map.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => <SubscriptionGate><Index /></SubscriptionGate>,
});

const BLR = { lat: 12.9716, lng: 77.5946 };

const GROUP_ICON: Record<string, typeof Car> = {
  parking: Car,
  streetfood: UtensilsCrossed,
  shopping: ShoppingBag,
  sights: Camera,
  stays: BedDouble,
  cafes: Coffee,
  evcar: Zap,
  evbike: Bike,
};

const RANGES: number[] = [5, 10, 25];

const EXPLICIT_NEAR_ME_RE = /\b(near\s*me|nearby|around\s*me|close\s*to\s*me|nearest|closest)\b/i;

function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function filterNearbyByRange(
  groups: NearbyGroup[],
  origin: { lat: number; lng: number },
  maxKm: number,
): NearbyGroup[] {
  return groups.map((group) => ({
    ...group,
    places: group.places
      .map((p) => ({ p, d: distanceKm(origin, p) }))
      .filter(({ d }) => d <= maxKm)
      .sort((a, b) => a.d - b.d)
      .map(({ p }) => p),
  }));
}

const CURRENT_LOCATION_ID = "__current_location__";

function buildCurrentLocationDetails(
  coords: { lat: number; lng: number },
  groups: NearbyGroup[],
): PlaceDetails {
  const allPlaces = groups.flatMap((g) => g.places);
  let nearestAddress = "";
  if (allPlaces.length) {
    const nearest = allPlaces.reduce((best, p) =>
      distanceKm(coords, p) < distanceKm(coords, best) ? p : best,
    );
    const parts = nearest.address
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    nearestAddress =
      parts.length >= 2 ? `Near ${parts.slice(-3).join(", ")}` : nearest.address;
  }
  const coordsText = `${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)}`;
  return {
    id: CURRENT_LOCATION_ID,
    name: "Your current location",
    address: nearestAddress || coordsText,
    lat: coords.lat,
    lng: coords.lng,
    primaryType: "Current location",
    mapsUri: `https://www.google.com/maps/search/?api=1&query=${coords.lat},${coords.lng}`,
    reviews: [],
    photos: [],
    parkingStatus: "unknown",
    parkingTypes: [],
    hours: [],
  };
}


async function searchPlacesPaginated({
  query,
  apiKey,
  origin,
  radiusKm,
  maxPages = 3,
}: {
  query: string;
  apiKey: string;
  origin?: { lat: number; lng: number } | null;
  radiusKm?: number;
  maxPages?: number;
}): Promise<PlaceLite[]> {
  const seen = new Set<string>();
  const collected: PlaceLite[] = [];
  let pageToken: string | undefined;

  const baseBody: Record<string, unknown> = {
    textQuery: query,
    pageSize: 20,
    languageCode: "en",
  };
  if (origin && radiusKm) {
    baseBody.locationBias = {
      circle: {
        center: { latitude: origin.lat, longitude: origin.lng },
        radius: Math.min(Math.max(radiusKm * 1000, 1000), 50000),
      },
    };
  }

  for (let page = 0; page < maxPages; page++) {
    const body = pageToken ? { ...baseBody, pageToken } : baseBody;
    const fetchPage = () =>
      fetch("https://places.googleapis.com/v1/places:searchText", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": apiKey,
          "X-Goog-FieldMask":
            "places.id,places.displayName,places.formattedAddress,places.location,places.rating,places.userRatingCount,places.primaryTypeDisplayName,nextPageToken",
        },
        body: JSON.stringify(body),
      });
    let res = await fetchPage();
    if (!res.ok && page > 0 && res.status === 400) {
      await new Promise((r) => setTimeout(r, 350));
      res = await fetchPage();
    }
    if (!res.ok) {
      if (page === 0) throw new Error(`places-search-${res.status}`);
      break;
    }
    const json = (await res.json()) as {
      places?: Array<{
        id?: string;
        displayName?: { text?: string };
        formattedAddress?: string;
        location?: { latitude?: number; longitude?: number };
        rating?: number;
        userRatingCount?: number;
        primaryTypeDisplayName?: { text?: string };
      }>;
      nextPageToken?: string;
    };

    for (const raw of json.places ?? []) {
      const id = raw.id;
      const lat = raw.location?.latitude;
      const lng = raw.location?.longitude;
      if (!id || lat == null || lng == null || seen.has(id)) continue;
      seen.add(id);
      collected.push({
        id,
        name: raw.displayName?.text ?? "Unnamed place",
        address: raw.formattedAddress ?? "",
        lat,
        lng,
        rating: raw.rating,
        ratingCount: raw.userRatingCount,
        primaryType: raw.primaryTypeDisplayName?.text,
      });
    }

    if (!json.nextPageToken) break;
    pageToken = json.nextPageToken;
  }

  return collected;
}

function buildGoogleMapsDirectionsUrl(
  destination: { lat: number; lng: number },
  waypoints: Array<{ lat: number; lng: number }> = [],
  origin?: { lat: number; lng: number },
) {
  const params = new URLSearchParams({
    api: "1",
    destination: `${destination.lat},${destination.lng}`,
    travelmode: "driving",
    dir_action: "navigate",
  });
  if (origin) {
    params.set("origin", `${origin.lat},${origin.lng}`);
  }
  if (waypoints.length > 0) {
    params.set(
      "waypoints",
      waypoints.map((w) => `${w.lat},${w.lng}`).join("|"),
    );
  }
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

type MapSnapshot = {
  query: string; results: PlaceLite[]; details: PlaceDetails | null; nearby: NearbyGroup[];
  center: typeof BLR; route: RouteResult | null; rangeKm: number; lastPlace: PlaceLite | null;
  sheet: "peek" | "half" | "full"; fullMap: boolean; depth: number;
};

function Stars({ rating }: { rating?: number }) {
  if (!rating) return null;
  return (
    <span className="inline-flex items-center gap-1 text-xs font-semibold text-gold-foreground">
      <Star className="size-3.5 fill-gold text-gold" />
      {rating.toFixed(1)}
    </span>
  );
}

function PlaceCard({ p, onClick }: { p: PlaceLite; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="min-w-[220px] max-w-[220px] shrink-0 rounded-xl border border-border bg-card p-3 text-left shadow-[var(--shadow-card)] transition hover:-translate-y-0.5 hover:border-primary/40"
    >
      <p className="line-clamp-2 text-sm font-semibold text-card-foreground">{p.name}</p>
      <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{p.address}</p>
      <div className="mt-2 flex items-center gap-2">
        <Stars rating={p.rating} />
        {p.ratingCount ? (
          <span className="text-[11px] text-muted-foreground">
            {p.ratingCount.toLocaleString("en-IN")} reviews
          </span>
        ) : null}
      </div>
      {p.primaryType ? (
        <Badge variant="secondary" className="mt-2 text-[10px]">
          {p.primaryType}
        </Badge>
      ) : null}
    </button>
  );
}

function Index() {
  const navigate = useNavigate();
  const { session, isAdmin, loading: authLoading } = useAuth();
  const {
    canSearch,
    isFreeTrialExpired,
    deviceMismatch,
    isLoading: searchAccessLoading,
    openPremiumSearchPopup,
  } = useSearchAccess();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PlaceLite[]>([]);
  const [showResults, setShowResults] = useState(false);
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const [activeSuggestionIndex, setActiveSuggestionIndex] = useState(-1);
  const [resultDistances, setResultDistances] = useState<Record<string, number>>({});
  const [nearMeMode, setNearMeMode] = useState(false);
  const [lastNearbyQuery, setLastNearbyQuery] = useState<string | null>(null);
  const [details, setDetails] = useState<PlaceDetails | null>(null);
  const [nearby, setNearby] = useState<NearbyGroup[]>([]);
  const [center, setCenter] = useState(BLR);
  const [error, setError] = useState<string | null>(null);
  const [userKey, setUserKeyState] = useState("");
  const [route, setRoute] = useState<RouteResult | null>(null);
  const [routeStops, setRouteStops] = useState<string[] | null>(null);
  const [routeWaypoints, setRouteWaypoints] = useState<Array<{ lat: number; lng: number }>>([]);
  const [planRouteOn, setPlanRouteOn] = useState(false);
  const [tourPlan, setTourPlan] = useState<TourPlanResult | null>(null);
  const [tourPanelOpen, setTourPanelOpen] = useState(false);
  const [tourCategories, setTourCategories] = useState<TourCategory[]>(["all"]);
  const [tourIncludeEV, setTourIncludeEV] = useState(false);
  const [tourAtDestination, setTourAtDestination] = useState(false);
  const [selectedTourHotels, setSelectedTourHotels] = useState<HotelRestOption[]>([]);
  const [routePlaces, setRoutePlaces] = useState<PlaceLite[]>([]);
  const [rangeKm, setRangeKm] = useState(5);
  const [lastPlace, setLastPlace] = useState<PlaceLite | null>(null);
  const [sheet, setSheet] = useState<"peek" | "half" | "full">("half");
  const [fullMap, setFullMap] = useState(false);
  const [satellite, setSatellite] = useState(false);
  const [favVersion, setFavVersion] = useState(0);
  const [saved, setSaved] = useState(false);
  const [depth, setDepth] = useState(0);
  const requestVersion = useRef(0);
  const searchVersion = useRef(0);
  const suggestionVersion = useRef(0);
  const suppressSuggestionsRef = useRef(false);
  const centerRef = useRef(center);
  centerRef.current = center;
  const snapshot = useRef<MapSnapshot | null>(null);
  const dragStart = useRef<{ y: number; snap: typeof sheet } | null>(null);
  const searchContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setSaved(details ? isFavorite(details.id) : false);
  }, [details, favVersion]);

  const SHEET_H: Record<"peek" | "half" | "full", string> = {
    peek: "16vh",
    half: "46vh",
    full: "85vh",
  };

  const endDrag = (endY: number) => {
    const start = dragStart.current;
    dragStart.current = null;
    if (!start) return;
    const dy = endY - start.y;
    const order: Array<"peek" | "half" | "full"> = ["peek", "half", "full"];
    let i = order.indexOf(start.snap);
    if (dy < -40) i = Math.min(i + 1, 2);
    else if (dy > 40) i = Math.max(i - 1, 0);
    setSheet(order[i]);
  };

  useEffect(() => setUserKeyState(activeUserKey()), []);

  const doSearch = useServerFn(searchPlaces);
  const doAutocomplete = useServerFn(autocompletePlaces);
  const doDetails = useServerFn(getPlaceDetails);
  const doNearby = useServerFn(getNearby);

  const searchMutation = useMutation({
    mutationFn: async ({
      q,
      version,
      range,
      forceNearMe,
    }: {
      q: string;
      version: number;
      range: number;
      forceNearMe: boolean;
    }) => {
      explorationSignal();
      const explicitNearMe = EXPLICIT_NEAR_ME_RE.test(q);
      const useNearby = forceNearMe || explicitNearMe;
      const browserKey =
        userKey ||
        ((import.meta.env.VITE_LOVABLE_CONNECTOR_GOOGLE_MAPS_BROWSER_KEY as string | undefined) ??
          "");

      if (useNearby && browserKey) {
        let origin = center;
        let usedCurrentLocation = false;
        try {
          origin = await getMyLocation();
          usedCurrentLocation = true;
        } catch {
          origin = center;
        }

        try {
          const allPlaces = await searchPlacesPaginated({
            query: q,
            apiKey: browserKey,
            origin,
            radiusKm: range,
            maxPages: 3,
          });
          const withDist = allPlaces
            .map((p) => ({ p, d: distanceKm(origin, p) }))
            .filter(({ d }) => d <= range)
            .sort((a, b) => a.d - b.d);
          return {
            data: withDist.map(({ p }) => p),
            distances: Object.fromEntries(
              withDist.map(({ p, d }) => [p.id, Math.round(d * 10) / 10]),
            ),
            origin,
            usedCurrentLocation,
            wasNearby: true,
            radiusKm: range,
            queryText: q,
            version,
          };
        } catch {
          const res = await searchPlacesWithLocation({
            query: q,
            apiKey: browserKey,
            fallbackCenter: center,
            radiusKm: range,
            strictRadius: true,
          });
          return {
            data: res.places as PlaceLite[],
            distances: Object.fromEntries(res.places.map((p) => [p.id, p.distanceKm])),
            origin: res.origin,
            usedCurrentLocation: res.usedCurrentLocation,
            wasNearby: true,
            radiusKm: res.radiusKm,
            queryText: q,
            version,
          };
        }
      }

      let data: PlaceLite[];
      if (browserKey) {
        try {
          data = await searchPlacesPaginated({
            query: q,
            apiKey: browserKey,
            origin: BLR,
            radiusKm: 50,
            maxPages: 3,
          });
        } catch {
          data = await (userKey ? searchPlacesWithKey(userKey, q) : doSearch({ data: { query: q } }));
        }
      } else {
        data = await doSearch({ data: { query: q } });
      }
      return {
        data,
        distances: {} as Record<string, number>,
        origin: null as { lat: number; lng: number } | null,
        usedCurrentLocation: false,
        wasNearby: false,
        radiusKm: range,
        queryText: q,
        version,
      };
    },
    onSuccess: ({ data, distances, origin, usedCurrentLocation, wasNearby, radiusKm, queryText, version }) => {
      if (version !== searchVersion.current) return;
      setResults(data);
      setShowResults(data.length > 0);
      setResultDistances(distances);
      if (wasNearby) {
        setLastNearbyQuery(queryText);
        setDetails(null);
        setNearby([]);
        setLastPlace(null);
        setRoute(null);
        setTourPlan(null);
        setTourPanelOpen(false);
        setRouteStops(null);
        setRouteWaypoints([]);
        if (origin) setCenter(origin);
        setSheet("peek");
      } else {
        setLastNearbyQuery(null);
      }

      if (!data.length) {
        setError(
          wasNearby
            ? `No matching places found within ${radiusKm} km${usedCurrentLocation ? " of your location" : ""}. Try 10 km or 25 km.`
            : "No places found. Try another name.",
        );
      } else if (wasNearby && !usedCurrentLocation) {
        setError("Location permission was unavailable—showing results near the current map area.");
      } else {
        setError(null);
      }
    },
    onError: (_, { version }) => {
      if (version === searchVersion.current) {
        setError("Could not search right now. Please try again.");
      }
    },
  });

  const selectMutation = useMutation({
    mutationFn: async ({ place, range, version }: { place: PlaceLite; range: number; version: number }) => {
      explorationSignal();
      const effectiveKey = userKey || activeUserKey();
      if (place.id === CURRENT_LOCATION_ID) {
        const rawNearby = effectiveKey
          ? await getNearbyWithKey(effectiveKey, place.lat, place.lng, range)
          : await doNearby({ data: { lat: place.lat, lng: place.lng, rangeKm: range } });
        const n = filterNearbyByRange(rawNearby, { lat: place.lat, lng: place.lng }, range);
        const d = buildCurrentLocationDetails({ lat: place.lat, lng: place.lng }, n);
        return { d, n, version };
      }
      const [d, rawNearby] = await Promise.all([
        effectiveKey
          ? getPlaceDetailsWithKey(effectiveKey, place.id)
          : doDetails({ data: { placeId: place.id } }),
        effectiveKey
          ? getNearbyWithKey(effectiveKey, place.lat, place.lng, range)
          : doNearby({ data: { lat: place.lat, lng: place.lng, rangeKm: range } }),
      ]);
      const n = filterNearbyByRange(rawNearby, { lat: d.lat, lng: d.lng }, range);
      return { d, n, version };
    },
    onSuccess: ({ d, n, version }) => {
      if (version !== requestVersion.current) return;
      setDetails(d);
      setNearby(n);
      setCenter({ lat: d.lat, lng: d.lng });
      setError(null);
    },
    onError: (_, { version }) => {
      if (version === requestVersion.current) setError("Could not load this place's details.");
    },
  });

  const selectByIdMutation = useMutation({
    mutationFn: async ({ placeId, range, version }: { placeId: string; range: number; version: number }) => {
      explorationSignal();
      const d = userKey
        ? await getPlaceDetailsWithKey(userKey, placeId)
        : await doDetails({ data: { placeId } });
      explorationSignal();
      const rawNearby = userKey
        ? await getNearbyWithKey(userKey, d.lat, d.lng, range)
        : await doNearby({ data: { lat: d.lat, lng: d.lng, rangeKm: range } });
      const n = filterNearbyByRange(rawNearby, { lat: d.lat, lng: d.lng }, range);
      return { d, n, version };
    },
    onSuccess: ({ d, n, version }) => {
      if (version !== requestVersion.current) return;
      setDetails(d);
      setNearby(n);
      setLastPlace(d);
      setCenter({ lat: d.lat, lng: d.lng });
      setError(null);
    },
    onError: (_, { version }) => {
      if (version === requestVersion.current) setError("Could not load details for that spot.");
    },
  });

  const getMyLocation = () =>
    new Promise<{ lat: number; lng: number }>((resolve, reject) => {
      if (!navigator.geolocation) return reject(new Error("no-geo"));
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
        () => reject(new Error("no-geo")),
        { enableHighAccuracy: true, timeout: 10000 },
      );
    });

  const routeError = (e: Error) =>
    setError(
      e.message === "no-key"
        ? getUserKey() && isMapsKeyRejected()
          ? "Your saved Google API key isn't working (check its billing in Google Cloud), so routing is unavailable."
          : "Routing is unavailable right now."
        : e.message === "no-geo"
          ? "Location permission is needed to build a route."
          : e.message === "no-ev-station"
            ? "No car charging station found within the selected range. Refresh nearby places or choose a larger range."
          : "Could not build a route right now.",
    );

  const routeMutation = useMutation({
    mutationFn: async (dest: { lat: number; lng: number }) => {
      explorationSignal();
      const key = userKey;
      if (!key) throw new Error("no-key");
      const origin = await getMyLocation();
      return computeRouteWithKey(key, origin, dest, "DRIVE");
    },
    onSuccess: (r) => {
      setRoute(r);
      setTourPlan(null);
      setRouteStops(null);
      setRouteWaypoints([]);
      setPlanRouteOn(false);
      setError(null);
    },
    onError: routeError,
  });

  const planRouteMutation = useMutation({
    mutationFn: async (dest: PlaceDetails) => {
      explorationSignal();
      const key = userKey;
      if (!key) throw new Error("no-key");
      const origin = await getMyLocation();
      const stops: Array<{ lat: number; lng: number }> = [];
      const labels: string[] = [];
      if (dest.parkingStatus !== "available") {
        const parking = nearby.find((g) => g.key === "parking")?.places ?? [];
        if (parking.length) {
          const nearest = parking.reduce((best, p) =>
            Math.hypot(p.lat - dest.lat, p.lng - dest.lng) <
            Math.hypot(best.lat - dest.lat, best.lng - dest.lng)
              ? p
              : best,
          );
          stops.push({ lat: nearest.lat, lng: nearest.lng });
          labels.push(`Parking: ${nearest.name}`);
        }
      }
      labels.push(`Visit: ${dest.name}`);
      const r = await computeRouteWithKey(key, origin, { lat: dest.lat, lng: dest.lng }, "DRIVE", stops);
      return { r, labels, stops };
    },
    onSuccess: ({ r, labels, stops }) => {
      setRoute(r);
      setTourPlan(null);
      setRouteStops(labels);
      setRouteWaypoints(stops);
      setPlanRouteOn(true);
      setError(null);
    },
    onError: routeError,
  });

  const evRouteMutation = useMutation({
    mutationFn: async (dest: PlaceDetails) => {
      explorationSignal();
      if (!userKey) throw new Error("no-key");
      const version = requestVersion.current;
      const stations = nearby.find((g) => g.key === "evcar")?.places ?? [];
      const origin = await getMyLocation();
      const r = await computeEVRouteWithKey(userKey, origin, dest, stations, rangeKm);
      explorationSignal();
      return { r, version, destinationName: dest.name };
    },
    onSuccess: ({ r, version, destinationName }) => {
      if (version !== requestVersion.current) return;
      setRoute(r);
      setTourPlan(null);
      const evStopsList =
        r.evStops && r.evStops.length > 0
          ? r.evStops
          : r.evStation
            ? [{ place: r.evStation }]
            : [];
      setRouteStops([
        ...evStopsList.map((stop) =>
          stop.checkpointKm
            ? `EV charging (${stop.checkpointKm} km): ${stop.place.name}`
            : `EV charging: ${stop.place.name}`,
        ),
        `Visit: ${destinationName}`,
      ]);
      setRouteWaypoints(
        evStopsList.map((stop) => ({ lat: stop.place.lat, lng: stop.place.lng })),
      );
      setPlanRouteOn(false);
      setError(null);
      setSheet("half");
    },
    onError: routeError,
  });

  const toggleTourCategory = (category: TourCategory) => {
    if (category === "all") {
      setTourCategories(["all"]);
      return;
    }
    setTourCategories((prev) => {
      const withoutAll = prev.filter((c) => c !== "all");
      if (withoutAll.includes(category)) {
        const next = withoutAll.filter((c) => c !== category);
        return next.length > 0 ? next : ["all"];
      }
      return [...withoutAll, category];
    });
  };

  const [savedTourPlans, setSavedTourPlans] = useState<SavedTourPlanRecord[]>(() =>
    listSavedTourPlans(),
  );
  const [savedTourNotice, setSavedTourNotice] = useState<string | null>(null);
  const [currentTourPlanSaved, setCurrentTourPlanSaved] = useState(false);

  useEffect(() => {
    setCurrentTourPlanSaved(false);
    setSavedTourNotice(null);
  }, [tourPlan, details?.id]);

  const handleSaveCurrentTourPlan = useCallback(() => {
    if (!details || !tourPlan) return;
    const isCustom = Boolean(tourPlan.isCustom);
    const mode: CustomTourRouteMode =
      tourPlan.routeMode ?? (tourAtDestination ? "at_destination" : "origin_to_destination");
    const stops = tourPlan.tourStops ?? [];
    const topPlaces = tourPlan.topPlaces ?? [];
    const record: SavedTourPlanRecord = {
      id: `${isCustom ? "custom" : "auto"}-${details.id}-${mode}-${stops.length}`,
      name: isCustom
        ? mode === "at_destination"
          ? `${details.name} — Custom Best Route`
          : `${details.name} — Custom Tour`
        : `${details.name} — Auto Tour`,
      kind: isCustom ? "custom" : "auto",
      savedAt: new Date().toISOString(),
      destination: details,
      origin: null,
      routeMode: mode,
      startAtDestination: mode === "at_destination",
      includeEV: Boolean(tourPlan.includeEV),
      optimizeOrder: true,
      selectedPlaces: topPlaces,
      plan: {
        distanceMeters: tourPlan.distanceMeters ?? 0,
        durationSeconds: tourPlan.durationSeconds ?? 0,
        distanceText: tourPlan.distanceText,
        durationText: tourPlan.durationText,
        polyline: tourPlan.polyline,
        fareEstimates: tourPlan.fareEstimates,
        tourStops: stops,
        topPlaces,
        evStations: tourPlan.evStations ?? [],
        evIntervalKm: tourPlan.evIntervalKm,
        includeEV: Boolean(tourPlan.includeEV),
        includeAtDestination: Boolean(tourPlan.includeAtDestination),
        destinationSpots: tourPlan.destinationSpots ?? [],
        isLongJourney: Boolean(tourPlan.isLongJourney),
        hotelOptions: tourPlan.hotelOptions ?? [],
        categories: tourPlan.categories ?? [],
        isCustom,
        routeMode: mode,
      },
    };
    setSavedTourPlans(upsertSavedTourPlan(record));
    setCurrentTourPlanSaved(true);
    setSavedTourNotice(`Saved "${record.name}" to Saved Tour Plans.`);
  }, [details, tourAtDestination, tourPlan]);

  const handleLoadSavedTourPlan = useCallback((item: SavedTourPlanRecord) => {
    const dest = item.destination;
    setDetails((prev) =>
      prev && prev.id === dest.id
        ? prev
        : {
            ...dest,
            reviews: [],
            photos: [],
            parkingStatus: "unknown",
            parkingTypes: [],
            hours: [],
          },
    );
    setCenter({ lat: dest.lat, lng: dest.lng });
    setRoute(item.plan);
    setTourPlan(item.plan);
    setTourIncludeEV(item.includeEV);
    setTourAtDestination(item.routeMode === "at_destination");
    setRouteStops([
      ...item.plan.tourStops.map((stop) =>
        stop.kind === "ev"
          ? `EV charge (${stop.checkpointKm} km): ${stop.place.name}`
          : `${item.kind === "custom" ? "Custom stop" : "Top place"} #${stop.rank}: ${stop.place.name}`,
      ),
      ...(item.routeMode === "origin_to_destination"
        ? [`Destination: ${dest.name}`]
        : []),
    ]);
    setRouteWaypoints(
      item.plan.tourStops.map((stop) => ({ lat: stop.place.lat, lng: stop.place.lng })),
    );
    setPlanRouteOn(false);
    setTourPanelOpen(true);
    setSavedTourNotice(`Loaded saved plan "${item.name}".`);
    setError(null);
    setSheet("half");
  }, []);

  const handleStartSavedTourPlan = useCallback((item: SavedTourPlanRecord) => {
    const stops = item.plan.tourStops.map((stop) => ({
      lat: stop.place.lat,
      lng: stop.place.lng,
    }));
    const isDestMode = item.routeMode === "at_destination" && stops.length > 0;
    const destCoord = isDestMode
      ? stops[stops.length - 1]
      : { lat: item.destination.lat, lng: item.destination.lng };
    const waypoints = isDestMode ? stops.slice(0, -1) : stops;
    const params = new URLSearchParams({
      api: "1",
      destination: `${destCoord.lat},${destCoord.lng}`,
      travelmode: "driving",
      dir_action: "navigate",
    });
    if (isDestMode && item.startAtDestination) {
      params.set("origin", `${item.destination.lat},${item.destination.lng}`);
    }
    if (waypoints.length > 0) {
      params.set(
        "waypoints",
        waypoints
          .slice(0, 20)
          .map((w) => `${w.lat},${w.lng}`)
          .join("|"),
      );
    }
    window.open(
      `https://www.google.com/maps/dir/?${params.toString()}`,
      "_blank",
      "noopener,noreferrer",
    );
  }, []);

  const handleDeleteSavedTourPlan = useCallback((id: string) => {
    setSavedTourPlans(deleteSavedTourPlan(id));
  }, []);

  const openCustomTourBuilder = useCallback(
    async (modeOverride?: CustomTourRouteMode) => {
      if (!details) return;
      const resolvedMode: CustomTourRouteMode =
        modeOverride ?? (tourAtDestination ? "at_destination" : "origin_to_destination");
      let currentOrigin: { lat: number; lng: number } | null = null;
      try {
        currentOrigin = await getMyLocation();
      } catch {
        currentOrigin = null;
      }
      saveCustomTourDraft({
        destination: details,
        origin: currentOrigin,
        includeEV: tourIncludeEV,
        includeAtDestination: tourAtDestination,
        routeMode: resolvedMode,
      });
      navigate({
        to: "/custom-tour",
        search: {
          destId: details.id,
          destName: details.name,
          destLat: String(details.lat),
          destLng: String(details.lng),
          destAddress: details.address ?? "",
          mode: resolvedMode,
          ev: tourIncludeEV ? "1" : "0",
        },
      });
    },
    [details, navigate, tourAtDestination, tourIncludeEV],
  );

  const hasCustomTourHandoffRef = useRef(false);
  useEffect(() => {
    const handoff = consumeCustomTourHandoff();
    if (!handoff) return;
    hasCustomTourHandoffRef.current = true;
    const dest = handoff.destination;
    setDetails((prev) =>
      prev && prev.id === dest.id
        ? prev
        : {
            ...dest,
            reviews: [],
            photos: [],
            parkingStatus: "unknown",
            parkingTypes: [],
            hours: [],
          },
    );
    setCenter({ lat: dest.lat, lng: dest.lng });
    setRoute(handoff.plan);
    setTourPlan(handoff.plan);
    setSelectedTourHotels([]);
    setTourIncludeEV(handoff.includeEV);
    setTourAtDestination(handoff.routeMode === "at_destination");
    setRouteStops([
      ...handoff.plan.tourStops.map((stop) =>
        stop.kind === "ev"
          ? `EV charge (${stop.checkpointKm} km): ${stop.place.name}`
          : `Custom stop #${stop.rank}: ${stop.place.name}`,
      ),
      ...(handoff.routeMode === "origin_to_destination"
        ? [`Destination: ${dest.name}`]
        : []),
    ]);
    setRouteWaypoints(
      handoff.plan.tourStops.map((stop) => ({ lat: stop.place.lat, lng: stop.place.lng })),
    );
    setPlanRouteOn(false);
    setSavedTourPlans(listSavedTourPlans());
    setTourPanelOpen(true);
    setError(null);
    setSheet("half");
  }, []);

  const planTourMutation = useMutation({
    mutationFn: async ({
      dest,
      categories,
      includeEV,
      includeAtDestination,
    }: {
      dest: PlaceDetails;
      categories: TourCategory[];
      includeEV: boolean;
      includeAtDestination: boolean;
    }) => {
      explorationSignal();
      const key = userKey || (await getDefaultMapsKey().catch(() => ""));
      if (!key) throw new Error("no-key");
      const version = requestVersion.current;
      const origin = await getMyLocation();
      const plan = await computeTourRouteWithKey(key, origin, dest, {
        topPlaceCount: 5,
        evIntervalKm: 150,
        categories,
        includeEV,
        includeAtDestination,
      });
      explorationSignal();
      return { plan, version, destinationName: dest.name };
    },
    onSuccess: ({ plan, version, destinationName }) => {
      if (version !== requestVersion.current) return;
      setRoute(plan);
      setTourPlan(plan);
      setSelectedTourHotels([]);
      setRouteStops([
        ...plan.tourStops.map((stop) =>
          stop.kind === "ev"
            ? `EV charge (${stop.checkpointKm} km): ${stop.place.name}`
            : `Top place #${stop.rank}: ${stop.place.name}`,
        ),
        `Destination: ${destinationName}`,
      ]);
      setRouteWaypoints(
        plan.tourStops.map((stop) => ({ lat: stop.place.lat, lng: stop.place.lng })),
      );
      setPlanRouteOn(false);
      setTourPanelOpen(true);
      setError(null);
      setSheet("full");
    },
    onError: routeError,
  });

  const closeSuggestions = useCallback(() => {
    ++suggestionVersion.current;
    setShowSuggestions(false);
    setSuggestionsLoading(false);
    setActiveSuggestionIndex(-1);
  }, []);

  const closeSearchResults = useCallback(() => {
    ++searchVersion.current;
    searchMutation.reset();
    closeSuggestions();
    setSuggestions([]);
    setShowResults(false);
    setResults([]);
    setResultDistances({});
    setLastNearbyQuery(null);
    if (typeof document !== "undefined" && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }, [searchMutation.reset, closeSuggestions]);

  useEffect(() => {
    if (!showResults && !showSuggestions) return;
    const onPointerDown = (e: PointerEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        closeSearchResults();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeSearchResults();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [showResults, showSuggestions, closeSearchResults]);

  useEffect(() => {
    const trimmed = query.trim();
    if (suppressSuggestionsRef.current) return;
    if (trimmed.length < 3) {
      ++suggestionVersion.current;
      setSuggestions([]);
      setShowSuggestions(false);
      setSuggestionsLoading(false);
      setActiveSuggestionIndex(-1);
      return;
    }
    if (!session || !canSearch) {
      setSuggestions([]);
      setShowSuggestions(false);
      setSuggestionsLoading(false);
      return;
    }
    const version = ++suggestionVersion.current;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSuggestionsLoading(true);
      setShowSuggestions(true);
      try {
        const currentCenter = centerRef.current;
        const browserKey =
          userKey ||
          ((import.meta.env.VITE_LOVABLE_CONNECTOR_GOOGLE_MAPS_BROWSER_KEY as string | undefined) ??
            "");
        const items = browserKey
          ? await autocompletePlacesWithKey(browserKey, trimmed, currentCenter, controller.signal)
          : await doAutocomplete({
              data: { query: trimmed, lat: currentCenter.lat, lng: currentCenter.lng },
            });
        if (version !== suggestionVersion.current || controller.signal.aborted) return;
        setSuggestions(items);
        setShowSuggestions(items.length > 0);
        setActiveSuggestionIndex(-1);
      } catch {
        if (version !== suggestionVersion.current || controller.signal.aborted) return;
        setSuggestions([]);
        setShowSuggestions(false);
      } finally {
        if (version === suggestionVersion.current) {
          setSuggestionsLoading(false);
        }
      }
    }, 250);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, userKey, doAutocomplete, session, canSearch]);

  const clearSelection = useCallback(() => {
    ++requestVersion.current;
    selectMutation.reset();
    selectByIdMutation.reset();
    closeSearchResults();
    setDetails(null);
    setNearby([]);
    setLastPlace(null);
    setRoute(null);
    setRouteStops(null);
    setRouteWaypoints([]);
    setPlanRouteOn(false);
    setTourPlan(null);
    setSelectedTourHotels([]);
    setTourPanelOpen(false);
    setError(null);
    setSheet("peek");
  }, [closeSearchResults, selectMutation.reset, selectByIdMutation.reset]);

  const addToRoute = (p: PlaceLite) => {
    setRoutePlaces((list) => (list.some((x) => x.id === p.id) ? list : [...list, p]));
    closeSearchResults();
  };

  const removeFromRoute = (id: string) => {
    setRoutePlaces((list) => list.filter((x) => x.id !== id));
  };

  const fullRouteMutation = useMutation({
    mutationFn: async (places: PlaceLite[]) => {
      explorationSignal();
      const key = userKey;
      if (!key) throw new Error("no-key");
      if (!places.length) throw new Error("no-stops");
      const origin = await getMyLocation();
      const destination = places[places.length - 1];
      const intermediates = places.slice(0, -1).map((p) => ({ lat: p.lat, lng: p.lng }));
      const r = await computeRouteWithKey(
        key,
        origin,
        { lat: destination.lat, lng: destination.lng },
        "DRIVE",
        intermediates,
      );
      return { r, labels: places.map((p, i) => `Stop ${i + 1}: ${p.name}`), intermediates };
    },
    onSuccess: ({ r, labels, intermediates }) => {
      setRoute(r);
      setTourPlan(null);
      setRouteStops(labels);
      setRouteWaypoints(intermediates);
      setPlanRouteOn(false);
      setError(null);
      setSheet("half");
    },
    onError: routeError,
  });

  const openGoogleMapsDirections = useCallback(
    (
      destination: { lat: number; lng: number },
      waypoints: Array<{ lat: number; lng: number }> = [],
      origin?: { lat: number; lng: number },
    ) => {
      closeSearchResults();
      const url = buildGoogleMapsDirectionsUrl(destination, waypoints, origin);
      window.open(url, "_blank", "noopener,noreferrer");
    },
    [closeSearchResults],
  );

  useEffect(() => {
    if (isFreeTrialExpired) {
      clearSelection();
    }
  }, [isFreeTrialExpired, clearSelection]);

  const requireSearchAccess = useCallback(
    (placeId?: string) => {
      if (!session) {
        void navigate({
          to: "/auth",
          search: placeId ? { returnTo: "/", place: placeId } : { returnTo: "/" },
        });
        return false;
      }
      if (!canSearch) {
        if (deviceMismatch) {
          setError(
            "Location and place search is disabled on this device. Use your registered payment device.",
          );
        } else {
          setError("Your free search period has ended. Subscribe for premium search to continue.");
          openPremiumSearchPopup();
        }
        return false;
      }
      return true;
    },
    [session, canSearch, deviceMismatch, openPremiumSearchPopup, navigate],
  );

  const runSearch = (q: string, overrideRange?: number, overrideNearMe?: boolean) => {
    const value = q.trim();
    if (!value) return;
    if (!requireSearchAccess()) return;
    suppressSuggestionsRef.current = true;
    closeSuggestions();
    setSuggestions([]);
    setQuery(value);
    setShowResults(false);
    setResults([]);
    setResultDistances({});
    searchMutation.mutate({
      q: value,
      version: ++searchVersion.current,
      range: overrideRange ?? rangeKm,
      forceNearMe: overrideNearMe ?? nearMeMode,
    });
  };

  const pushPlace = (id: string) => {
    if (snapshot.current) window.history.replaceState({ ...window.history.state, nammaSpot: snapshot.current }, "");
    const url = new URL(window.location.href);
    url.searchParams.set("place", id);
    window.history.pushState({ ...window.history.state, nammaSpot: null }, "", url);
    setDepth(d => d + 1);
    ++searchVersion.current;
    searchMutation.reset();
  };

  const select = useCallback(
    (p: PlaceLite) => {
      if (!requireSearchAccess(p.id)) return;
      pushPlace(p.id);
      setNearMeMode(false);
      closeSearchResults();
      setDetails(null);
      setNearby([]);
      setRoute(null);
      setRouteStops(null);
      setRouteWaypoints([]);
      setPlanRouteOn(false);
      setLastPlace(p);
      setCenter({ lat: p.lat, lng: p.lng });
      setSheet("half");
      setFullMap(false);
      selectMutation.mutate({ place: p, range: rangeKm, version: ++requestVersion.current });
    },
    [requireSearchAccess, selectMutation, rangeKm, closeSearchResults],
  );

  const selectById = useCallback(
    (placeId: string) => {
      if (!requireSearchAccess(placeId)) return;
      pushPlace(placeId);
      setNearMeMode(false);
      closeSearchResults();
      setDetails(null);
      setNearby([]);
      setRoute(null);
      setRouteStops(null);
      setRouteWaypoints([]);
      setPlanRouteOn(false);
      setSheet("half");
      setFullMap(false);
      selectByIdMutation.mutate({ placeId, range: rangeKm, version: ++requestVersion.current });
    },
    [requireSearchAccess, selectByIdMutation, rangeKm, closeSearchResults],
  );

  const handleSelectSuggestion = useCallback(
    (suggestion: PlaceSuggestion) => {
      suppressSuggestionsRef.current = true;
      setQuery(suggestion.mainText);
      closeSuggestions();
      setSuggestions([]);
      selectById(suggestion.placeId);
    },
    [closeSuggestions, selectById],
  );

  const loadCurrentLocation = useCallback(
    async (range: number, silent = false) => {
      try {
        const loc = await getMyLocation();
        const version = ++requestVersion.current;
        const currentPlace: PlaceLite = {
          id: CURRENT_LOCATION_ID,
          name: "Your current location",
          address: `${loc.lat.toFixed(4)}, ${loc.lng.toFixed(4)}`,
          lat: loc.lat,
          lng: loc.lng,
        };
        setNearMeMode(false);
        setRoute(null);
        setRouteStops(null);
        setRouteWaypoints([]);
        setPlanRouteOn(false);
        setLastPlace(currentPlace);
        setCenter(loc);
        setSheet("half");
        setFullMap(false);
        selectMutation.mutate({ place: currentPlace, range, version });
      } catch {
        if (!silent) {
          setError("Location permission is needed to load nearby places around you.");
        }
      }
    },
    [selectMutation],
  );

  // Open a shared link like /?place=<id> straight into that place's details.
  // Otherwise keep the home screen visible and silently center the map on current location.
  const openedShared = useRef(false);
  useEffect(() => {
    if (openedShared.current || authLoading || searchAccessLoading) return;
    openedShared.current = true;
    const id = new URLSearchParams(window.location.search).get("place");
    if (id) {
      selectById(id);
      return;
    }
    if (hasCustomTourHandoffRef.current) return;
    void getMyLocation()
      .then((loc) => setCenter(loc))
      .catch(() => {});
  }, [authLoading, searchAccessLoading, selectById]);

  const changeRange = (km: number) => {
    if (session && !canSearch) {
      requireSearchAccess();
      return;
    }
    setRangeKm(km);
    const activePlace = details ?? lastPlace;
    if (activePlace) {
      setNearby([]);
      selectMutation.mutate({ place: activePlace, range: km, version: ++requestVersion.current });
    } else if (lastNearbyQuery) {
      runSearch(lastNearbyQuery, km, true);
    }
  };

  useEffect(() => {
    snapshot.current = { query, results, details, nearby, center, route, rangeKm, lastPlace, sheet, fullMap, depth };
    window.history.replaceState({ ...window.history.state, nammaSpot: snapshot.current }, "");
  }, [query, results, details, nearby, center, route, rangeKm, lastPlace, sheet, fullMap, depth]);

  useEffect(() => {
    const restore = (event: PopStateEvent) => {
      if (isFreeTrialExpired) {
        clearSelection();
        openPremiumSearchPopup();
        return;
      }
      const previous = event.state?.nammaSpot as MapSnapshot | undefined;
      if (!previous) return;
      ++requestVersion.current; ++searchVersion.current;
      selectMutation.reset(); selectByIdMutation.reset(); searchMutation.reset(); routeMutation.reset();
      setQuery(previous.query); setResults(previous.results); setShowResults(previous.results.length > 0); setDetails(previous.details); setNearby(previous.nearby);
      setCenter(previous.center); setRoute(previous.route); setTourPlan(null); setTourPanelOpen(false); setRouteStops(null); setRouteWaypoints([]); setPlanRouteOn(false); setRangeKm(previous.rangeKm); setLastPlace(previous.lastPlace);
      setSheet(previous.sheet); setFullMap(previous.fullMap); setDepth(previous.depth); setError(null);
    };
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, [isFreeTrialExpired, clearSelection, openPremiumSearchPopup, selectMutation.reset, selectByIdMutation.reset, searchMutation.reset, routeMutation.reset]);

  const searchMarkers: MapMarker[] =
    !details && results.length > 0
      ? results.map((p) => ({ ...p, kind: inferMarkerKind(query) }))
      : [];
  const nearbyMarkers: MapMarker[] = nearby
    .flatMap((g) => g.places.map((p) => ({ ...p, kind: g.key })))
    .slice(0, 40);
  const baseMarkers = nearbyMarkers.length > 0 ? nearbyMarkers : searchMarkers;
  const toggleTourHotel = (hotel: HotelRestOption) => {
    setSelectedTourHotels((prev) => {
      const exists = prev.some((h) => h.place.id === hotel.place.id);
      const next = exists
        ? prev.filter((h) => h.place.id !== hotel.place.id)
        : [...prev, hotel].sort((a, b) => a.distanceAlongKm - b.distanceAlongKm);
      if (tourPlan) {
        const merged: TourStop[] = [
          ...tourPlan.tourStops,
          ...next.map((h) => ({
            kind: "hotel" as const,
            place: h.place,
            distanceAlongKm: h.distanceAlongKm,
          })),
        ].sort((a, b) => a.distanceAlongKm - b.distanceAlongKm);
        setRouteWaypoints(
          merged.map((stop) => ({ lat: stop.place.lat, lng: stop.place.lng })),
        );
      }
      return next;
    });
  };

  const combinedTourStops: TourStop[] = tourPlan
    ? [
        ...tourPlan.tourStops,
        ...selectedTourHotels.map((h) => ({
          kind: "hotel" as const,
          place: h.place,
          distanceAlongKm: h.distanceAlongKm,
        })),
      ].sort((a, b) => a.distanceAlongKm - b.distanceAlongKm)
    : [];

  const tourMarkers: MapMarker[] = tourPlan
    ? [
        ...combinedTourStops.map((stop) => ({
          ...stop.place,
          kind: (stop.kind === "ev" ? "evcar" : "tourstop") as MapMarker["kind"],
          markerLabel:
            stop.kind === "place" && stop.rank
              ? String(stop.rank)
              : stop.kind === "hotel"
                ? "H"
                : undefined,
        })),
        ...tourPlan.destinationSpots.map((spot) => ({
          ...spot.place,
          kind: "tourstop" as MapMarker["kind"],
          markerLabel: `D${spot.rank}`,
        })),
      ]
    : [];
  const tourMarkerIds = new Set(tourMarkers.map((m) => m.id));
  const routeEvStations = route?.evStations?.length
    ? route.evStations
    : route?.evStation
      ? [route.evStation]
      : [];
  const routeEvIds = new Set(routeEvStations.map((s) => s.id));
  const markers: MapMarker[] = tourMarkers.length
    ? [...tourMarkers, ...baseMarkers.filter((p) => !tourMarkerIds.has(p.id))]
    : routeEvStations.length
      ? [
          ...routeEvStations.map((s) => ({ ...s, kind: "evcar" as const })),
          ...baseMarkers.filter((p) => !routeEvIds.has(p.id)),
        ]
      : baseMarkers;

  const routePanel = route ? (
    <div className="mt-3 rounded-lg border border-border bg-secondary/60 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold">
            {tourPlan
              ? "My Tour Plan"
              : route.evStation
                ? "Route with EV charging"
                : "Travel options"}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {tourPlan
              ? tourPlan.includeEV
                ? `Top ${tourPlan.topPlaces.length} rated spots along path · ${tourPlan.evStations.length} EV ${tourPlan.evStations.length === 1 ? "station" : "stations"} (every ${tourPlan.evIntervalKm} km)`
                : `Top ${tourPlan.topPlaces.length} rated spots along path`
              : route.evIntervalKm && route.evStations?.length
                ? `From your current location · ${route.evStations.length} EV ${route.evStations.length === 1 ? "station" : "stations"} (every ${route.evIntervalKm} km)`
                : "From your current location"}
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs font-medium text-foreground">
          <span className="inline-flex items-center gap-1">
            <RouteIcon className="size-3.5 text-primary" /> {route.distanceText}
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock3 className="size-3.5 text-primary" /> {route.durationText}
          </span>
        </div>
      </div>
      {tourPlan ? (
        <ol className="mt-2.5 space-y-1.5 text-xs">
          <li className="flex items-center gap-2 text-muted-foreground">
            <span className="inline-flex size-4 shrink-0 items-center justify-center rounded-full bg-primary/15 text-[10px] font-bold text-primary">
              S
            </span>
            <span>Start: Your current location</span>
          </li>
          {tourPlan.tourStops.map((stop) => (
            <li key={`${stop.kind}-${stop.place.id}`} className="flex items-center gap-2">
              {stop.kind === "ev" ? (
                <span className="inline-flex size-4 shrink-0 items-center justify-center rounded-full bg-green-600 text-[10px] font-bold text-white">
                  ⚡
                </span>
              ) : (
                <span className="inline-flex size-4 shrink-0 items-center justify-center rounded-full bg-sky-600 text-[10px] font-bold text-white">
                  {stop.rank}
                </span>
              )}
              <button
                type="button"
                onClick={() => select(stop.place)}
                className="min-w-0 flex-1 truncate text-left font-medium text-foreground hover:text-primary hover:underline"
              >
                {stop.place.name}
              </button>
              <span className="shrink-0 text-[11px] text-muted-foreground">
                {stop.kind === "ev"
                  ? `EV · ${stop.checkpointKm} km`
                  : `${stop.distanceAlongKm} km`}
              </span>
              {stop.place.rating ? <Stars rating={stop.place.rating} /> : null}
            </li>
          ))}
          {details ? (
            <li className="flex items-center gap-2 font-medium text-foreground">
              <span className="inline-flex size-4 shrink-0 items-center justify-center rounded-full bg-orange-700 text-[10px] font-bold text-white">
                D
              </span>
              <span className="truncate">Destination: {details.name}</span>
            </li>
          ) : null}
        </ol>
      ) : routeStops?.length ? (
        <ol className="mt-2 space-y-1 text-xs text-muted-foreground">
          <li className="flex items-center gap-1.5">
            <span className="inline-block size-1.5 rounded-full bg-primary" /> Start: your location
          </li>
          {routeStops.map((stop, i) => (
            <li key={i} className="flex items-center gap-1.5">
              <span className="inline-block size-1.5 rounded-full bg-primary" /> {stop}
            </li>
          ))}
        </ol>
      ) : null}
      {tourPlan && tourPlan.includeEV && tourPlan.evStations.length === 0 ? (
        <p className="mt-2 text-xs text-muted-foreground">
          Route is under {tourPlan.evIntervalKm} km — no {tourPlan.evIntervalKm} km EV charging stop needed.
        </p>
      ) : null}
      {tourPlan && tourPlan.includeEV && tourPlan.evStations.length > 0 ? (
        <p className="mt-2 text-xs text-muted-foreground">
          EV charging stations are added every {tourPlan.evIntervalKm} km along your route. Driving time excludes sightseeing and charging stops.
        </p>
      ) : null}
      {route.evStation ? (
        <p className="mt-2 text-xs text-muted-foreground">
          {route.evIntervalKm && route.evStations?.length
            ? `EV charging stations are added every ${route.evIntervalKm} km for trips over 120 km. Total driving time includes charging detours, not charging or waiting time. Confirm connector compatibility and station availability before travelling.`
            : "Total driving time includes the charging detour, not charging or waiting time. Confirm connector compatibility and station availability before travelling."}
        </p>
      ) : null}
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {route.fareEstimates.map((fare) => (
          <div key={fare.type} className="rounded-md border border-border bg-card px-3 py-2">
            <p className="text-xs text-muted-foreground">{fare.type}</p>
            <p className="mt-1 flex items-center gap-0.5 text-sm font-semibold">
              <IndianRupee className="size-3.5 text-primary" aria-hidden="true" />
              <span className="sr-only">Estimated fare:</span>
              {fare.estimateText.replace("₹", "").replace("–₹", "–")}
            </p>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
        Estimated fares only. Actual prices may vary with demand, waiting, tolls, and provider pricing.
      </p>
    </div>
  ) : null;

  const tourCategoryLabels = (categories: TourCategory[]) =>
    categories
      .map((key) => TOUR_CATEGORY_OPTIONS.find((o) => o.key === key)?.label ?? key)
      .join(", ");

  const savedTourPlansCard =
    savedTourPlans.length > 0 ? (
      <div className="mt-4 rounded-xl border border-border bg-card p-3.5">
        <div className="flex items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
            <Bookmark className="size-4 text-primary" />
            Saved Tour Plans ({savedTourPlans.length})
          </p>
          <span className="text-[11px] text-muted-foreground">Pull anytime to start</span>
        </div>
        <ul className="mt-2.5 space-y-2">
          {savedTourPlans.map((item) => (
            <li
              key={`saved-plan-${item.id}`}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background p-2.5"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <p className="truncate text-xs font-semibold text-foreground">{item.name}</p>
                  <Badge
                    variant={item.kind === "custom" ? "default" : "secondary"}
                    className="text-[10px]"
                  >
                    {item.kind === "custom" ? "Custom" : "Auto"}
                  </Badge>
                </div>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {item.plan.distanceText} · {item.plan.durationText} · {item.plan.tourStops.length}{" "}
                  {item.plan.tourStops.length === 1 ? "stop" : "stops"}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 px-2 text-xs"
                  onClick={() => handleLoadSavedTourPlan(item)}
                >
                  Load
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="default"
                  className="h-7 gap-1 px-2 text-xs"
                  onClick={() => handleStartSavedTourPlan(item)}
                >
                  <Play className="size-3" />
                  Start
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 px-1.5 text-muted-foreground hover:text-destructive"
                  aria-label={`Delete ${item.name}`}
                  onClick={() => handleDeleteSavedTourPlan(item.id)}
                >
                  <Trash2 className="size-3.5" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </div>
    ) : null;

  const tourPlannerPanel = details ? (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
        <div className="min-w-0">
          <button
            type="button"
            onClick={() => setTourPanelOpen(false)}
            className="mb-1 inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" />
            Back to {details.name}
          </button>
          <h2 className="flex items-center gap-2 text-lg font-semibold leading-tight">
            <Compass className="size-5 text-primary" />
            Plan my tour
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            From your current location to {details.name}
          </p>
        </div>
        {tourPlan ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant={currentTourPlanSaved ? "secondary" : "outline"}
              className="gap-1.5"
              onClick={handleSaveCurrentTourPlan}
            >
              {currentTourPlanSaved ? (
                <>
                  <CircleCheck className="size-4 text-emerald-600" />
                  Saved
                </>
              ) : (
                <>
                  <BookmarkCheck className="size-4 text-primary" />
                  Save plan
                </>
              )}
            </Button>
            <Button
              size="sm"
              variant="default"
              className="gap-1.5"
              onClick={() =>
              tourPlan?.routeMode === "at_destination" && combinedTourStops.length > 0
                ? openGoogleMapsDirections(
                    {
                      lat: combinedTourStops[combinedTourStops.length - 1].place.lat,
                      lng: combinedTourStops[combinedTourStops.length - 1].place.lng,
                    },
                    combinedTourStops.slice(0, -1).map((stop) => ({
                      lat: stop.place.lat,
                      lng: stop.place.lng,
                    })),
                    { lat: details.lat, lng: details.lng },
                  )
                : openGoogleMapsDirections(
                    { lat: details.lat, lng: details.lng },
                    combinedTourStops.map((stop) => ({
                      lat: stop.place.lat,
                      lng: stop.place.lng,
                    })),
                  )
            }
          >
            <Play className="size-4" />
            Start
          </Button>
          </div>
        ) : null}
      </div>

      {savedTourNotice ? (
        <p className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-400">
          {savedTourNotice}
        </p>
      ) : null}

      <div className="rounded-xl border border-border bg-background p-3.5">
        <p className="text-sm font-semibold">What would you like to include along the way?</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Select one or more categories for the top 5 rated spots between your location and{" "}
          {details.name}. Add EV stations for a charger every 150 km, or At destination for top-rated sightseeing and must-visit places there.
        </p>

        <div className="mt-3 flex flex-wrap gap-2">
          {TOUR_CATEGORY_OPTIONS.filter((opt) => opt.key !== "all").map((opt) => {
            const active = tourCategories.includes(opt.key);
            return (
              <Button
                key={opt.key}
                type="button"
                size="sm"
                variant={active ? "default" : "outline"}
                aria-pressed={active}
                onClick={() => toggleTourCategory(opt.key)}
              >
                {opt.label}
              </Button>
            );
          })}
          <Button
            type="button"
            size="sm"
            variant={tourIncludeEV ? "default" : "outline"}
            className="gap-1.5"
            aria-pressed={tourIncludeEV}
            onClick={() => setTourIncludeEV((v) => !v)}
          >
            <Zap className="size-4" />
            With EV stations
          </Button>
          <Button
            type="button"
            size="sm"
            variant={tourAtDestination ? "default" : "outline"}
            className="gap-1.5"
            aria-pressed={tourAtDestination}
            onClick={() => setTourAtDestination((v) => !v)}
          >
            <MapPin className="size-4" />
            At destination
          </Button>
          <Button
            type="button"
            size="sm"
            variant={tourCategories.includes("all") ? "default" : "outline"}
            aria-pressed={tourCategories.includes("all")}
            onClick={() => toggleTourCategory("all")}
          >
            All
          </Button>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
          <p className="text-xs text-muted-foreground">
            Selected: <span className="font-medium text-foreground">{tourCategoryLabels(tourCategories)}</span>
            {tourIncludeEV ? " · EV station every 150 km" : ""}
            {tourAtDestination ? " · Top sights at destination" : ""}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="gap-1.5 border-primary/50 text-primary hover:bg-primary/10"
              onClick={() => void openCustomTourBuilder()}
            >
              <SlidersHorizontal className="size-4" />
              Customise my plan
            </Button>
            <Button
              type="button"
              size="sm"
              variant="default"
              className="gap-1.5"
              disabled={planTourMutation.isPending}
              onClick={() => {
                closeSearchResults();
                planTourMutation.mutate({
                  dest: details,
                  categories: tourCategories,
                  includeEV: tourIncludeEV,
                  includeAtDestination: tourAtDestination,
                });
              }}
            >
              {planTourMutation.isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Compass className="size-4" />
              )}
              {planTourMutation.isPending ? "Finding top 5 spots…" : "Find tour spots"}
            </Button>
          </div>
        </div>
      </div>

      {planTourMutation.isPending ? (
        <div className="flex items-center gap-2 rounded-xl border border-border bg-secondary/40 p-4 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin text-primary" />
          Searching top 5 rated spots{tourIncludeEV ? ", EV stations every 150 km" : ""}{tourAtDestination ? ", and top must-visit places at destination" : ""}…
        </div>
      ) : null}

      {tourPlan ? (
        <div className="rounded-xl border border-border bg-secondary/50 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-base font-semibold">
                {tourPlan.isCustom
                  ? tourPlan.routeMode === "at_destination"
                    ? `Your Custom Best Route at ${details.name}`
                    : "Your Custom Tour Plan"
                  : "Your Tour Route Results"}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {tourCategoryLabels(tourPlan.categories)} · Top {tourPlan.topPlaces.length} rated{" "}
                {tourPlan.topPlaces.length === 1 ? "spot" : "spots"}
                {tourPlan.includeEV
                  ? ` · ${tourPlan.evStations.length} EV ${tourPlan.evStations.length === 1 ? "station" : "stations"} (every ${tourPlan.evIntervalKm} km)`
                  : ""}
                {tourPlan.includeAtDestination
                  ? ` · ${tourPlan.destinationSpots.length} top ${tourPlan.destinationSpots.length === 1 ? "place" : "places"} at destination`
                  : ""}
                {selectedTourHotels.length > 0
                  ? ` · ${selectedTourHotels.length} rest ${selectedTourHotels.length === 1 ? "hotel" : "hotels"}`
                  : ""}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-3 text-xs font-medium text-foreground">
                <span className="inline-flex items-center gap-1">
                  <RouteIcon className="size-3.5 text-primary" /> {tourPlan.distanceText}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Clock3 className="size-3.5 text-primary" /> {tourPlan.durationText}
                </span>
              </div>
              <Button
                size="sm"
                variant="default"
                className="gap-1.5"
                onClick={() =>
                  tourPlan?.routeMode === "at_destination" && combinedTourStops.length > 0
                    ? openGoogleMapsDirections(
                        {
                          lat: combinedTourStops[combinedTourStops.length - 1].place.lat,
                          lng: combinedTourStops[combinedTourStops.length - 1].place.lng,
                        },
                        combinedTourStops.slice(0, -1).map((stop) => ({
                          lat: stop.place.lat,
                          lng: stop.place.lng,
                        })),
                        { lat: details.lat, lng: details.lng },
                      )
                    : openGoogleMapsDirections(
                        { lat: details.lat, lng: details.lng },
                        combinedTourStops.map((stop) => ({
                          lat: stop.place.lat,
                          lng: stop.place.lng,
                        })),
                      )
                }
              >
                <Play className="size-4" />
                Start
              </Button>
            </div>
          </div>


          {tourPlan.isLongJourney ? (
            <div className="mt-3 rounded-lg border border-indigo-500/30 bg-indigo-500/5 p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                    <Clock3 className="size-4 text-indigo-600" />
                    Long journey ({tourPlan.durationText}) — Add a hotel on the way to rest
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Your journey is over 10 hours. Add a rest-stop hotel along the route to split your drive, then use{" "}
                    <span className="font-medium text-foreground">Start after rest</span> to resume from the hotel.
                  </p>
                </div>
                {selectedTourHotels.length > 0 ? (
                  <Badge variant="default" className="text-[11px]">
                    {selectedTourHotels.length} hotel{selectedTourHotels.length === 1 ? "" : "s"} added
                  </Badge>
                ) : null}
              </div>

              {tourPlan.hotelOptions.length > 0 ? (
                <ul className="mt-2.5 space-y-2">
                  {tourPlan.hotelOptions.map((hotel) => {
                    const isAdded = selectedTourHotels.some(
                      (h) => h.place.id === hotel.place.id,
                    );
                    return (
                      <li
                        key={`hotel-opt-${hotel.place.id}`}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card p-2.5"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-foreground">
                            {hotel.place.name}
                          </p>
                          <p className="mt-0.5 truncate text-xs text-muted-foreground">
                            ~{hotel.distanceAlongKm} km along route (~{hotel.approxHoursFromStart} hrs in)
                            {hotel.place.address ? ` · ${hotel.place.address}` : ""}
                          </p>
                          <div className="mt-1 flex items-center gap-2">
                            <Stars rating={hotel.place.rating} />
                            {hotel.place.ratingCount ? (
                              <span className="text-[11px] text-muted-foreground">
                                {hotel.place.ratingCount.toLocaleString("en-IN")} reviews
                              </span>
                            ) : null}
                          </div>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant={isAdded ? "default" : "outline"}
                          className="gap-1.5"
                          aria-pressed={isAdded}
                          onClick={() => toggleTourHotel(hotel)}
                        >
                          {isAdded ? (
                            <>
                              <CircleCheck className="size-4" />
                              Added to route
                            </>
                          ) : (
                            <>
                              <Plus className="size-4" />
                              Add hotel
                            </>
                          )}
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="mt-2 text-xs text-muted-foreground">
                  No highway rest hotels were returned near the midpoint checkpoint.
                </p>
              )}
            </div>
          ) : null}

          <ol className="mt-3 space-y-2.5">
            <li className="flex items-start gap-2.5 rounded-lg border border-border bg-card p-2.5 text-xs">
              <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-[11px] font-bold text-primary">
                S
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-foreground">Start: Your current location</p>
                <p className="text-muted-foreground">Origin point for your tour route</p>
              </div>
            </li>

            {combinedTourStops.map((stop, stopIdx) => {
              const waypointsBefore = combinedTourStops
                .slice(0, stopIdx)
                .map((s) => ({ lat: s.place.lat, lng: s.place.lng }));
              const waypointsAfter = combinedTourStops
                .slice(stopIdx + 1)
                .map((s) => ({ lat: s.place.lat, lng: s.place.lng }));
              return (
                <li
                  key={`${stop.kind}-${stop.place.id}`}
                  className="flex items-start gap-2.5 rounded-lg border border-border bg-card p-3"
                >
                  {stop.kind === "ev" ? (
                    <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-green-600 text-[11px] font-bold text-white">
                      ⚡
                    </span>
                  ) : stop.kind === "hotel" ? (
                    <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-[11px] font-bold text-white">
                      H
                    </span>
                  ) : (
                    <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-sky-600 text-[11px] font-bold text-white">
                      {stop.rank}
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setTourPanelOpen(false);
                          select(stop.place);
                        }}
                        className="text-left text-sm font-semibold text-foreground hover:text-primary hover:underline"
                      >
                        {stop.place.name}
                      </button>
                      <Badge variant={stop.kind === "ev" || stop.kind === "hotel" ? "default" : "secondary"} className="text-[10px]">
                        {stop.kind === "ev"
                          ? `EV · ${stop.checkpointKm} km mark`
                          : stop.kind === "hotel"
                            ? `Rest hotel · ${stop.distanceAlongKm} km`
                            : `${stop.distanceAlongKm} km along route`}
                      </Badge>
                    </div>
                    {stop.place.address ? (
                      <p className="mt-0.5 text-xs text-muted-foreground">{stop.place.address}</p>
                    ) : null}
                    <div className="mt-1.5 flex flex-wrap items-center gap-2">
                      <Stars rating={stop.place.rating} />
                      {stop.place.ratingCount ? (
                        <span className="text-[11px] text-muted-foreground">
                          {stop.place.ratingCount.toLocaleString("en-IN")} reviews
                        </span>
                      ) : null}
                      {stop.place.primaryType ? (
                        <Badge variant="outline" className="text-[10px]">
                          {stop.place.primaryType}
                        </Badge>
                      ) : null}
                    </div>
                    {stop.kind === "hotel" ? (
                      <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-border pt-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 gap-1 text-xs"
                          onClick={() =>
                            openGoogleMapsDirections(
                              { lat: stop.place.lat, lng: stop.place.lng },
                              waypointsBefore,
                            )
                          }
                        >
                          <Navigation className="size-3.5" />
                          Drive to hotel
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="default"
                          className="h-7 gap-1 text-xs"
                          onClick={() =>
                            openGoogleMapsDirections(
                              { lat: details.lat, lng: details.lng },
                              waypointsAfter,
                              { lat: stop.place.lat, lng: stop.place.lng },
                            )
                          }
                        >
                          <Play className="size-3.5" />
                          Start after rest
                        </Button>
                      </div>
                    ) : null}
                  </div>
                </li>
              );
            })}

            <li className="flex items-start gap-2.5 rounded-lg border border-border bg-card p-3">
              <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-orange-700 text-[11px] font-bold text-white">
                D
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-foreground">Destination: {details.name}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{details.address}</p>
                <div className="mt-1 flex items-center gap-2">
                  <Stars rating={details.rating} />
                  {details.ratingCount ? (
                    <span className="text-[11px] text-muted-foreground">
                      {details.ratingCount.toLocaleString("en-IN")} ratings
                    </span>
                  ) : null}
                </div>
              </div>
            </li>
          </ol>


          {tourPlan.includeAtDestination ? (
            <div className="mt-4 border-t border-border pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                    <MapPin className="size-4 text-primary" />
                    Top rated &amp; must-visit places at {details.name}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Famous sightseeing and must-visit spots around your destination
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 gap-1 border-primary/50 text-xs text-primary hover:bg-primary/10"
                    onClick={() => void openCustomTourBuilder("at_destination")}
                  >
                    <SlidersHorizontal className="size-3.5" />
                    Customise best route at destination
                  </Button>
                  <Badge variant="secondary" className="text-[11px]">
                    {tourPlan.destinationSpots.length}{" "}
                    {tourPlan.destinationSpots.length === 1 ? "place" : "places"}
                  </Badge>
                </div>
              </div>

              {tourPlan.destinationSpots.length > 0 ? (
                <ol className="mt-3 space-y-2.5">
                  {tourPlan.destinationSpots.map((spot) => (
                    <li
                      key={`dest-${spot.place.id}`}
                      className="flex items-start gap-2.5 rounded-lg border border-border bg-card p-3"
                    >
                      <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-amber-600 text-[11px] font-bold text-white">
                        {spot.rank}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setTourPanelOpen(false);
                              select(spot.place);
                            }}
                            className="text-left text-sm font-semibold text-foreground hover:text-primary hover:underline"
                          >
                            {spot.place.name}
                          </button>
                          <div className="flex items-center gap-1.5">
                            <Badge variant="secondary" className="text-[10px]">
                              {spot.distanceFromDestKm} km away
                            </Badge>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-6 gap-1 px-2 text-[11px]"
                              onClick={() =>
                                openGoogleMapsDirections({
                                  lat: spot.place.lat,
                                  lng: spot.place.lng,
                                })
                              }
                            >
                              <Play className="size-3" />
                              Start
                            </Button>
                          </div>
                        </div>
                        {spot.place.address ? (
                          <p className="mt-0.5 text-xs text-muted-foreground">{spot.place.address}</p>
                        ) : null}
                        <div className="mt-1.5 flex flex-wrap items-center gap-2">
                          <Stars rating={spot.place.rating} />
                          {spot.place.ratingCount ? (
                            <span className="text-[11px] text-muted-foreground">
                              {spot.place.ratingCount.toLocaleString("en-IN")} reviews
                            </span>
                          ) : null}
                          {spot.place.primaryType ? (
                            <Badge variant="outline" className="text-[10px]">
                              {spot.place.primaryType}
                            </Badge>
                          ) : null}
                        </div>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="mt-2 text-xs text-muted-foreground">
                  No additional top-rated sightseeing spots were found near {details.name}.
                </p>
              )}
            </div>
          ) : null}

          {tourPlan.includeEV && tourPlan.evStations.length === 0 ? (
            <p className="mt-3 text-xs text-muted-foreground">
              Route is under {tourPlan.evIntervalKm} km — no {tourPlan.evIntervalKm} km EV charging stop needed.
            </p>
          ) : null}
          {tourPlan.includeEV && tourPlan.evStations.length > 0 ? (
            <p className="mt-3 text-xs text-muted-foreground">
              EV charging stations are picked every {tourPlan.evIntervalKm} km along your route. Driving time excludes sightseeing and charging stops.
            </p>
          ) : null}

          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {tourPlan.fareEstimates.map((fare) => (
              <div key={fare.type} className="rounded-md border border-border bg-card px-3 py-2">
                <p className="text-xs text-muted-foreground">{fare.type}</p>
                <p className="mt-1 flex items-center gap-0.5 text-sm font-semibold">
                  <IndianRupee className="size-3.5 text-primary" aria-hidden="true" />
                  <span className="sr-only">Estimated fare:</span>
                  {fare.estimateText.replace("₹", "").replace("–₹", "–")}
                </p>
              </div>
            ))}
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
            Estimated fares only. Actual prices may vary with demand, waiting, tolls, and provider pricing.
          </p>
        </div>
      ) : null}
      {savedTourPlansCard}
    </div>
  ) : null;


  const buildSeasonalTourMutation = useMutation({
    mutationFn: async (tour: SeasonalTourPlan) => {
      explorationSignal();
      const key = userKey || (await getDefaultMapsKey().catch(() => ""));
      if (!key) throw new Error("no-key");
      if (!tour.stops.length) throw new Error("no-stops");
      const version = ++requestVersion.current;
      const origin = await getMyLocation();
      const destination = tour.stops[tour.stops.length - 1];
      const selectedPlaces = tour.stops.length > 1 ? tour.stops.slice(0, -1) : tour.stops;
      const plan = await computeCustomTourRouteWithKey(key, origin, destination, selectedPlaces, {
        routeMode: "origin_to_destination",
        includeEV: tour.evReady,
        evIntervalKm: 150,
        optimizeOrder: true,
      });
      explorationSignal();
      return { tour, destination, plan, version };
    },
    onSuccess: ({ tour, destination, plan, version }) => {
      if (version !== requestVersion.current) return;
      setDetails({
        ...destination,
        name: `${tour.title} — ${destination.name}`,
        reviews: [],
        photos: [],
        parkingStatus: tour.parkingVerified ? "available" : "unknown",
        parkingTypes: tour.parkingVerified ? ["Verified tour parking"] : [],
        hours: [],
      });
      setCenter({ lat: destination.lat, lng: destination.lng });
      setRoute(plan);
      setTourPlan({ ...plan, categories: tour.recommendedTourCategories, isCustom: true });
      setSelectedTourHotels([]);
      setTourIncludeEV(tour.evReady);
      setTourAtDestination(false);
      setTourCategories(tour.recommendedTourCategories);
      setRouteStops([
        ...plan.tourStops.map((stop) =>
          stop.kind === "ev"
            ? `EV charge (${stop.checkpointKm} km): ${stop.place.name}`
            : `Tour stop #${stop.rank}: ${stop.place.name}`,
        ),
        `Destination: ${destination.name}`,
      ]);
      setRouteWaypoints(
        plan.tourStops.map((stop) => ({ lat: stop.place.lat, lng: stop.place.lng })),
      );
      setPlanRouteOn(false);
      setTourPanelOpen(true);
      setError(null);
      setFullMap(false);
      setSheet("half");
    },
    onError: routeError,
  });

  const handleExploreSeasonalTour = (tour: SeasonalTourPlan) => {
    if (session && !canSearch) {
      requireSearchAccess();
      return;
    }
    suppressSuggestionsRef.current = true;
    closeSuggestions();
    setQuery(tour.destinationQuery);
    runSearch(tour.destinationQuery, rangeKm, false);
  };

  const handleBuildSeasonalTour = (tour: SeasonalTourPlan) => {
    if (session && !canSearch) {
      requireSearchAccess();
      return;
    }
    suppressSuggestionsRef.current = true;
    closeSuggestions();
    closeSearchResults();
    buildSeasonalTourMutation.mutate(tour);
  };

  const openSeasonalTours = () => {
    if (details || route) {
      clearSelection();
    }
    setFullMap(false);
    setSheet("full");
    requestAnimationFrame(() => {
      document
        .getElementById("seasonal-tours-section")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  return (
    <main className="relative flex h-screen w-full flex-col overflow-hidden bg-background">
      <div className="absolute inset-0">
        <MapView
          center={center}
          main={details}
          markers={markers}
          canSearch={Boolean(session) ? canSearch : true}
          onBlockedMapClick={() => {
            requireSearchAccess();
          }}
          onMarkerClick={select}
          onPoiSelect={selectById}
          routePolyline={route?.polyline ?? null}
          threeD={Boolean(details)}
          satellite={satellite}
          onSatelliteChange={setSatellite}
        />
      </div>

      <header className="pointer-events-none relative z-10 px-3 pt-2.5 sm:px-4 sm:pt-3">
        <div ref={searchContainerRef} className="mx-auto w-full max-w-2xl">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h1
              className={`min-w-0 truncate px-1 text-xs font-semibold tracking-wide text-foreground drop-shadow sm:text-sm ${
                fullMap ? "invisible" : ""
              }`}
            >
              Namma Spot · Across India
            </h1>
            <div className="pointer-events-auto flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSatellite((s) => !s)}
                aria-pressed={satellite}
                title={satellite ? "Switch to normal map" : "Switch to satellite view"}
                className="inline-flex items-center gap-1 rounded-full border border-border bg-card/95 px-2 py-1 text-[11px] font-medium text-card-foreground shadow-[var(--shadow-card)] backdrop-blur transition hover:border-primary/50 sm:gap-1.5 sm:px-2.5 sm:py-1.5 sm:text-xs"
              >
                {satellite ? <MapIcon className="size-3.5" /> : <Satellite className="size-3.5" />}
                {satellite ? "Normal" : "Satellite"}
              </button>
              <button
                type="button"
                onClick={() => setFullMap((v) => !v)}
                aria-label={fullMap ? "Exit full-screen map" : "Full-screen map"}
                className="inline-flex items-center gap-1 rounded-full border border-border bg-card/95 px-2 py-1 text-[11px] font-medium shadow-[var(--shadow-card)] backdrop-blur transition hover:border-primary/50 sm:gap-1.5 sm:px-2.5 sm:py-1.5 sm:text-xs"
              >
                {fullMap ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
                {fullMap ? "Show details" : "Full map"}
              </button>
            </div>
          </div>
          <div className={fullMap ? "hidden" : ""}>
          <div className="pointer-events-auto flex items-center gap-2"><form
            onSubmit={(e) => {
              e.preventDefault();
              if (session && !canSearch) {
                requireSearchAccess();
                return;
              }
              runSearch(query);
            }}
            className="flex min-w-0 flex-1 items-center gap-2 rounded-full border border-border bg-card p-1.5 pl-4 shadow-[var(--shadow-card)]"
          >
            <Search className="size-4 shrink-0 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => {
                suppressSuggestionsRef.current = false;
                setQuery(e.target.value);
              }}
              onFocus={() => {
                if (query.trim().length >= 3 && suggestions.length > 0 && !showResults) {
                  setShowSuggestions(true);
                }
              }}
              onKeyDown={(e) => {
                if (!showSuggestions || suggestions.length === 0) return;
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setActiveSuggestionIndex((prev) => (prev + 1) % suggestions.length);
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setActiveSuggestionIndex((prev) =>
                    prev <= 0 ? suggestions.length - 1 : prev - 1,
                  );
                } else if (e.key === "Enter" && activeSuggestionIndex >= 0) {
                  e.preventDefault();
                  const chosen = suggestions[activeSuggestionIndex];
                  if (chosen) handleSelectSuggestion(chosen);
                }
              }}
              autoComplete="off"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={showSuggestions && !showResults && (suggestionsLoading || suggestions.length > 0)}
              aria-controls="place-search-suggestions"
              placeholder="Search a place or nearby charging station…"
              className="h-9 border-0 bg-transparent px-0 shadow-none focus-visible:ring-0"
              aria-label="Search a place"
            />
            <Button type="submit" size="sm" className="rounded-full px-4">
              {searchMutation.isPending ? <Loader2 className="size-4 animate-spin" /> : "Go"}
            </Button>
          </form><AccountMenu signedIn={Boolean(session)} isAdmin={isAdmin} hasKey={Boolean(userKey)} /></div>

          {showSuggestions && !showResults && (suggestionsLoading || suggestions.length > 0) ? (
            <div
              id="place-search-suggestions"
              role="listbox"
              aria-label="Place suggestions"
              className="pointer-events-auto mt-2 overflow-hidden rounded-2xl border border-border bg-card shadow-[var(--shadow-card)]"
            >
              <div className="flex items-center justify-between border-b border-border/60 px-4 py-2 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  {suggestionsLoading ? (
                    <>
                      <Loader2 className="size-3.5 animate-spin text-primary" />
                      Finding suggestions…
                    </>
                  ) : (
                    <>Suggestions</>
                  )}
                </span>
                <button
                  type="button"
                  onClick={closeSuggestions}
                  aria-label="Close suggestions"
                  className="rounded-full p-1 transition hover:bg-secondary hover:text-foreground"
                >
                  <X className="size-3.5" />
                </button>
              </div>
              {suggestions.length > 0 ? (
                <ul className="max-h-72 overflow-y-auto">
                  {suggestions.map((item, idx) => (
                    <li
                      key={item.placeId}
                      role="option"
                      aria-selected={idx === activeSuggestionIndex}
                      className={`border-b border-border/60 last:border-0 ${
                        idx === activeSuggestionIndex ? "bg-secondary" : "hover:bg-secondary"
                      }`}
                    >
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => handleSelectSuggestion(item)}
                        className="flex w-full items-start gap-3 px-4 py-2.5 text-left"
                      >
                        <MapPin className="mt-0.5 size-4 shrink-0 text-primary" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-foreground">
                            {item.mainText}
                          </span>
                          {item.secondaryText ? (
                            <span className="block truncate text-xs text-muted-foreground">
                              {item.secondaryText}
                            </span>
                          ) : null}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
              {!suggestionsLoading && query.trim().length >= 3 ? (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => runSearch(query)}
                  className="flex w-full items-center gap-2 border-t border-border/60 bg-secondary/40 px-4 py-2.5 text-left text-xs font-medium text-primary transition hover:bg-secondary"
                >
                  <Search className="size-3.5 shrink-0" />
                  <span className="truncate">Search all results for “{query.trim()}”</span>
                </button>
              ) : null}
            </div>
          ) : null}

          {routePlaces.length > 0 ? (
            <div className="pointer-events-auto mt-2 rounded-2xl border border-border bg-card/95 p-2.5 shadow-[var(--shadow-card)] backdrop-blur">
              <div className="flex items-center justify-between gap-2">
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <ListOrdered className="size-3.5 text-primary" /> Full route · {routePlaces.length}{" "}
                  {routePlaces.length === 1 ? "place" : "places"}
                </p>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setRoutePlaces([])}
                    className="rounded-full px-2 py-1 text-[11px] text-muted-foreground transition hover:text-foreground"
                  >
                    Clear
                  </button>
                  <Button
                    size="sm"
                    className="h-7 rounded-full px-3 text-xs"
                    onClick={() => {
                      closeSearchResults();
                      fullRouteMutation.mutate(routePlaces);
                    }}
                    disabled={fullRouteMutation.isPending}
                  >
                    {fullRouteMutation.isPending ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <RouteIcon className="size-3.5" />
                    )}
                    Plan route
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    className="h-7 rounded-full px-3 text-xs"
                    onClick={() => {
                      const destination = routePlaces[routePlaces.length - 1];
                      const waypoints = routePlaces.slice(0, -1);
                      openGoogleMapsDirections(destination, waypoints);
                    }}
                  >
                    <Play className="size-3.5" />
                    Start
                  </Button>
                </div>
              </div>
              <ol className="mt-2 flex flex-wrap gap-1.5">
                {routePlaces.map((p, i) => (
                  <li
                    key={p.id}
                    className="inline-flex max-w-full items-center gap-1 rounded-full border border-border bg-secondary px-2 py-1 text-[11px] text-secondary-foreground"
                  >
                    <span className="inline-flex size-4 shrink-0 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground">
                      {i + 1}
                    </span>
                    <span className="max-w-36 truncate">{p.name}</span>
                    <button
                      type="button"
                      onClick={() => removeFromRoute(p.id)}
                      aria-label={`Remove ${p.name} from route`}
                      className="shrink-0 rounded-full p-0.5 text-muted-foreground transition hover:text-destructive"
                    >
                      <X className="size-3" />
                    </button>
                  </li>
                ))}
              </ol>
            </div>
          ) : null}

          <div className="pointer-events-auto mt-2 flex flex-nowrap items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&>button]:shrink-0 [&>button]:whitespace-nowrap [&>button]:px-2 [&>button]:text-[11px] sm:gap-1.5 sm:[&>button]:px-3 sm:[&>button]:text-xs">
            <FavoritesSheet onOpenPlace={selectById} version={favVersion} />
            <button
              type="button"
              onClick={() => {
                if (session && !canSearch) {
                  requireSearchAccess();
                  return;
                }
                const next = !nearMeMode;
                setNearMeMode(next);
                if (next && query.trim()) {
                  runSearch(query, rangeKm, true);
                }
              }}
              aria-pressed={nearMeMode}
              className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2 py-1 text-[11px] backdrop-blur transition sm:px-3 sm:text-xs ${
                nearMeMode
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card/90 text-muted-foreground hover:border-primary/50 hover:text-foreground"
              }`}
            >
              <LocateFixed className="size-3 sm:size-3.5" /> Near me
            </button>
            <button
              type="button"
              onClick={openSeasonalTours}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-primary/40 bg-primary/10 px-2 py-1 text-[11px] font-medium text-primary backdrop-blur transition hover:bg-primary hover:text-primary-foreground sm:px-3 sm:text-xs"
            >
              <Sparkles className="size-3 sm:size-3.5" /> Seasonal tours
            </button>
            <div
              role="group"
              aria-label="Search range"
              className="flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded-full border border-border bg-card/90 px-1 py-0.5 backdrop-blur sm:gap-1 sm:px-1.5 sm:py-1"
            >
              <span className="pl-1 pr-0.5 text-[10px] text-muted-foreground sm:text-[11px]">Range</span>
              {RANGES.map((km) => (
                <button
                  key={km}
                  type="button"
                  onClick={() => changeRange(km)}
                  aria-pressed={rangeKm === km}
                  className={`whitespace-nowrap rounded-full px-1.5 py-0.5 text-[11px] transition sm:px-2.5 sm:text-xs ${
                    rangeKm === km
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {km} km
                </button>
              ))}
            </div>
          </div>

          {error ? (
            <p className="pointer-events-auto mt-2 inline-flex items-center gap-1.5 rounded-md bg-card/95 px-3 py-1.5 text-xs text-destructive">
              <AlertTriangle className="size-3.5" /> {error}
            </p>
          ) : null}

          {showResults && results.length > 0 ? (
            <div className="pointer-events-auto mt-2 overflow-hidden rounded-2xl border border-border bg-card shadow-[var(--shadow-card)]">
              <div className="flex items-center justify-between border-b border-border/60 px-4 py-2 text-xs text-muted-foreground">
                <span>
                  {results.length} {results.length === 1 ? "result" : "results"}
                </span>
                <button
                  type="button"
                  onClick={closeSearchResults}
                  aria-label="Close search results"
                  className="rounded-full p-1 transition hover:bg-secondary hover:text-foreground"
                >
                  <X className="size-3.5" />
                </button>
              </div>
              <ul className="max-h-80 overflow-y-auto">
                {results.map((r) => (
                  <li
                    key={r.id}
                    className="flex items-center gap-2 border-b border-border/60 px-4 py-3 last:border-0 hover:bg-secondary"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        closeSearchResults();
                        select(r);
                      }}
                      className="flex min-w-0 flex-1 items-start gap-3 text-left"
                    >
                      <MapPin className="mt-0.5 size-4 shrink-0 text-primary" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{r.name}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {r.address}
                        </span>
                      </span>
                    </button>
                    <div className="flex shrink-0 items-center gap-2">
                      {resultDistances[r.id] != null ? (
                        <Badge variant="secondary" className="text-[10px]">
                          {resultDistances[r.id]} km
                        </Badge>
                      ) : null}
                      <Stars rating={r.rating} />
                      <button
                        type="button"
                        aria-label={`Add ${r.name} to full route`}
                        title="Add to full route"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          addToRoute(r);
                        }}
                        className={`rounded-full border p-1.5 transition ${
                          routePlaces.some((x) => x.id === r.id)
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border text-muted-foreground hover:border-primary/50 hover:text-foreground"
                        }`}
                      >
                        <Plus className="size-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          </div>
        </div>
      </header>

      <section
        style={{ height: fullMap ? "0vh" : SHEET_H[sheet] }}
        className={`relative z-10 mt-auto flex flex-col overflow-hidden rounded-t-3xl border-t border-border bg-card/95 shadow-[var(--shadow-sheet)] backdrop-blur transition-[height] duration-300 ease-out ${
          fullMap ? "pointer-events-none border-0 opacity-0" : ""
        }`}
      >
        <div
          role="button"
          tabIndex={0}
          aria-label="Drag to resize the details panel"
          onPointerDown={(e) => {
            dragStart.current = { y: e.clientY, snap: sheet };
          }}
          onPointerUp={(e) => endDrag(e.clientY)}
          onClick={() => setSheet(sheet === "full" ? "peek" : sheet === "half" ? "full" : "half")}
          className="shrink-0 cursor-grab touch-none py-3 active:cursor-grabbing"
        >
          <div className="mx-auto h-1.5 w-12 rounded-full bg-border" />
        </div>
        <div className="mx-auto w-full max-w-3xl flex-1 overflow-y-auto px-4 pb-8">

          {depth > 0 || details || route ? (
            <div className="mb-2 flex items-center justify-between gap-2">
              {depth > 0 ? (
                <Button size="sm" variant="ghost" onClick={() => window.history.back()}>
                  <ArrowLeft className="size-4" />
                  Back
                </Button>
              ) : (
                <span />
              )}
              {details || route ? (
                <Button size="sm" variant="ghost" onClick={clearSelection} aria-label="Close details">
                  <X className="size-4" />
                  Close
                </Button>
              ) : null}
            </div>
          ) : null}

          {selectMutation.isPending || selectByIdMutation.isPending ? (
            <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> Gathering parking, hotels & stays, street food and sights…
            </p>
          ) : !details ? (
            <div className="py-4">
              <h2 className="text-base font-semibold">Pick a spot to see the full picture</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Search any place across India — or load nearby parking, hotels & stays, street food,
                shopping, EV charging, and must-see spots around your current location.
              </p>
              <Button
                size="sm"
                variant="outline"
                className="mt-3 gap-1.5"
                onClick={() => {
                  if (!requireSearchAccess()) return;
                  void loadCurrentLocation(rangeKm, false);
                }}
              >
                <LocateFixed className="size-4" />
                Show nearby around your location ({rangeKm} km)
              </Button>
              {routePanel}
              {savedTourPlansCard}
              <SeasonalTourSuggestions
                onExploreOnMap={handleExploreSeasonalTour}
                onBuildTourPlan={handleBuildSeasonalTour}
                buildingTourId={
                  buildSeasonalTourMutation.isPending
                    ? (buildSeasonalTourMutation.variables?.id ?? null)
                    : null
                }
              />
            </div>
          ) : tourPanelOpen ? (
            tourPlannerPanel
          ) : (
            <>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <Button size="sm" variant="outline" onClick={() => { if (!requireSearchAccess(details.id)) return; setNearby([]); if (details.id === CURRENT_LOCATION_ID) { void loadCurrentLocation(rangeKm, false); return; } selectMutation.mutate({ place: details, range: rangeKm, version: ++requestVersion.current }); }} disabled={selectMutation.isPending}><RefreshCw className="size-4" />{details.id === CURRENT_LOCATION_ID ? "Refresh location" : "Refresh details"}</Button>
                <Button
                  size="sm"
                  variant="secondary"
                  className="gap-1.5"
                  onClick={() => {
                    closeSearchResults();
                    routeMutation.mutate({ lat: details.lat, lng: details.lng });
                  }}
                  disabled={routeMutation.isPending || evRouteMutation.isPending || planRouteMutation.isPending || planTourMutation.isPending}
                >
                  {routeMutation.isPending ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Navigation className="size-4" />
                  )}
                  Route from my location
                </Button>
                <Button
                  size="sm"
                  variant="default"
                  className="gap-1.5"
                  onClick={() =>
                    openGoogleMapsDirections(
                      { lat: details.lat, lng: details.lng },
                      routeWaypoints,
                    )
                  }
                >
                  <Play className="size-4" />
                  Start
                </Button>
                <Button
                  size="sm"
                  variant={route?.evStation ? "default" : "outline"}
                  className="gap-1.5"
                  aria-pressed={Boolean(route?.evStation)}
                  onClick={() => {
                    closeSearchResults();
                    evRouteMutation.mutate(details);
                  }}
                  disabled={evRouteMutation.isPending || routeMutation.isPending || planRouteMutation.isPending || planTourMutation.isPending || selectMutation.isPending}
                >
                  {evRouteMutation.isPending ? <Loader2 className="size-4 animate-spin" /> : <Zap className="size-4" />}
                  Find route with EV
                </Button>
                <Button
                  size="sm"
                  variant={tourPanelOpen || tourPlan ? "default" : "outline"}
                  className="gap-1.5"
                  aria-pressed={Boolean(tourPanelOpen || tourPlan)}
                  onClick={() => {
                    closeSearchResults();
                    setTourPanelOpen(true);
                    setSheet("full");
                  }}
                  disabled={
                    planTourMutation.isPending ||
                    planRouteMutation.isPending ||
                    evRouteMutation.isPending ||
                    routeMutation.isPending ||
                    selectMutation.isPending
                  }
                >
                  {planTourMutation.isPending ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Compass className="size-4" />
                  )}
                  Plan my tour
                </Button>
                <Button
                  size="sm"
                  variant={planRouteOn ? "default" : "outline"}
                  className="gap-1.5"
                  aria-pressed={planRouteOn}
                  onClick={() => {
                    closeSearchResults();
                    planRouteMutation.mutate(details);
                  }}
                  disabled={planRouteMutation.isPending || evRouteMutation.isPending || routeMutation.isPending || planTourMutation.isPending}
                >
                  {planRouteMutation.isPending ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <RouteIcon className="size-4" />
                  )}
                  Plan full route
                </Button>
                <Button
                  size="sm"
                  variant={routePlaces.some((x) => x.id === details.id) ? "default" : "outline"}
                  className="gap-1.5"
                  aria-pressed={routePlaces.some((x) => x.id === details.id)}
                  onClick={() =>
                    routePlaces.some((x) => x.id === details.id)
                      ? removeFromRoute(details.id)
                      : addToRoute(details)
                  }
                >
                  {routePlaces.some((x) => x.id === details.id) ? (
                    <X className="size-4" />
                  ) : (
                    <Plus className="size-4" />
                  )}
                  {routePlaces.some((x) => x.id === details.id) ? "In route" : "Add to route"}
                </Button>
                <Button
                  size="sm"
                  variant={saved ? "default" : "outline"}
                  className="gap-1.5"
                  aria-pressed={saved}
                  onClick={() => {
                    toggleFavorite(details);
                    setFavVersion((v) => v + 1);
                  }}
                >
                  <Heart className={`size-4 ${saved ? "fill-current" : ""}`} />
                  {saved ? "Saved" : "Save"}
                </Button>
              </div>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-lg font-semibold leading-tight">{details.name}</h2>
                  <p className="mt-0.5 text-sm text-muted-foreground">{details.address}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Stars rating={details.rating} />
                  {details.ratingCount ? (
                    <span className="text-xs text-muted-foreground">
                      {details.ratingCount.toLocaleString("en-IN")} ratings
                    </span>
                  ) : null}
                </div>
              </div>

              {details.summary ? (
                <p className="mt-2 text-sm text-foreground/90">{details.summary}</p>
              ) : null}

              {details.id !== CURRENT_LOCATION_ID ? (
              <div className="mt-3 rounded-lg border border-border bg-background p-3">
                <div className="flex items-start gap-2.5">
                  <CircleParking className="mt-0.5 size-5 shrink-0 text-primary" />
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 text-sm font-semibold">
                      {details.parkingStatus === "available" ? (
                        <CircleCheck className="size-4 text-primary" />
                      ) : details.parkingStatus === "not_available" ? (
                        <CircleX className="size-4 text-destructive" />
                      ) : (
                        <CircleHelp className="size-4 text-muted-foreground" />
                      )}
                      {details.parkingStatus === "available"
                        ? "Parking available at this place"
                        : details.parkingStatus === "not_available"
                          ? "No on-site parking listed"
                          : "On-site parking information unavailable"}
                    </p>
                    {details.parkingTypes.length ? (
                      <p className="mt-1 text-xs text-muted-foreground">
                        {details.parkingTypes.join(" · ")}
                      </p>
                    ) : details.parkingStatus === "unknown" ? (
                      <p className="mt-1 text-xs text-muted-foreground">
                        Check the nearby Parking section below for other options.
                      </p>
                    ) : null}
                  </div>
                </div>
              </div>
              ) : null}

              <div className="mt-3 flex flex-wrap gap-2 text-xs">
                {details.primaryType ? <Badge variant="secondary">{details.primaryType}</Badge> : null}
                {details.wheelchair ? (
                  <Badge variant="secondary" className="gap-1">
                    <Accessibility className="size-3" /> Step-free entry
                  </Badge>
                ) : null}
                {details.hours[0] ? <Badge variant="outline">{details.hours[0]}</Badge> : null}
                {details.phone ? (
                  <a
                    href={`tel:${details.phone}`}
                    className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-muted-foreground hover:text-foreground"
                  >
                    <Phone className="size-3" /> {details.phone}
                  </a>
                ) : null}
                {details.website ? (
                  <a
                    href={details.website}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-muted-foreground hover:text-foreground"
                  >
                    <Globe className="size-3" /> Website
                  </a>
                ) : null}
              </div>

              <PlacePhotos key={details.id} details={details} />



              {routePanel}

              {details.id !== CURRENT_LOCATION_ID ? <SharePlaceCard details={details} nearby={nearby} /> : null}

              <PromoStrip placeName={details.name} />

              {nearby.map((group) => {
                const Icon = GROUP_ICON[group.key] ?? MapPin;
                if (!group.places.length && !group.error && group.key !== "streetfood") return null;
                return (
                  <div key={group.key} className="mt-5">
                    <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">
                      <Icon className="size-4 text-primary" />
                      {group.label}
                      <span className="text-xs font-normal text-muted-foreground">
                        · {group.places.length} within {rangeKm} km
                      </span>
                    </h3>
                    {group.error ? <p role="alert" className="text-xs text-destructive">{group.error}</p> : !group.places.length ? <p className="text-xs text-muted-foreground">No street food results found near this place.</p> : null}
                    <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-2">
                      {group.places.map((p) => (
                        <PlaceCard key={p.id} p={p} onClick={() => select(p)} />
                      ))}
                    </div>
                  </div>
                );
              })}

              {details.reviews.length ? (
                <div className="mt-5">
                  <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">
                    <Star className="size-4 text-primary" /> What visitors say
                  </h3>
                  <ul className="space-y-2">
                    {details.reviews.map((r, i) => (
                      <li key={i} className="rounded-xl border border-border bg-background p-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-medium">{r.author}</span>
                          <span className="flex items-center gap-2">
                            <Stars rating={r.rating} />
                            <span className="text-[11px] text-muted-foreground">{r.relative}</span>
                          </span>
                        </div>
                        <p className="mt-1 line-clamp-4 text-sm text-muted-foreground">{r.text}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {details.mapsUri ? (
                <a
                  href={details.mapsUri}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-5 inline-flex text-xs text-muted-foreground underline underline-offset-4"
                >
                  Open in Google Maps
                </a>
              ) : null}
            </>
          )}
        </div>
      </section>
    </main>
  );
}