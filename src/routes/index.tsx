import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  BookmarkCheck,
} from "lucide-react";
import { MapView, type MapMarker } from "@/components/MapView";
import { SharePlaceCard } from "@/components/SharePlaceCard";
import { PlacePhotos } from "@/components/PlacePhotos";
import { AccountMenu } from "@/components/AccountMenu";
import { FavoritesSheet } from "@/components/FavoritesSheet";
import { SavedTourPlansSheet } from "@/components/SavedTourPlansSheet";
import { RoadTripsTodayPopup } from "@/components/RoadTripsTodayPopup";
import { PromoStrip } from "@/components/PromoStrip";
import { SubscriptionGate, useSearchAccess } from "@/components/SubscriptionGate";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { activeUserKey, effectiveMapsKey, getUserKey, isMapsKeyRejected, isZeroGoogleApiMode } from "@/lib/user-key";
import { searchOsmPlaces } from "@/lib/osm-places";
import { trackGoogleApiUsage } from "@/lib/google-api-usage";
import { getFavorites, isFavorite, toggleFavorite } from "@/lib/favorites";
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
import {
  consumeSeasonalTourAction,
  type SeasonalTourPlan,
} from "@/lib/seasonal-tours";
import { useLanguage } from "@/lib/i18n";
import { getCorridorSearchPoints, isFoodOrBrandSearch, rankPlacesOnTheWay } from "@/lib/on-the-way";
import {
  addRecentSearch,
  clearRecentSearches,
  getRecentSearches,
  removeRecentSearch,
  type RecentSearchItem,
} from "@/lib/recent-searches";
import { HomeHeader } from "@/components/home/HomeHeader";
import { SearchBar, type EnhancedSuggestion } from "@/components/home/SearchBar";
import { CategoryChips, type HomeCategoryId } from "@/components/home/CategoryChips";
import { NearbyPicksSection, PlacePickCard, type NearbyPickItem } from "@/components/home/NearbyPicksSection";
import { CustomTourPlaceThumb, TourPlanStopPhotoCard } from "@/components/CustomTourPlaceCard";
import { SavedTravelPlansBanner } from "@/components/home/SavedTravelPlansBanner";
import { BottomNav, type BottomNavTab } from "@/components/home/BottomNav";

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
  if (isZeroGoogleApiMode()) {
    return searchOsmPlaces({
      query,
      center: origin ?? undefined,
      limit: Math.min(60, Math.max(20, maxPages * 20)),
    });
  }

  const seen = new Set<string>();
  const collected: PlaceLite[] = [];
  let pageToken: string | undefined;

  trackGoogleApiUsage({ actionType: "search", apiKey, queryText: query });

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
  const [suggestions, setSuggestions] = useState<EnhancedSuggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const [activeSuggestionIndex, setActiveSuggestionIndex] = useState(-1);
  const [resultDistances, setResultDistances] = useState<Record<string, number>>({});
  const [onTheWayTargetName, setOnTheWayTargetName] = useState<string | null>(null);
  const [onTheWayDetours, setOnTheWayDetours] = useState<Record<string, number>>({});
  const [nearMeMode, setNearMeMode] = useState(false);
  const [lastNearbyQuery, setLastNearbyQuery] = useState<string | null>(null);
  const [details, setDetails] = useState<PlaceDetails | null>(null);
  const [nearby, setNearby] = useState<NearbyGroup[]>([]);
  const [center, setCenter] = useState(BLR);
  const [error, setError] = useState<string | null>(null);
  const [userKey, setUserKeyState] = useState("");
  const [tourMapsKey, setTourMapsKey] = useState<string>(() => activeUserKey() || effectiveMapsKey() || "");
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
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const { lang, setLang, option: langOption, t } = useLanguage();
  const [activeCategory, setActiveCategory] = useState<HomeCategoryId>("nearme");
  const [recentSearches, setRecentSearches] = useState<RecentSearchItem[]>(() => getRecentSearches());
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [seeAllNearby, setSeeAllNearby] = useState(false);
  const [favoritesOpen, setFavoritesOpen] = useState(false);
  const [savedPlansOpen, setSavedPlansOpen] = useState(false);
  const [activeNavTab, setActiveNavTab] = useState<BottomNavTab>("home");

  useEffect(() => {
    setSaved(details ? isFavorite(details.id) : false);
  }, [details, favVersion]);

  const SHEET_H: Record<"peek" | "half" | "full", string> = {
    peek: "14dvh",
    half: "38dvh",
    full: "76dvh",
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
      autoSelectFirst,
    }: {
      q: string;
      version: number;
      range: number;
      forceNearMe: boolean;
      autoSelectFirst?: boolean;
    }) => {
      explorationSignal();
      const explicitNearMe = EXPLICIT_NEAR_ME_RE.test(q);
      const useNearby = forceNearMe || explicitNearMe;
      const browserKey =
        userKey ||
        ((import.meta.env.VITE_LOVABLE_CONNECTOR_GOOGLE_MAPS_BROWSER_KEY as string | undefined) ??
          "");

      const activeDestination =
        details && details.id !== CURRENT_LOCATION_ID
          ? details
          : lastPlace && lastPlace.id !== CURRENT_LOCATION_ID
            ? lastPlace
            : routePlaces.length > 0
              ? routePlaces[routePlaces.length - 1]
              : null;
      const shouldSearchOnTheWay =
        Boolean(activeDestination) && isFoodOrBrandSearch(q);

      if (shouldSearchOnTheWay && activeDestination) {
        let origin = userLocation ?? center ?? BLR;
        let usedCurrentLocation = Boolean(userLocation);
        try {
          origin = await getMyLocation();
          usedCurrentLocation = true;
        } catch {
          origin = userLocation ?? center ?? BLR;
        }
        // If map center is already sitting on the destination and GPS wasn't fetched, fall back to BLR
        if (distanceKm(origin, activeDestination) < 0.3 && !usedCurrentLocation) {
          origin = BLR;
        }

        const corridorPoints = getCorridorSearchPoints(
          origin,
          { lat: activeDestination.lat, lng: activeDestination.lng },
          route?.polyline,
        );
        const collected: PlaceLite[] = [];
        const seen = new Set<string>();

        if (browserKey) {
          const batches = await Promise.all(
            corridorPoints.map((pt) =>
              searchPlacesPaginated({
                query: q,
                apiKey: browserKey,
                origin: pt.center,
                radiusKm: pt.radiusKm,
                maxPages: 2,
              }).catch(() => [] as PlaceLite[]),
            ),
          );
          for (const batch of batches) {
            for (const p of batch) {
              if (p.id === activeDestination.id || seen.has(p.id)) continue;
              seen.add(p.id);
              collected.push(p);
            }
          }
        }

        if (collected.length === 0) {
          const fallback = browserKey
            ? await (userKey ? searchPlacesWithKey(userKey, q) : doSearch({ data: { query: q } }))
            : await doSearch({ data: { query: q } });
          for (const p of fallback) {
            if (p.id !== activeDestination.id && !seen.has(p.id)) {
              seen.add(p.id);
              collected.push(p);
            }
          }
        }

        const ranked = rankPlacesOnTheWay({
          places: collected,
          origin,
          destination: { lat: activeDestination.lat, lng: activeDestination.lng },
          polyline: route?.polyline,
        });

        return {
          data: ranked.map((r) => r.place),
          distances: Object.fromEntries(
            ranked.map((r) => [r.place.id, r.distanceFromOriginKm]),
          ),
          detours: Object.fromEntries(ranked.map((r) => [r.place.id, r.detourKm])),
          onTheWayTargetName: activeDestination.name,
          origin,
          usedCurrentLocation,
          wasNearby: false,
          radiusKm: range,
          queryText: q,
          version,
        };
      }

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
        autoSelectFirst: Boolean(autoSelectFirst),
      };
    },
    onSuccess: ({ data, distances, detours, onTheWayTargetName: wayTarget, origin, usedCurrentLocation, wasNearby, radiusKm, queryText, version, autoSelectFirst }) => {
      if (version !== searchVersion.current) return;
      setResults(data);
      if (autoSelectFirst && data.length > 0) {
        const first = data[0];
        setShowResults(false);
        setResultDistances(distances);
        setLastNearbyQuery(null);
        setNearMeMode(false);
        setLastPlace(first);
        setCenter({ lat: first.lat, lng: first.lng });
        setError(null);
        selectMutation.mutate({
          place: first,
          range: radiusKm,
          version: ++requestVersion.current,
        });
        return;
      }
      setShowResults(data.length > 0);
      setResultDistances(distances);
      setOnTheWayTargetName(wayTarget ?? null);
      setOnTheWayDetours(detours ?? {});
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

  const buildSeasonalTourMutation = useMutation({
    mutationFn: async (tour: SeasonalTourPlan) => {
      explorationSignal();
      const key =
        userKey ||
        activeUserKey() ||
        (await getDefaultMapsKey().catch(() => "")) ||
        effectiveMapsKey();
      if (!key) throw new Error("no-key");
      const version = requestVersion.current;
      const origin = await getMyLocation();
      const dest = tour.stops[tour.stops.length - 1];
      const plan = await computeCustomTourRouteWithKey(key, origin, dest, tour.stops, {
        routeMode: "origin_to_destination",
        includeEV: tour.evReady,
        evIntervalKm: 150,
        optimizeOrder: false,
      });
      explorationSignal();
      return { tour, dest, plan, version };
    },
    onSuccess: ({ tour, dest, plan, version }) => {
      if (version !== requestVersion.current) return;
      setDetails({
        ...dest,
        reviews: [],
        photos: [],
        parkingStatus: tour.parkingVerified ? "likely" : "unknown",
        parkingTypes: [],
        hours: [],
      });
      setCenter({ lat: dest.lat, lng: dest.lng });
      setRoute(plan);
      setTourPlan(plan);
      setSelectedTourHotels([]);
      setTourIncludeEV(tour.evReady);
      setTourAtDestination(false);
      setTourCategories(tour.recommendedTourCategories);
      setRouteStops([
        ...plan.tourStops.map((stop) =>
          stop.kind === "ev"
            ? `EV charge (${stop.checkpointKm} km): ${stop.place.name}`
            : `Seasonal stop #${stop.rank}: ${stop.place.name}`,
        ),
        `Destination: ${dest.name}`,
      ]);
      setRouteWaypoints(
        plan.tourStops.map((stop) => ({ lat: stop.place.lat, lng: stop.place.lng })),
      );
      setPlanRouteOn(false);
      setTourPanelOpen(true);
      setError(null);
      setSheet("half");
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : "";
      if (msg === "no-key") {
        setError("Set a Google Maps API key to build this seasonal tour on the map.");
      } else {
        setError("Could not build the seasonal tour route right now. Please try again.");
      }
    },
  });

  useEffect(() => {
    const action = consumeSeasonalTourAction();
    if (!action) return;
    if (session && !canSearch) {
      requireSearchAccess();
      return;
    }
    if (action.mode === "build") {
      buildSeasonalTourMutation.mutate(action.tour);
    } else {
      setQuery(action.tour.destinationQuery);
      searchMutation.mutate({
        q: action.tour.destinationQuery,
        version: ++searchVersion.current,
        range: rangeKm,
        forceNearMe: false,
        autoSelectFirst: true,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
      const key =
        userKey ||
        activeUserKey() ||
        (await getDefaultMapsKey().catch(() => "")) ||
        effectiveMapsKey();
      if (!key) throw new Error("no-key");
      setTourMapsKey(key);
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
        const activeDest =
          details && details.id !== CURRENT_LOCATION_ID
            ? details
            : lastPlace && lastPlace.id !== CURRENT_LOCATION_ID
              ? lastPlace
              : routePlaces.length > 0
                ? routePlaces[routePlaces.length - 1]
                : null;

        if (activeDest && isFoodOrBrandSearch(trimmed)) {
          let origin = userLocation ?? currentCenter ?? BLR;
          if (!userLocation) {
            try {
              origin = await getMyLocation();
              setUserLocation(origin);
            } catch {
              origin = currentCenter ?? BLR;
            }
          }
          if (distanceKm(origin, activeDest) < 0.3) {
            origin = BLR;
          }

          const corridorPoints = getCorridorSearchPoints(
            origin,
            { lat: activeDest.lat, lng: activeDest.lng },
            route?.polyline,
          );
          const collected: PlaceLite[] = [];
          const seen = new Set<string>();

          if (browserKey) {
            const batches = await Promise.all(
              corridorPoints.map((pt) =>
                searchPlacesPaginated({
                  query: trimmed,
                  apiKey: browserKey,
                  origin: pt.center,
                  radiusKm: pt.radiusKm,
                  maxPages: 1,
                }).catch(() => [] as PlaceLite[]),
              ),
            );
            for (const batch of batches) {
              for (const p of batch) {
                if (p.id === activeDest.id || seen.has(p.id)) continue;
                seen.add(p.id);
                collected.push(p);
              }
            }
          }
          if (collected.length === 0) {
            const fallback = browserKey
              ? await (userKey ? searchPlacesWithKey(userKey, trimmed) : doSearch({ data: { query: trimmed } }))
              : await doSearch({ data: { query: trimmed } });
            for (const p of fallback) {
              if (p.id !== activeDest.id && !seen.has(p.id)) {
                seen.add(p.id);
                collected.push(p);
              }
            }
          }

          if (version !== suggestionVersion.current || controller.signal.aborted) return;

          const ranked = rankPlacesOnTheWay({
            places: collected,
            origin,
            destination: { lat: activeDest.lat, lng: activeDest.lng },
            polyline: route?.polyline,
          }).slice(0, 8);

          const enhanced: EnhancedSuggestion[] = ranked.map((r) => ({
            placeId: r.place.id,
            mainText: r.place.name,
            secondaryText: r.place.address,
            fullText: r.place.address ? `${r.place.name}, ${r.place.address}` : r.place.name,
            place: r.place,
            detourKm: r.detourKm,
            distanceKm: r.distanceFromOriginKm,
          }));
          setOnTheWayTargetName(activeDest.name);
          setSuggestions(enhanced);
          setShowSuggestions(enhanced.length > 0);
          setActiveSuggestionIndex(-1);
          return;
        }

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
  }, [query, userKey, doAutocomplete, doSearch, session, canSearch, details, lastPlace, routePlaces, route?.polyline]);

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
    const activeDest =
      details && details.id !== CURRENT_LOCATION_ID
        ? details
        : lastPlace && lastPlace.id !== CURRENT_LOCATION_ID
          ? lastPlace
          : routePlaces.length > 0
            ? routePlaces[routePlaces.length - 1]
            : null;
    setRoutePlaces((list) => {
      if (list.some((x) => x.id === p.id)) return list;
      if (activeDest && activeDest.id !== p.id && (onTheWayTargetName || isFoodOrBrandSearch(p.name) || isFoodOrBrandSearch(query))) {
        const withoutDest = list.filter((x) => x.id !== activeDest.id);
        return [...withoutDest, p, activeDest];
      }
      return [...list, p];
    });
    suppressSuggestionsRef.current = true;
    setQuery("");
    setSuggestions([]);
    closeSuggestions();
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
    setRecentSearches(addRecentSearch(value));
    setShowResults(false);
    setResults([]);
    setResultDistances({});
    setOnTheWayTargetName(null);
    setOnTheWayDetours({});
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
      setRecentSearches(addRecentSearch(suggestion.mainText, suggestion.placeId));
      closeSuggestions();
      setSuggestions([]);
      selectById(suggestion.placeId);
    },
    [closeSuggestions, selectById],
  );

  const loadCurrentLocation = useCallback(
    async (range: number, silent = false) => {
      setLocating(true);
      try {
        const loc = await getMyLocation();
        setUserLocation(loc);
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
      } finally {
        setLocating(false);
      }
    },
    [selectMutation],
  );

  // Open a shared link like /?place=<id> straight into that place's details.
  const openedShared = useRef(false);
  useEffect(() => {
    if (openedShared.current || authLoading || searchAccessLoading) return;
    openedShared.current = true;
    const id = new URLSearchParams(window.location.search).get("place");
    if (!id) return;
    selectById(id);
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
  const routePlanMarkers: MapMarker[] = useMemo(
    () =>
      routePlaces.map((p, i) => ({
        ...p,
        kind: i === 0 ? "route_first" : i === 1 ? "route_second" : "route_stop",
        routeIndex: i + 1,
        isRouteHighlight: i === 0 || i === 1,
      })),
    [routePlaces],
  );
  const routePlanMode = routePlanMarkers.length > 0;
  const routePlanIds = new Set(routePlanMarkers.map((m) => m.id));

  const markers: MapMarker[] = routePlanMode
    ? [
        ...routePlanMarkers,
        ...routeEvStations
          .filter((s) => !routePlanIds.has(s.id))
          .map((s) => ({ ...s, kind: "evcar" as const, isCompact: true })),
        ...baseMarkers
          .filter((p) => !routePlanIds.has(p.id) && !routeEvIds.has(p.id))
          .map((p) => ({ ...p, isCompact: true })),
      ]
    : tourMarkers.length
      ? tourMarkers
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
              <CustomTourPlaceThumb
                place={stop.place}
                mapsApiKey={tourMapsKey || userKey}
                variant={stop.kind === "ev" ? "ev" : "spot"}
                size="sm"
              />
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
                <div className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  {tourPlan.hotelOptions.map((hotel) => {
                    const isAdded = selectedTourHotels.some(
                      (h) => h.place.id === hotel.place.id,
                    );
                    return (
                      <TourPlanStopPhotoCard
                        key={`hotel-opt-${hotel.place.id}`}
                        place={hotel.place}
                        mapsApiKey={tourMapsKey || userKey}
                        variant="hotel"
                        highlighted={isAdded}
                        rankBadge={
                          <span className="inline-flex items-center gap-1 rounded-full bg-indigo-600/90 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur-xs">
                            H · Rest hotel
                          </span>
                        }
                        distanceBadge={`~${hotel.distanceAlongKm} km (~${hotel.approxHoursFromStart} hrs in)`}
                        onSelect={() => {
                          setTourPanelOpen(false);
                          select(hotel.place);
                        }}
                        actions={
                          <button
                            type="button"
                            aria-pressed={isAdded}
                            onClick={() => toggleTourHotel(hotel)}
                            className={`inline-flex w-full items-center justify-center gap-1 rounded-xl px-2.5 py-1.5 text-[11.5px] font-bold transition-all duration-200 active:scale-[0.98] ${
                              isAdded
                                ? "bg-primary text-primary-foreground shadow-xs hover:brightness-105"
                                : "bg-[#FDF0E3] text-[#8F3A00] hover:bg-[#FADEC4]"
                            }`}
                          >
                            {isAdded ? (
                              <>
                                <CircleCheck className="size-3.5" />
                                <span>Added to route</span>
                              </>
                            ) : (
                              <>
                                <Plus className="size-3.5" />
                                <span>Add hotel</span>
                              </>
                            )}
                          </button>
                        }
                      />
                    );
                  })}
                </div>
              ) : (
                <p className="mt-2 text-xs text-muted-foreground">
                  No highway rest hotels were returned near the midpoint checkpoint.
                </p>
              )}
            </div>
          ) : null}

          <div className="mt-3 space-y-2.5">
            <div className="flex items-center gap-2.5 rounded-xl border border-border bg-card p-2.5 text-xs">
              <span className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-[11px] font-bold text-primary">
                S
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-foreground">Start: Your current location</p>
                <p className="text-muted-foreground">Origin point for your tour route</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {combinedTourStops.map((stop, stopIdx) => {
                const waypointsBefore = combinedTourStops
                  .slice(0, stopIdx)
                  .map((s) => ({ lat: s.place.lat, lng: s.place.lng }));
                const waypointsAfter = combinedTourStops
                  .slice(stopIdx + 1)
                  .map((s) => ({ lat: s.place.lat, lng: s.place.lng }));
                return (
                  <TourPlanStopPhotoCard
                    key={`${stop.kind}-${stop.place.id}`}
                    place={stop.place}
                    mapsApiKey={tourMapsKey || userKey}
                    variant={stop.kind === "ev" ? "ev" : stop.kind === "hotel" ? "hotel" : "spot"}
                    rankBadge={
                      stop.kind === "ev" ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-green-600/90 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur-xs">
                          ⚡ EV Stop
                        </span>
                      ) : stop.kind === "hotel" ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-indigo-600/90 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur-xs">
                          H · Rest Hotel
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-sky-600/90 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur-xs">
                          #{stop.rank} Stop
                        </span>
                      )
                    }
                    distanceBadge={
                      stop.kind === "ev"
                        ? `EV · ${stop.checkpointKm} km mark`
                        : stop.kind === "hotel"
                          ? `Rest hotel · ${stop.distanceAlongKm} km`
                          : `${stop.distanceAlongKm} km along route`
                    }
                    onSelect={() => {
                      setTourPanelOpen(false);
                      select(stop.place);
                    }}
                    actions={
                      stop.kind === "hotel" ? (
                        <div className="flex w-full flex-col gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 w-full gap-1 text-[11px]"
                            onClick={() =>
                              openGoogleMapsDirections(
                                { lat: stop.place.lat, lng: stop.place.lng },
                                waypointsBefore,
                              )
                            }
                          >
                            <Navigation className="size-3" />
                            Drive to hotel
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="default"
                            className="h-7 w-full gap-1 text-[11px]"
                            onClick={() =>
                              openGoogleMapsDirections(
                                { lat: details.lat, lng: details.lng },
                                waypointsAfter,
                                { lat: stop.place.lat, lng: stop.place.lng },
                              )
                            }
                          >
                            <Play className="size-3" />
                            Start after rest
                          </Button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setTourPanelOpen(false);
                            select(stop.place);
                          }}
                          className="inline-flex w-full items-center justify-center gap-1 rounded-xl bg-[#FDF0E3] px-2.5 py-1.5 text-[11.5px] font-bold text-[#8F3A00] transition-all duration-200 hover:bg-[#FADEC4] active:scale-[0.98]"
                        >
                          <span>View details</span>
                        </button>
                      )
                    }
                  />
                );
              })}

              <TourPlanStopPhotoCard
                place={{
                  id: details.id,
                  name: details.name,
                  address: details.address,
                  rating: details.rating,
                  ratingCount: details.ratingCount,
                  primaryType: details.primaryType,
                  photoName: details.photoName || details.photos?.[0]?.name,
                }}
                mapsApiKey={tourMapsKey || userKey}
                variant="destination"
                highlighted
                rankBadge={
                  <span className="inline-flex items-center gap-1 rounded-full bg-orange-700/90 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur-xs">
                    D · Destination
                  </span>
                }
                distanceBadge="Final destination"
                onSelect={() => setTourPanelOpen(false)}
              />
            </div>
          </div>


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
                <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  {tourPlan.destinationSpots.map((spot) => (
                    <TourPlanStopPhotoCard
                      key={`dest-${spot.place.id}`}
                      place={spot.place}
                      mapsApiKey={tourMapsKey || userKey}
                      variant="spot"
                      rankBadge={
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-600/90 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur-xs">
                          #{spot.rank} Must-visit
                        </span>
                      }
                      distanceBadge={`${spot.distanceFromDestKm} km away`}
                      onSelect={() => {
                        setTourPanelOpen(false);
                        select(spot.place);
                      }}
                      actions={
                        <div className="flex w-full items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setTourPanelOpen(false);
                              select(spot.place);
                            }}
                            className="inline-flex flex-1 items-center justify-center rounded-xl bg-[#FDF0E3] px-2 py-1.5 text-[11px] font-bold text-[#8F3A00] transition hover:bg-[#FADEC4]"
                          >
                            Details
                          </button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 gap-1 rounded-xl px-2.5 text-[11px]"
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
                      }
                    />
                  ))}
                </div>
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
    </div>
  ) : null;

  const favoriteItems = useMemo(() => {
    void favVersion;
    return getFavorites();
  }, [favVersion]);

  const favoriteIds = useMemo(
    () => new Set(favoriteItems.map((f) => f.id)),
    [favoriteItems],
  );

  const routePlaceIds = useMemo(
    () => new Set(routePlaces.map((p) => p.id)),
    [routePlaces],
  );

  const CATEGORY_GROUP_KEYS: Record<HomeCategoryId, string[] | null> = {
    nearme: null,
    favourites: null,
    food: ["streetfood", "cafes"],
    hotels: ["stays"],
    shopping: ["shopping"],
    parking: ["parking"],
    ev: ["evcar", "evbike"],
    sights: ["sights"],
  };

  const CATEGORY_SEARCH_QUERY: Partial<Record<HomeCategoryId, string>> = {
    food: "restaurants and street food",
    hotels: "hotels and resorts",
    shopping: "shopping malls and markets",
    parking: "parking lot",
    ev: "EV charging station",
    sights: "tourist attractions and landmarks",
  };

  const CATEGORY_LABEL_MAP: Record<HomeCategoryId, string | undefined> = {
    nearme: undefined,
    favourites: t.catFavourites,
    food: t.catFood,
    hotels: t.catHotels,
    shopping: t.catShopping,
    parking: t.catParking,
    ev: t.catEvCharging,
    sights: t.catMustSee,
  };

  const filteredMarkers: MapMarker[] = useMemo(() => {
    if (routePlanMode) {
      const pinnedRouteStops = markers.filter((m) => typeof m.routeIndex === "number");
      const nearbyRouteMarkers = markers.filter((m) => typeof m.routeIndex !== "number");
      if (activeCategory === "favourites") {
        const favCompact = favoriteItems
          .filter((f) => !routePlanIds.has(f.id))
          .map((f) => ({ ...f, kind: "sights", isCompact: true }));
        return [...pinnedRouteStops, ...favCompact];
      }
      const allowed = CATEGORY_GROUP_KEYS[activeCategory];
      if (!allowed) return markers;
      const filteredNearby = nearbyRouteMarkers.filter(
        (m) => m.kind && allowed.includes(m.kind),
      );
      return [
        ...pinnedRouteStops,
        ...(filteredNearby.length > 0 ? filteredNearby : nearbyRouteMarkers),
      ];
    }
    if (tourMarkers.length || routeEvStations.length) return markers;
    if (activeCategory === "favourites") {
      return favoriteItems.map((f) => ({ ...f, kind: "sights" }));
    }
    const allowed = CATEGORY_GROUP_KEYS[activeCategory];
    if (!allowed) return markers;
    const filtered = markers.filter((m) => m.kind && allowed.includes(m.kind));
    return filtered.length > 0 ? filtered : markers;
  }, [markers, routePlanMode, routePlanIds, tourMarkers.length, routeEvStations.length, activeCategory, favoriteItems]);

  const nearbyPickItems: NearbyPickItem[] = useMemo(() => {
    const refOrigin = userLocation ?? center;
    if (activeCategory === "favourites") {
      return favoriteItems.map((f) => ({
        ...f,
        kind: "sights",
        categoryLabel: t.catFavourites,
        distanceKm: distanceKm(refOrigin, f),
      }));
    }

    const allowed = CATEGORY_GROUP_KEYS[activeCategory];
    const fromNearby: NearbyPickItem[] = [];
    const seen = new Set<string>();

    // Prioritize scenic & popular categories first for "Near me"
    const priorityOrder = ["sights", "streetfood", "cafes", "shopping", "stays", "parking", "evcar", "evbike"];
    const orderedGroups = [...nearby].sort((a, b) => {
      const ia = priorityOrder.indexOf(a.key);
      const ib = priorityOrder.indexOf(b.key);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });

    for (const group of orderedGroups) {
      if (allowed && !allowed.includes(group.key)) continue;
      for (const place of group.places) {
        if (seen.has(place.id)) continue;
        seen.add(place.id);
        fromNearby.push({
          ...place,
          kind: group.key,
          categoryLabel: place.primaryType || group.label,
          distanceKm: distanceKm(refOrigin, place),
        });
      }
    }

    if (fromNearby.length > 0) {
      return fromNearby.sort((a, b) => {
        const scoreA = (a.rating ?? 3.8) - (a.distanceKm ?? 5) * 0.08;
        const scoreB = (b.rating ?? 3.8) - (b.distanceKm ?? 5) * 0.08;
        return scoreB - scoreA;
      });
    }

    // Fallback to live search results so category clicks & searches immediately populate Nearby Picks
    if (results.length > 0) {
      const inferredKind = inferMarkerKind(query);
      return results.map((place) => ({
        ...place,
        kind: inferredKind,
        categoryLabel: place.primaryType || CATEGORY_LABEL_MAP[activeCategory] || "Place",
        distanceKm: resultDistances[place.id] ?? distanceKm(refOrigin, place),
      }));
    }

    return [];
  }, [activeCategory, favoriteItems, nearby, results, resultDistances, query, userLocation, center, t.catFavourites]);

  const handleSelectCategory = useCallback(
    (cat: HomeCategoryId) => {
      setActiveCategory(cat);
      setSeeAllNearby(false);
      if (cat === "favourites") {
        setFavoritesOpen(true);
        return;
      }
      if (cat === "nearme") {
        if (session && !canSearch) {
          requireSearchAccess();
          return;
        }
        setNearMeMode(true);
        if (nearby.length === 0) {
          void loadCurrentLocation(rangeKm, false);
        } else {
          setSheet("half");
        }
        return;
      }
      if (session && !canSearch) {
        requireSearchAccess();
        return;
      }
      const allowed = CATEGORY_GROUP_KEYS[cat];
      const hasMatchingNearby =
        allowed != null &&
        nearby.some((g) => allowed.includes(g.key) && g.places.length > 0);
      if (hasMatchingNearby) {
        setSheet("half");
        return;
      }
      const searchTerm = CATEGORY_SEARCH_QUERY[cat];
      if (searchTerm) {
        runSearch(searchTerm, rangeKm, true);
        setSheet("half");
      }
    },
    [session, canSearch, requireSearchAccess, nearby, loadCurrentLocation, rangeKm],
  );

  const handleToggleFavoriteItem = useCallback((place: PlaceLite) => {
    toggleFavorite(place);
    setFavVersion((v) => v + 1);
  }, []);

  const handleBottomNavSelect = useCallback(
    (tab: BottomNavTab) => {
      setActiveNavTab(tab);
      if (tab === "home") {
        setFullMap(false);
        setSheet("half");
        if (details && details.id !== CURRENT_LOCATION_ID) {
          clearSelection();
        }
      } else if (tab === "explore") {
        setFullMap(false);
        setSheet("half");
        searchInputRef.current?.focus();
      } else if (tab === "seasonal") {
        void navigate({ to: "/seasonal-tours" });
      } else if (tab === "saved") {
        setFavoritesOpen(true);
      } else if (tab === "profile") {
        void navigate({ to: session ? "/account" : "/auth" });
      }
    },
    [details, clearSelection, navigate, session],
  );

  const isDiscoveryHome = !details || details.id === CURRENT_LOCATION_ID;

  const discoverySheetBody = (forceGrid: boolean) => (
    <>
      {depth > 0 || (details && details.id !== CURRENT_LOCATION_ID) || route ? (
        <div className="mb-1.5 flex items-center justify-between gap-2">
          {depth > 0 ? (
            <button
              type="button"
              onClick={() => window.history.back()}
              className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
            >
              <ArrowLeft className="size-3.5" />
              Back
            </button>
          ) : (
            <span />
          )}
          {(details && details.id !== CURRENT_LOCATION_ID) || route ? (
            <button
              type="button"
              onClick={clearSelection}
              aria-label="Close details"
              className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
            >
              <X className="size-3.5" />
              Close
            </button>
          ) : null}
        </div>
      ) : null}

      {tourPanelOpen && details ? (
        tourPlannerPanel
      ) : isDiscoveryHome ? (
        <div className="pb-2">
          <NearbyPicksSection
            items={nearbyPickItems}
            loading={selectMutation.isPending || selectByIdMutation.isPending || searchMutation.isPending}
            favoriteIds={favoriteIds}
            onToggleFavorite={handleToggleFavoriteItem}
            onViewDetails={(item) => select(item)}
            onDiscoverNearMe={() => {
              if (!requireSearchAccess()) return;
              void loadCurrentLocation(rangeKm, false);
            }}
            seeAllExpanded={seeAllNearby}
            onToggleSeeAll={() => {
              setSeeAllNearby((prev) => {
                const next = !prev;
                if (next) setSheet("full");
                return next;
              });
            }}
            rangeKm={rangeKm}
            activeCategoryLabel={CATEGORY_LABEL_MAP[activeCategory]}
            t={t}
            forceGrid={forceGrid}
          />

          {routePanel}

          <SavedTravelPlansBanner
            savedCount={savedTourPlans.length}
            onOpenMaps={() => {
              if (savedTourPlans.length > 0) {
                setSavedPlansOpen(true);
              } else {
                openCustomTourBuilder();
              }
            }}
            onOpenSavedPlans={() => setSavedPlansOpen(true)}
            t={t}
          />
        </div>
      ) : selectMutation.isPending || selectByIdMutation.isPending ? (
        <div className="space-y-3 py-4">
          <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <Loader2 className="size-4 animate-spin text-[#8F3A00]" />
            Gathering parking, hotels &amp; stays, street food and sights…
          </div>
          <div className="ns-skeleton h-40 w-full rounded-2xl" />
          <div className="ns-skeleton h-5 w-2/3 rounded-md" />
          <div className="ns-skeleton h-4 w-1/2 rounded-md" />
        </div>
      ) : (
        <>
          <div className="flex items-start justify-between gap-2.5">
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-[16px] font-extrabold leading-snug text-[#0F172A] sm:text-lg">
                {details.name}
              </h2>
              <p className="mt-0.5 line-clamp-1 text-[11.5px] text-slate-500 sm:text-xs">
                {details.address}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5 pt-0.5">
              <Stars rating={details.rating} />
              {details.ratingCount ? (
                <span className="hidden text-[11px] text-slate-400 sm:inline">
                  ({details.ratingCount.toLocaleString("en-IN")})
                </span>
              ) : null}
            </div>
          </div>

          {/* Single clean horizontally-scrollable action strip on mobile, wraps cleanly on desktop */}
          <div className="ns-no-scrollbar -mx-1 mt-2.5 flex flex-nowrap items-center gap-1.5 overflow-x-auto px-1 pb-1 lg:flex-wrap">
            <Button
              size="sm"
              variant="default"
              className="h-7 shrink-0 gap-1 rounded-full bg-[#8F3A00] px-3 text-[11.5px] font-semibold hover:bg-[#7A3100]"
              onClick={() =>
                openGoogleMapsDirections({ lat: details.lat, lng: details.lng }, routeWaypoints)
              }
            >
              <Play className="size-3" />
              Start
            </Button>
            <Button
              size="sm"
              variant="secondary"
              className="h-7 shrink-0 gap-1 rounded-full px-3 text-[11.5px] font-semibold"
              onClick={() => {
                closeSearchResults();
                routeMutation.mutate({ lat: details.lat, lng: details.lng });
              }}
              disabled={routeMutation.isPending || evRouteMutation.isPending || planRouteMutation.isPending || planTourMutation.isPending}
            >
              {routeMutation.isPending ? (
                <Loader2 className="size-3 animate-spin" />
              ) : (
                <Navigation className="size-3" />
              )}
              Route
            </Button>
            <Button
              size="sm"
              variant={routePlaces.some((x) => x.id === details.id) ? "default" : "outline"}
              className="h-7 shrink-0 gap-1 rounded-full px-3 text-[11.5px] font-semibold"
              aria-pressed={routePlaces.some((x) => x.id === details.id)}
              onClick={() =>
                routePlaces.some((x) => x.id === details.id)
                  ? removeFromRoute(details.id)
                  : addToRoute(details)
              }
            >
              {routePlaces.some((x) => x.id === details.id) ? (
                <X className="size-3" />
              ) : (
                <Plus className="size-3" />
              )}
              {routePlaces.some((x) => x.id === details.id) ? "In route" : "Add"}
            </Button>
            <Button
              size="sm"
              variant={route?.evStation ? "default" : "outline"}
              className="h-7 shrink-0 gap-1 rounded-full px-3 text-[11.5px] font-semibold"
              aria-pressed={Boolean(route?.evStation)}
              onClick={() => {
                closeSearchResults();
                evRouteMutation.mutate(details);
              }}
              disabled={evRouteMutation.isPending || routeMutation.isPending || planRouteMutation.isPending || planTourMutation.isPending || selectMutation.isPending}
            >
              {evRouteMutation.isPending ? <Loader2 className="size-3 animate-spin" /> : <Zap className="size-3" />}
              EV Route
            </Button>
            <Button
              size="sm"
              variant={tourPanelOpen || tourPlan ? "default" : "outline"}
              className="h-7 shrink-0 gap-1 rounded-full px-3 text-[11.5px] font-semibold"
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
                <Loader2 className="size-3 animate-spin" />
              ) : (
                <Compass className="size-3" />
              )}
              Plan tour
            </Button>
            <Button
              size="sm"
              variant={planRouteOn ? "default" : "outline"}
              className="h-7 shrink-0 gap-1 rounded-full px-3 text-[11.5px] font-semibold"
              aria-pressed={planRouteOn}
              onClick={() => {
                closeSearchResults();
                planRouteMutation.mutate(details);
              }}
              disabled={planRouteMutation.isPending || evRouteMutation.isPending || routeMutation.isPending || planTourMutation.isPending}
            >
              {planRouteMutation.isPending ? (
                <Loader2 className="size-3 animate-spin" />
              ) : (
                <RouteIcon className="size-3" />
              )}
              Full route
            </Button>
            <Button
              size="sm"
              variant={saved ? "default" : "outline"}
              className="h-7 shrink-0 gap-1 rounded-full px-3 text-[11.5px] font-semibold"
              aria-pressed={saved}
              onClick={() => {
                toggleFavorite(details);
                setFavVersion((v) => v + 1);
              }}
            >
              <Heart className={`size-3 ${saved ? "fill-current" : ""}`} />
              {saved ? "Saved" : "Save"}
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-7 shrink-0 gap-1 rounded-full px-2.5 text-[11.5px]"
              onClick={() => {
                if (!requireSearchAccess(details.id)) return;
                setNearby([]);
                selectMutation.mutate({ place: details, range: rangeKm, version: ++requestVersion.current });
              }}
              disabled={selectMutation.isPending}
            >
              <RefreshCw className="size-3" />
            </Button>
          </div>

          {details.summary ? (
            <p className="mt-2 text-sm text-foreground/90">{details.summary}</p>
          ) : null}

          <div className="mt-3 rounded-xl border border-border bg-background p-3">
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

          <SharePlaceCard details={details} nearby={nearby} />

          <PromoStrip placeName={details.name} />

          {nearby.map((group) => {
            const Icon = GROUP_ICON[group.key] ?? MapPin;
            if (!group.places.length && !group.error && group.key !== "streetfood") return null;
            return (
              <section key={group.key} className="mt-5">
                <div className="mb-2.5 flex items-center gap-2">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-[#8F3A00]/10 text-[#8F3A00]">
                    <Icon className="size-3.5" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="truncate text-[14.5px] font-extrabold leading-tight text-[#0F172A]">
                      {group.label}
                    </h3>
                    <p className="text-[11px] font-medium text-slate-500">
                      {group.places.length} {group.places.length === 1 ? "spot" : "spots"} within {rangeKm} km
                    </p>
                  </div>
                </div>
                {group.error ? (
                  <p role="alert" className="text-xs text-destructive">{group.error}</p>
                ) : !group.places.length ? (
                  <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-3 text-xs text-slate-500">
                    No street food results found near this place.
                  </p>
                ) : (
                  <div className="ns-no-scrollbar -mx-1 flex snap-x snap-mandatory gap-2.5 overflow-x-auto px-1 pb-2">
                    {group.places.map((p) => (
                      <PlacePickCard
                        key={`${group.key}-${p.id}`}
                        item={{
                          ...p,
                          kind: group.key,
                          categoryLabel: p.primaryType || group.label,
                          distanceKm: distanceKm(details, p),
                        }}
                        isFav={favoriteIds.has(p.id)}
                        onToggleFav={handleToggleFavoriteItem}
                        onViewDetails={(item) => select(item)}
                        viewDetailsLabel={t.viewDetails}
                        gridMode={false}
                      />
                    ))}
                  </div>
                )}
              </section>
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
    </>
  );

  const routeStopsBar = routePlaces.length > 0 ? (
    <div className="pointer-events-auto mt-2 rounded-2xl border border-slate-200/90 bg-white/95 p-2.5 shadow-[var(--shadow-card)] backdrop-blur">
      <div className="flex items-center justify-between gap-2">
        <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <ListOrdered className="size-3.5 text-[#8F3A00]" /> Full route · {routePlaces.length}{" "}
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
            className="h-7 rounded-full bg-[#8F3A00] px-3 text-xs hover:bg-[#7A3100]"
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
            className={`inline-flex max-w-full items-center gap-1 rounded-full border px-2 py-1 text-[11px] font-medium ${
              i === 0
                ? "border-emerald-300 bg-emerald-50/90 text-emerald-950"
                : i === 1
                  ? "border-blue-300 bg-blue-50/90 text-blue-950"
                  : "border-border bg-secondary text-secondary-foreground"
            }`}
          >
            <span
              className={`inline-flex size-4 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white ${
                i === 0 ? "bg-[#059669]" : i === 1 ? "bg-[#2563EB]" : "bg-[#8F3A00]"
              }`}
            >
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
  ) : null;

  return (
    <main className="relative flex h-[100dvh] w-full flex-col overflow-hidden bg-[#FAF8F5]">
      {/* Top Hero Header + Search + Categories (hidden when Full Map is active) */}
      <header
        className={`ns-hero-sky relative z-20 shrink-0 border-b border-slate-200/70 transition-all duration-300 ${
          fullMap ? "hidden" : "block"
        }`}
      >
        <div
          ref={searchContainerRef}
          className="mx-auto w-full max-w-7xl px-3 pb-2 pt-2 sm:px-5 sm:pb-3 sm:pt-3"
        >
          <HomeHeader
            lang={lang}
            langOption={langOption}
            onLangChange={setLang}
            t={t}
            signedIn={Boolean(session)}
            isAdmin={isAdmin}
            hasKey={Boolean(userKey)}
            userName={
              (session?.user?.user_metadata?.full_name as string | undefined)?.trim() ||
              (session?.user?.user_metadata?.name as string | undefined)?.trim() ||
              (session?.user?.user_metadata?.display_name as string | undefined)?.trim() ||
              (session?.user?.email ? session.user.email.split("@")[0] : "")
            }
          />

          <div className="mt-2 sm:mt-3">
            <SearchBar
              query={query}
              onQueryChange={(val) => {
                suppressSuggestionsRef.current = false;
                setQuery(val);
              }}
              onSubmit={(q) => {
                if (session && !canSearch) {
                  requireSearchAccess();
                  return;
                }
                runSearch(q);
              }}
              isSearching={searchMutation.isPending}
              suggestions={suggestions}
              showSuggestions={showSuggestions}
              suggestionsLoading={suggestionsLoading}
              activeSuggestionIndex={activeSuggestionIndex}
              onActiveSuggestionIndexChange={setActiveSuggestionIndex}
              onSelectSuggestion={handleSelectSuggestion}
              onCloseSuggestions={closeSuggestions}
              results={results}
              showResults={showResults}
              resultDistances={resultDistances}
              onTheWayTargetName={onTheWayTargetName}
              onTheWayDetours={onTheWayDetours}
              routePlaceIds={routePlaceIds}
              onSelectResult={select}
              onAddToRoute={addToRoute}
              onCloseResults={closeSearchResults}
              recentSearches={recentSearches}
              onSelectRecent={(item) => {
                if (item.placeId) {
                  setQuery(item.query);
                  selectById(item.placeId);
                } else {
                  runSearch(item.query);
                }
              }}
              onRemoveRecent={(q) => setRecentSearches(removeRecentSearch(q))}
              onClearRecents={() => setRecentSearches(clearRecentSearches())}
              t={t}
              inputRef={searchInputRef}
            />
          </div>

          {routeStopsBar}

          <div className="mt-2 sm:mt-2.5">
            <CategoryChips
              activeCategory={activeCategory}
              onSelectCategory={handleSelectCategory}
              favoritesCount={favoriteItems.length}
              rangeKm={rangeKm}
              ranges={RANGES}
              onChangeRange={changeRange}
              onOpenCustomTour={openCustomTourBuilder}
              t={t}
            />
          </div>

          {error ? (
            <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50/95 px-3 py-1.5 text-xs font-medium text-red-700">
              <span className="inline-flex items-center gap-1.5">
                <AlertTriangle className="size-3.5 shrink-0" />
                {error}
              </span>
              <button
                type="button"
                onClick={() => setError(null)}
                aria-label="Dismiss error"
                className="rounded-full p-0.5 hover:bg-red-100"
              >
                <X className="size-3.5" />
              </button>
            </div>
          ) : null}
        </div>
      </header>

      {/* Main Content: Responsive Split on Desktop (Map + Side Panel) & Interactive Map + Bottom Sheet on Mobile */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Interactive Map Canvas */}
        <div className="relative h-full flex-1">
          <MapView
            center={center}
            main={!routePlanMode && details && details.id !== CURRENT_LOCATION_ID ? details : null}
            markers={filteredMarkers}
            canSearch={Boolean(session) ? canSearch : true}
            onBlockedMapClick={() => {
              requireSearchAccess();
            }}
            onMarkerClick={select}
            onPoiSelect={selectById}
            routePolyline={route?.polyline ?? null}
            threeD={Boolean(details && details.id !== CURRENT_LOCATION_ID)}
            satellite={satellite}
            onSatelliteChange={setSatellite}
            userLocation={userLocation}
            onLocateMe={() => {
              if (!requireSearchAccess()) return;
              void loadCurrentLocation(rangeKm, false);
            }}
            locating={locating}
            fullMap={fullMap}
            onToggleFullMap={() => setFullMap((v) => !v)}
            favoriteIds={favoriteIds}
            onToggleFavorite={handleToggleFavoriteItem}
            enablePreviewCard
            floatingControlsClassName={
              fullMap ? "right-3 top-3 lg:top-auto lg:bottom-8" : "right-3 top-3 lg:top-auto lg:bottom-6"
            }
            extraFloatingControl={<RoadTripsTodayPopup variant="mapControl" />}
          />
        </div>

        {/* Desktop Right Panel (Balanced Side Panel for Nearby Picks / Place Details) */}
        {!fullMap ? (
          <aside className="hidden h-full w-[420px] shrink-0 flex-col border-l border-slate-200/80 bg-white shadow-[-8px_0_30px_-18px_rgba(15,23,42,0.14)] lg:flex xl:w-[460px]">
            <div className="flex-1 overflow-y-auto px-5 py-4">
              {discoverySheetBody(true)}
            </div>
          </aside>
        ) : null}

        {/* Mobile & Tablet Expandable Bottom Sheet */}
        <section
          style={{ height: fullMap ? "0px" : SHEET_H[sheet] }}
          className={`fixed inset-x-0 bottom-[54px] z-20 flex flex-col overflow-hidden rounded-t-3xl border-t border-slate-200/90 bg-white shadow-[var(--shadow-sheet)] transition-[height,opacity] duration-300 ease-out md:bottom-0 lg:hidden ${
            fullMap ? "pointer-events-none border-0 opacity-0" : "opacity-100"
          }`}
        >
          {/* Draggable Sheet Handle */}
          <div
            role="button"
            tabIndex={0}
            aria-label="Drag or tap to resize Nearby Picks panel"
            onPointerDown={(e) => {
              dragStart.current = { y: e.clientY, snap: sheet };
            }}
            onPointerUp={(e) => endDrag(e.clientY)}
            onClick={() =>
              setSheet(sheet === "full" ? "peek" : sheet === "half" ? "full" : "half")
            }
            className="flex shrink-0 cursor-grab touch-none items-center justify-center py-2 active:cursor-grabbing"
          >
            <div className="h-1.5 w-11 rounded-full bg-slate-300/90" />
          </div>

          <div className="mx-auto w-full max-w-3xl flex-1 overflow-y-auto px-3.5 pt-1 pb-4 sm:px-4 sm:pb-6">
            {discoverySheetBody(false)}
          </div>
        </section>
      </div>

      {/* Controlled Sheets for Favourites & Saved Tour Plans */}
      <FavoritesSheet
        onOpenPlace={selectById}
        version={favVersion}
        controlledOpen={favoritesOpen}
        onControlledOpenChange={setFavoritesOpen}
        hideTrigger
      />
      <SavedTourPlansSheet
        plans={savedTourPlans}
        onLoadPlan={handleLoadSavedTourPlan}
        onStartPlan={handleStartSavedTourPlan}
        onDeletePlan={handleDeleteSavedTourPlan}
        controlledOpen={savedPlansOpen}
        onControlledOpenChange={setSavedPlansOpen}
        hideTrigger
      />



      {/* Fixed Mobile Bottom Navigation Bar */}
      {!fullMap ? (
        <BottomNav
          activeTab={activeNavTab}
          onSelectTab={handleBottomNavSelect}
          savedCount={favoriteItems.length + savedTourPlans.length}
          t={t}
        />
      ) : null}
    </main>
  );
}
