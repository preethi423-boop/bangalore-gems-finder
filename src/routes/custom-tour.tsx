import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Bookmark,
  Check,
  Clock3,
  Compass,
  IndianRupee,
  Loader2,
  Map as MapIcon,
  MapPin,
  Mountain,
  Navigation,
  Play,
  Plus,
  Route as RouteIcon,
  Save,
  Search,
  Sparkles,
  Star,
  Trash2,
  Waves,
  Zap,
} from "lucide-react";
import { SubscriptionGate, useSearchAccess } from "@/components/SubscriptionGate";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { getDefaultMapsKey, type PlaceLite } from "@/lib/places.functions";
import { activeUserKey, effectiveMapsKey } from "@/lib/user-key";
import {
  computeCustomTourRouteWithKey,
  discoverCustomTourPlacesWithKey,
  searchPlacesWithKey,
  type CustomTourDiscoveryResult,
  type TourPlanResult,
} from "@/lib/places-direct";
import {
  CUSTOM_TOUR_CATEGORIES,
  loadCustomTourDraft,
  deleteSavedTourPlan,
  listSavedTourPlans,
  loadCustomTourPlan,
  saveCustomTourPlan,
  upsertSavedTourPlan,
  type Coordinates,
  type CustomTourCategory,
  type CustomTourCandidate,
  type CustomTourRouteMode,
  type CustomTourScope,
  type SavedCustomTourPlan,
  type SavedTourPlanRecord,
} from "@/lib/tour-route";

type CustomTourSearchParams = {
  destId?: string;
  destName?: string;
  destLat?: string;
  destLng?: string;
  destAddress?: string;
  mode?: CustomTourRouteMode;
  ev?: string;
  preloadPlan?: string;
  planName?: string;
};

export const Route = createFileRoute("/custom-tour")({
  validateSearch: (search: Record<string, unknown>): CustomTourSearchParams => ({
    destId: typeof search.destId === "string" ? search.destId : undefined,
    destName: typeof search.destName === "string" ? search.destName : undefined,
    destLat: typeof search.destLat === "string" ? search.destLat : undefined,
    destLng: typeof search.destLng === "string" ? search.destLng : undefined,
    destAddress: typeof search.destAddress === "string" ? search.destAddress : undefined,
    mode:
      search.mode === "at_destination" || search.mode === "origin_to_destination"
        ? search.mode
        : undefined,
    ev: typeof search.ev === "string" ? search.ev : undefined,
    preloadPlan: typeof search.preloadPlan === "string" ? search.preloadPlan : undefined,
    planName: typeof search.planName === "string" ? search.planName : undefined,
  }),
  component: () => (
    <SubscriptionGate>
      <CustomTourPage />
    </SubscriptionGate>
  ),
});

const BLR: Coordinates = { lat: 12.9716, lng: 77.5946 };

function getBrowserPosition(): Promise<Coordinates> {
  return new Promise((resolve) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      resolve(BLR);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => resolve(BLR),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 },
    );
  });
}

function categoryIcon(key: CustomTourCategory) {
  switch (key) {
    case "hill_stations":
      return <Mountain className="size-3.5" />;
    case "waterfalls":
      return <Waves className="size-3.5" />;
    case "meditation":
      return <Sparkles className="size-3.5" />;
    case "temples":
      return <Compass className="size-3.5" />;
    case "famous":
    default:
      return <Star className="size-3.5" />;
  }
}

function categoryLabel(key: CustomTourCategory): string {
  return CUSTOM_TOUR_CATEGORIES.find((c) => c.key === key)?.shortLabel ?? key;
}

function openExternalGoogleMaps(
  destination: Coordinates,
  waypoints: Coordinates[] = [],
  origin?: Coordinates,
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
      waypoints
        .slice(0, 20)
        .map((w) => `${w.lat},${w.lng}`)
        .join("|"),
    );
  }
  const url = `https://www.google.com/maps/dir/?${params.toString()}`;
  if (typeof window !== "undefined") {
    window.open(url, "_blank", "noopener,noreferrer");
  }
}

function CustomTourPage() {
  const navigate = useNavigate();
  const search = Route.useSearch();
  const access = useSearchAccess();

  // Resolve destination from URL search params or saved session draft
  const initialDraft = useMemo(() => loadCustomTourDraft(), []);

  const [destination, setDestination] = useState<PlaceLite | null>(() => {
    const lat = Number(search.destLat);
    const lng = Number(search.destLng);
    if (search.destId && search.destName && Number.isFinite(lat) && Number.isFinite(lng)) {
      return {
        id: search.destId,
        name: search.destName,
        address: search.destAddress ?? "",
        lat,
        lng,
      };
    }
    return initialDraft?.destination ?? null;
  });

  const [origin, setOrigin] = useState<Coordinates | null>(initialDraft?.origin ?? null);
  const [routeMode, setRouteMode] = useState<CustomTourRouteMode>(() => {
    if (search.mode) return search.mode;
    if (initialDraft?.routeMode) return initialDraft.routeMode;
    if (initialDraft?.includeAtDestination) return "at_destination";
    return "origin_to_destination";
  });
  const [startAtDestination, setStartAtDestination] = useState<boolean>(true);
  const [includeEV, setIncludeEV] = useState<boolean>(
    search.ev === "1" || Boolean(initialDraft?.includeEV),
  );
  const [optimizeOrder, setOptimizeOrder] = useState<boolean>(true);

  const [activeCategory, setActiveCategory] = useState<"all" | CustomTourCategory>("all");
  const [scopeFilter, setScopeFilter] = useState<CustomTourScope>(() =>
    routeMode === "at_destination" ? "at_destination" : "both",
  );
  const [filterText, setFilterText] = useState("");
  const [extraSearchQuery, setExtraSearchQuery] = useState("");
  const [extraResults, setExtraResults] = useState<PlaceLite[]>([]);
  const [extraSearching, setExtraSearching] = useState(false);

  const [destSearchInput, setDestSearchInput] = useState("");
  const [destSearchResults, setDestSearchResults] = useState<PlaceLite[]>([]);
  const [destSearching, setDestSearching] = useState(false);

  const [discovery, setDiscovery] = useState<CustomTourDiscoveryResult | null>(null);
  const [discoverLoading, setDiscoverLoading] = useState(false);
  const [discoverError, setDiscoverError] = useState<string | null>(null);

  const [selectedPlaces, setSelectedPlaces] = useState<PlaceLite[]>([]);
  const [builtPlan, setBuiltPlan] = useState<TourPlanResult | null>(null);
  const [builtPlanOrigin, setBuiltPlanOrigin] = useState<Coordinates | null>(null);
  const [isPlanSaved, setIsPlanSaved] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [buildError, setBuildError] = useState<string | null>(null);
  const builtPlanActionsRef = useRef<HTMLDivElement | null>(null);
  const shouldScrollToActionsRef = useRef(false);
  const [planName, setPlanName] = useState<string>(() => search.planName ?? "");
  const [savedPlans, setSavedPlans] = useState<SavedTourPlanRecord[]>(() =>
    listSavedTourPlans(),
  );
  const [savedPlansOpen, setSavedPlansOpen] = useState(false);

  const resolveApiKey = useCallback(async (): Promise<string> => {
    const direct = activeUserKey() || effectiveMapsKey();
    if (direct) return direct;
    const envKey =
      (import.meta.env.VITE_LOVABLE_CONNECTOR_GOOGLE_MAPS_BROWSER_KEY as string | undefined) ?? "";
    if (envKey) return envKey;
    const serverKey = await getDefaultMapsKey().catch(() => "");
    return serverKey || "";
  }, []);

  // Load any previously saved custom plan for this destination (including handoffs from Road Trips Today)
  useEffect(() => {
    if (!destination) return;
    const saved = loadCustomTourPlan();
    if (!saved || saved.destination.id !== destination.id) return;
    if (selectedPlaces.length === 0 && saved.selectedPlaces?.length) {
      setSelectedPlaces(saved.selectedPlaces);
    }
    if (saved.origin && !origin) {
      setOrigin(saved.origin);
    }
    if ((search.preloadPlan === "1" || !builtPlan) && saved.plan) {
      setBuiltPlan(saved.plan);
      setBuiltPlanOrigin(saved.origin ?? null);
      if (search.planName && !planName) {
        setPlanName(search.planName);
      }
    }
  }, [destination?.id, search.preloadPlan, search.planName]);

  // Discover all famous & must-visit places across all 5 categories
  const runDiscovery = useCallback(
    async (dest: PlaceLite, mode: CustomTourRouteMode) => {
      setDiscoverLoading(true);
      setDiscoverError(null);
      try {
        const key = await resolveApiKey();
        if (!key) {
          setDiscoverError(
            "Google Maps API key is not configured. Open the map page to add your key or try again.",
          );
          return;
        }
        const resolvedOrigin = origin ?? (await getBrowserPosition());
        setOrigin(resolvedOrigin);

        const scope: CustomTourScope =
          mode === "at_destination" ? "at_destination" : "both";
        const result = await discoverCustomTourPlacesWithKey(key, resolvedOrigin, dest, {
          scope,
        });
        setDiscovery(result);
      } catch (err) {
        setDiscoverError(
          err instanceof Error ? err.message : "Could not load famous and must-visit places.",
        );
      } finally {
        setDiscoverLoading(false);
      }
    },
    [origin, resolveApiKey],
  );

  useEffect(() => {
    if (!destination || access.isLoading) return;
    if (!access.canSearch) {
      setDiscoverError(null);
      return;
    }
    void runDiscovery(destination, routeMode);
  }, [destination?.id, routeMode, access.isLoading, access.canSearch]);

  const handleSearchDestination = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = destSearchInput.trim();
    if (!q) return;
    setDestSearching(true);
    try {
      const key = await resolveApiKey();
      if (!key) return;
      const items = await searchPlacesWithKey(key, q);
      setDestSearchResults(items.slice(0, 8));
    } catch {
      setDestSearchResults([]);
    } finally {
      setDestSearching(false);
    }
  };

  const handleExtraPlaceSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = extraSearchQuery.trim();
    if (!q || !destination) return;
    setExtraSearching(true);
    try {
      const key = await resolveApiKey();
      if (!key) return;
      const items = await searchPlacesWithKey(key, `${q} near ${destination.name}`);
      setExtraResults(items.slice(0, 8));
    } catch {
      setExtraResults([]);
    } finally {
      setExtraSearching(false);
    }
  };

  const togglePlace = (place: PlaceLite) => {
    setBuiltPlan(null);
    setBuiltPlanOrigin(null);
    setIsPlanSaved(false);
    setSavedNotice(null);
    setBuildError(null);
    setSelectedPlaces((prev) => {
      const exists = prev.some((p) => p.id === place.id);
      if (exists) return prev.filter((p) => p.id !== place.id);
      if (prev.length >= 20) return prev;
      return [...prev, place];
    });
  };

  const moveSelectedPlace = (index: number, direction: -1 | 1) => {
    setSelectedPlaces((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
    setOptimizeOrder(false);
    setBuiltPlan(null);
    setBuiltPlanOrigin(null);
    setIsPlanSaved(false);
    setSavedNotice(null);
  };

  const persistCustomTourPlan = (plan: TourPlanResult, resolvedOrigin: Coordinates) => {
    if (!destination) return;
    const saved: SavedCustomTourPlan = {
      id: `custom-${Date.now()}`,
      savedAt: new Date().toISOString(),
      destination,
      origin: resolvedOrigin,
      routeMode,
      startAtDestination,
      selectedPlaces,
      includeEV: routeMode === "origin_to_destination" ? includeEV : false,
      optimizeOrder,
      plan: {
        distanceMeters: plan.distanceMeters ?? 0,
        durationSeconds: plan.durationSeconds ?? 0,
        distanceText: plan.distanceText,
        durationText: plan.durationText,
        polyline: plan.polyline,
        fareEstimates: plan.fareEstimates,
        tourStops: plan.tourStops,
        topPlaces: plan.topPlaces,
        evStations: plan.evStations,
        evIntervalKm: plan.evIntervalKm,
        includeEV: plan.includeEV,
        includeAtDestination: plan.includeAtDestination,
        destinationSpots: plan.destinationSpots,
        isLongJourney: plan.isLongJourney,
        hotelOptions: plan.hotelOptions,
        categories: plan.categories,
        isCustom: true,
        routeMode,
      },
    };
    saveCustomTourPlan(saved, true);
    const defaultTitle =
      routeMode === "at_destination"
        ? `${destination.name} — Best Route at Destination`
        : `${destination.name} — Custom Tour`;
    const record: SavedTourPlanRecord = {
      id: saved.id,
      name: planName.trim() || defaultTitle,
      kind: "custom",
      savedAt: saved.savedAt,
      destination,
      origin: resolvedOrigin,
      routeMode,
      startAtDestination,
      includeEV: saved.includeEV,
      optimizeOrder,
      selectedPlaces,
      plan: saved.plan,
    };
    setSavedPlans(upsertSavedTourPlan(record));
    setIsPlanSaved(true);
    setSavedNotice("Your custom tour plan is saved to My Saved Plans and ready!");
  };

  const buildCustomPlanMutation = useMutation({
    mutationFn: async (options?: { saveAfterBuild?: boolean }) => {
      if (!destination) throw new Error("Please select a destination first.");
      if (selectedPlaces.length === 0) {
        throw new Error("Add at least one place to build your custom tour plan.");
      }
      const key = await resolveApiKey();
      if (!key) throw new Error("Google Maps API key is required to build the route.");
      const resolvedOrigin = origin ?? (await getBrowserPosition());
      setOrigin(resolvedOrigin);

      const plan = await computeCustomTourRouteWithKey(
        key,
        resolvedOrigin,
        destination,
        selectedPlaces,
        {
          routeMode,
          includeEV: routeMode === "origin_to_destination" ? includeEV : false,
          optimizeOrder,
          startAtDestination: routeMode === "at_destination" ? startAtDestination : false,
        },
      );
      return { plan, resolvedOrigin, saveAfterBuild: Boolean(options?.saveAfterBuild) };
    },
    onSuccess: ({ plan, resolvedOrigin, saveAfterBuild }) => {
      if (!destination) return;
      shouldScrollToActionsRef.current = true;
      setBuiltPlan(plan);
      setBuiltPlanOrigin(resolvedOrigin);
      setBuildError(null);
      if (saveAfterBuild) {
        persistCustomTourPlan(plan, resolvedOrigin);
      } else {
        setIsPlanSaved(false);
        setSavedNotice(null);
      }
    },
    onError: (err) => {
      setBuildError(
        err instanceof Error ? err.message : "Could not build your custom tour route.",
      );
    },
  });

  useEffect(() => {
    if (!builtPlan || !shouldScrollToActionsRef.current) return;
    shouldScrollToActionsRef.current = false;
    const frameId = requestAnimationFrame(() => {
      builtPlanActionsRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    });
    return () => cancelAnimationFrame(frameId);
  }, [builtPlan]);

  const handleSaveCustomPlan = () => {
    if (!destination || selectedPlaces.length === 0) return;
    if (builtPlan) {
      const resolvedOrigin =
        builtPlanOrigin ?? origin ?? { lat: destination.lat, lng: destination.lng };
      persistCustomTourPlan(builtPlan, resolvedOrigin);
      return;
    }
    buildCustomPlanMutation.mutate({ saveAfterBuild: true });
  };

  const handleViewOnMap = () => {
    if (builtPlan && destination) {
      const existing = loadCustomTourPlan();
      if (
        existing &&
        existing.destination.id === destination.id &&
        existing.plan.polyline === builtPlan.polyline
      ) {
        saveCustomTourPlan(existing, true);
      } else {
        const saved: SavedCustomTourPlan = {
          id: existing?.id ?? `custom-${Date.now()}`,
          savedAt: new Date().toISOString(),
          destination,
          origin: builtPlanOrigin ?? origin ?? { lat: destination.lat, lng: destination.lng },
          routeMode,
          startAtDestination,
          selectedPlaces,
          includeEV: routeMode === "origin_to_destination" ? includeEV : false,
          optimizeOrder,
          plan: {
            distanceMeters: builtPlan.distanceMeters ?? 0,
            durationSeconds: builtPlan.durationSeconds ?? 0,
            distanceText: builtPlan.distanceText,
            durationText: builtPlan.durationText,
            polyline: builtPlan.polyline,
            fareEstimates: builtPlan.fareEstimates,
            tourStops: builtPlan.tourStops,
            topPlaces: builtPlan.topPlaces,
            evStations: builtPlan.evStations,
            evIntervalKm: builtPlan.evIntervalKm,
            includeEV: builtPlan.includeEV,
            includeAtDestination: builtPlan.includeAtDestination,
            destinationSpots: builtPlan.destinationSpots,
            isLongJourney: builtPlan.isLongJourney,
            hotelOptions: builtPlan.hotelOptions,
            categories: builtPlan.categories,
            isCustom: true,
            routeMode,
          },
        };
        saveCustomTourPlan(saved, true);
      }
    }
    navigate({ to: "/" });
  };

  const candidates = discovery?.candidates ?? [];

  const categoryCounts = useMemo(() => {
    const counts: Record<"all" | CustomTourCategory, number> = {
      all: 0,
      famous: 0,
      hill_stations: 0,
      waterfalls: 0,
      temples: 0,
      meditation: 0,
    };
    for (const c of candidates) {
      if (scopeFilter === "at_destination" && c.placement !== "at_destination") continue;
      if (scopeFilter === "along_route" && c.placement !== "along_route") continue;
      counts.all += 1;
      for (const cat of c.categories) {
        counts[cat] += 1;
      }
    }
    return counts;
  }, [candidates, scopeFilter]);

  const filteredCandidates = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    return candidates.filter((c) => {
      if (scopeFilter === "at_destination" && c.placement !== "at_destination") return false;
      if (scopeFilter === "along_route" && c.placement !== "along_route") return false;
      if (activeCategory !== "all" && !c.categories.includes(activeCategory)) return false;
      if (q) {
        const hay = `${c.place.name} ${c.place.address} ${c.place.primaryType ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [candidates, scopeFilter, activeCategory, filterText]);

  const selectedIds = useMemo(
    () => new Set(selectedPlaces.map((p) => p.id)),
    [selectedPlaces],
  );

  const launchBuiltPlanInGoogleMaps = () => {
    if (!builtPlan || !destination) return;
    if (routeMode === "at_destination") {
      const stops = builtPlan.tourStops.map((s) => ({
        lat: s.place.lat,
        lng: s.place.lng,
      }));
      if (stops.length === 0) return;
      const finalDest = stops[stops.length - 1];
      const waypoints = stops.slice(0, -1);
      const startCoord = startAtDestination
        ? { lat: destination.lat, lng: destination.lng }
        : origin ?? undefined;
      openExternalGoogleMaps(finalDest, waypoints, startCoord);
      return;
    }

    openExternalGoogleMaps(
      { lat: destination.lat, lng: destination.lng },
      builtPlan.tourStops.map((s) => ({ lat: s.place.lat, lng: s.place.lng })),
      origin ?? undefined,
    );
  };

  return (
    <div className="min-h-screen w-full max-w-[100vw] overflow-x-clip bg-background text-foreground">
      {/* Top sticky header */}
      <header className="sticky top-0 z-20 border-b border-border bg-card/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="gap-1.5"
              onClick={() => navigate({ to: "/" })}
            >
              <ArrowLeft className="size-4" />
              Back to map
            </Button>
            <div className="min-w-0">
              <h1 className="flex items-center gap-2 truncate text-base font-semibold sm:text-lg">
                <Compass className="size-5 shrink-0 text-primary" />
                Customise My Tour Plan
              </h1>
              {destination ? (
                <p className="truncate text-xs text-muted-foreground">
                  Destination: <span className="font-medium text-foreground">{destination.name}</span>
                  {destination.address ? ` · ${destination.address}` : ""}
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Choose a destination to explore famous &amp; must-visit places
                </p>
              )}
            </div>
          </div>

          {destination ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant={routeMode === "origin_to_destination" ? "default" : "outline"}
                className="gap-1.5 text-xs"
                onClick={() => {
                  setRouteMode("origin_to_destination");
                  setScopeFilter("both");
                  setBuiltPlan(null);
                  setBuiltPlanOrigin(null);
                  setIsPlanSaved(false);
                  setSavedNotice(null);
                }}
              >
                <RouteIcon className="size-3.5" />
                Full Tour Route
              </Button>
              <Button
                type="button"
                size="sm"
                variant={routeMode === "at_destination" ? "default" : "outline"}
                className="gap-1.5 text-xs"
                onClick={() => {
                  setRouteMode("at_destination");
                  setScopeFilter("at_destination");
                  setBuiltPlan(null);
                  setBuiltPlanOrigin(null);
                  setIsPlanSaved(false);
                  setSavedNotice(null);
                }}
              >
                <MapPin className="size-3.5" />
                Best Route at Destination
              </Button>
              <Button
                type="button"
                size="sm"
                variant={savedPlansOpen ? "default" : "outline"}
                className="gap-1.5 text-xs"
                onClick={() => setSavedPlansOpen((v) => !v)}
              >
                <Bookmark className="size-3.5" />
                Saved Plans ({savedPlans.length})
              </Button>
            </div>
          ) : null}
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl overflow-x-clip px-3 py-5 pb-28 sm:px-4">
        {savedPlansOpen ? (
          <section className="mb-5 rounded-2xl border border-border bg-card p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5">
              <div>
                <h2 className="flex items-center gap-1.5 text-base font-semibold">
                  <Bookmark className="size-4 text-primary" />
                  My Saved Tour Plans ({savedPlans.length})
                </h2>
                <p className="text-xs text-muted-foreground">
                  Pull any saved custom or automatic tour plan to view, edit, or start navigation immediately.
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setSavedPlansOpen(false)}
              >
                Close
              </Button>
            </div>
            {savedPlans.length === 0 ? (
              <p className="mt-3 text-xs text-muted-foreground">
                No saved tour plans yet. Build and save a custom or automatic plan to access it anytime.
              </p>
            ) : (
              <ul className="mt-3 grid gap-2.5 sm:grid-cols-2">
                {savedPlans.map((item) => (
                  <li
                    key={item.id}
                    className="flex flex-col justify-between gap-2 rounded-xl border border-border bg-background p-3"
                  >
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <p className="text-sm font-semibold text-foreground">{item.name}</p>
                        <div className="flex items-center gap-1">
                          <Badge variant={item.kind === "custom" ? "default" : "secondary"} className="text-[10px]">
                            {item.kind === "custom" ? "Custom" : "Auto"}
                          </Badge>
                          {item.routeMode === "at_destination" ? (
                            <Badge variant="outline" className="text-[10px]">
                              At destination
                            </Badge>
                          ) : null}
                        </div>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {item.plan.distanceText} · {item.plan.durationText} · {item.plan.tourStops.length}{" "}
                        {item.plan.tourStops.length === 1 ? "stop" : "stops"}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 gap-1 px-2.5 text-xs"
                        onClick={() => {
                          setDestination(item.destination);
                          if (item.origin) setOrigin(item.origin);
                          setRouteMode(item.routeMode);
                          setStartAtDestination(Boolean(item.startAtDestination));
                          setIncludeEV(item.includeEV);
                          setSelectedPlaces(
                            item.selectedPlaces.length > 0
                              ? item.selectedPlaces
                              : item.plan.topPlaces,
                          );
                          setPlanName(item.name);
                          setBuiltPlan(item.plan);
                          setBuiltPlanOrigin(item.origin ?? null);
                          setIsPlanSaved(true);
                          setSavedNotice(`Loaded saved plan "${item.name}".`);
                          setSavedPlansOpen(false);
                        }}
                      >
                        Load plan
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="default"
                        className="h-7 gap-1 px-2.5 text-xs"
                        onClick={() => {
                          const stops = item.plan.tourStops.map((s) => ({
                            lat: s.place.lat,
                            lng: s.place.lng,
                          }));
                          if (item.routeMode === "at_destination" && stops.length > 0) {
                            openExternalGoogleMaps(
                              stops[stops.length - 1],
                              stops.slice(0, -1),
                              item.startAtDestination
                                ? { lat: item.destination.lat, lng: item.destination.lng }
                                : item.origin ?? undefined,
                            );
                          } else {
                            openExternalGoogleMaps(
                              { lat: item.destination.lat, lng: item.destination.lng },
                              stops,
                              item.origin ?? undefined,
                            );
                          }
                        }}
                      >
                        <Play className="size-3" />
                        Start
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="ml-auto h-7 px-2 text-xs text-muted-foreground hover:text-destructive"
                        onClick={() => setSavedPlans(deleteSavedTourPlan(item.id))}
                        aria-label={`Delete ${item.name}`}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : null}
        {/* Destination picker fallback if user opened /custom-tour directly */}
        {!destination ? (
          <div className="mx-auto max-w-xl rounded-2xl border border-border bg-card p-6 shadow-sm">
            <h2 className="text-lg font-semibold">Where are you planning to travel?</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Search a city, hill station, temple town, or tourist destination to see all famous
              places, waterfalls, temples, hill stations, and meditation spots.
            </p>
            <form onSubmit={handleSearchDestination} className="mt-4 flex gap-2">
              <Input
                value={destSearchInput}
                onChange={(e) => setDestSearchInput(e.target.value)}
                placeholder="e.g. Coorg, Ooty, Mysuru, Gokarna, Chikmagalur..."
              />
              <Button type="submit" disabled={destSearching} className="gap-1.5">
                {destSearching ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Search className="size-4" />
                )}
                Search
              </Button>
            </form>
            {destSearchResults.length > 0 ? (
              <ul className="mt-4 space-y-2">
                {destSearchResults.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background p-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{item.name}</p>
                      <p className="truncate text-xs text-muted-foreground">{item.address}</p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        setDestination(item);
                        setDestSearchResults([]);
                      }}
                    >
                      Select
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : (
          <div className="flex w-full min-w-0 flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_360px]">
            {/* LEFT COLUMN: Category explorer + discovered places */}
            <div className="w-full min-w-0 space-y-4">
              {/* Built Plan Result Banner (appears after building the tour plan) */}
              {builtPlan ? (
                <section className="rounded-2xl border-2 border-primary/40 bg-card p-4 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={isPlanSaved ? "default" : "secondary"} className="gap-1">
                          {isPlanSaved ? (
                            <>
                              <Check className="size-3" />
                              Saved Custom Plan
                            </>
                          ) : (
                            <>
                              <RouteIcon className="size-3" />
                              Plan Ready — Review &amp; Save
                            </>
                          )}
                        </Badge>
                        <Badge variant="secondary">
                          {routeMode === "at_destination"
                            ? `Best route at ${destination.name}`
                            : `Custom tour to ${destination.name}`}
                        </Badge>
                      </div>
                      <h2 className="mt-2 text-lg font-semibold">
                        Your Complete Custom Tour Plan
                      </h2>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {builtPlan.topPlaces.length} custom{" "}
                        {builtPlan.topPlaces.length === 1 ? "place" : "places"}
                        {builtPlan.includeEV
                          ? ` · ${builtPlan.evStations.length} EV ${builtPlan.evStations.length === 1 ? "station" : "stations"}`
                          : ""}
                        {optimizeOrder ? " · Best route order optimized" : " · Custom stop order"}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex items-center gap-3 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold">
                        <span className="inline-flex items-center gap-1">
                          <RouteIcon className="size-3.5 text-primary" />
                          {builtPlan.distanceText}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock3 className="size-3.5 text-primary" />
                          {builtPlan.durationText}
                        </span>
                      </div>
                    </div>
                  </div>

                  {savedNotice ? (
                    <p className="mt-2 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                      {savedNotice}
                    </p>
                  ) : null}

                  {/* Ordered itinerary stops */}
                  <ol className="mt-4 space-y-2">
                    <li className="flex items-center gap-2.5 rounded-lg border border-border bg-background p-2.5 text-xs">
                      <span className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-[11px] font-bold text-primary">
                        S
                      </span>
                      <span className="font-semibold">
                        Start:{" "}
                        {routeMode === "at_destination" && startAtDestination
                          ? destination.name
                          : "Your current location"}
                      </span>
                    </li>
                    {builtPlan.tourStops.map((stop) => (
                      <li
                        key={`built-${stop.kind}-${stop.place.id}`}
                        className="flex items-start gap-2.5 rounded-lg border border-border bg-background p-2.5 text-xs"
                      >
                        {stop.kind === "ev" ? (
                          <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-green-600 text-[11px] font-bold text-white">
                            ⚡
                          </span>
                        ) : (
                          <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-sky-600 text-[11px] font-bold text-white">
                            {stop.rank}
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="font-semibold text-foreground">{stop.place.name}</p>
                            <Badge variant="secondary" className="text-[10px]">
                              {stop.kind === "ev"
                                ? `EV · ${stop.checkpointKm} km mark`
                                : `~${stop.distanceAlongKm} km along route`}
                            </Badge>
                          </div>
                          {stop.place.address ? (
                            <p className="mt-0.5 text-muted-foreground">{stop.place.address}</p>
                          ) : null}
                        </div>
                      </li>
                    ))}
                    {routeMode === "origin_to_destination" ? (
                      <li className="flex items-center gap-2.5 rounded-lg border border-border bg-background p-2.5 text-xs">
                        <span className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-orange-700 text-[11px] font-bold text-white">
                          D
                        </span>
                        <span className="font-semibold">Destination: {destination.name}</span>
                      </li>
                    ) : null}
                  </ol>

                  {/* Fare estimates */}
                  {builtPlan.fareEstimates?.length ? (
                    <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {builtPlan.fareEstimates.map((fare) => (
                        <div
                          key={fare.type}
                          className="rounded-lg border border-border bg-background px-3 py-2"
                        >
                          <p className="text-[11px] text-muted-foreground">{fare.type}</p>
                          <p className="mt-0.5 flex items-center gap-0.5 text-xs font-semibold">
                            <IndianRupee className="size-3 text-primary" />
                            {fare.estimateText.replace("₹", "").replace("–₹", "–")}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : null}

                  <div
                    ref={builtPlanActionsRef}
                    className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-3 scroll-mt-28"
                  >
                    <Button
                      type="button"
                      size="sm"
                      variant="default"
                      className="gap-1.5"
                      onClick={handleViewOnMap}
                    >
                      <MapIcon className="size-4" />
                      View full plan on Map
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={isPlanSaved ? "secondary" : "outline"}
                      className="gap-1.5"
                      disabled={isPlanSaved}
                      onClick={handleSaveCustomPlan}
                    >
                      {isPlanSaved ? (
                        <>
                          <Check className="size-4" />
                          Saved to My Plans
                        </>
                      ) : (
                        <>
                          <Save className="size-4" />
                          Save Plan
                        </>
                      )}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      className="gap-1.5"
                      onClick={launchBuiltPlanInGoogleMaps}
                    >
                      <Play className="size-4" />
                      Start in Google Maps
                    </Button>
                  </div>
                </section>
              ) : null}

              {/* Category selector bar */}
              <section className="w-full min-w-0 overflow-hidden rounded-2xl border border-border bg-card p-4 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold">
                      Explore Famous &amp; Must-Visit Places
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Pick places across hill stations, famous spots, waterfalls, temples, and
                      meditation places, then build your tour plan to review and save it.
                    </p>
                  </div>
                  {routeMode === "origin_to_destination" ? (
                    <div className="flex items-center gap-1 rounded-lg border border-border bg-background p-1 text-xs">
                      <button
                        type="button"
                        onClick={() => setScopeFilter("both")}
                        className={`rounded-md px-2.5 py-1 font-medium transition ${
                          scopeFilter === "both"
                            ? "bg-primary text-primary-foreground"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        All
                      </button>
                      <button
                        type="button"
                        onClick={() => setScopeFilter("at_destination")}
                        className={`rounded-md px-2.5 py-1 font-medium transition ${
                          scopeFilter === "at_destination"
                            ? "bg-primary text-primary-foreground"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        At destination
                      </button>
                      <button
                        type="button"
                        onClick={() => setScopeFilter("along_route")}
                        className={`rounded-md px-2.5 py-1 font-medium transition ${
                          scopeFilter === "along_route"
                            ? "bg-primary text-primary-foreground"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        Along the way
                      </button>
                    </div>
                  ) : null}
                </div>

                {/* Category pills */}
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant={activeCategory === "all" ? "default" : "outline"}
                    className="gap-1.5 text-xs"
                    onClick={() => setActiveCategory("all")}
                  >
                    All places
                    <Badge
                      variant={activeCategory === "all" ? "secondary" : "outline"}
                      className="ml-0.5 px-1.5 text-[10px]"
                    >
                      {categoryCounts.all}
                    </Badge>
                  </Button>
                  {CUSTOM_TOUR_CATEGORIES.map((cat) => {
                    const active = activeCategory === cat.key;
                    return (
                      <Button
                        key={cat.key}
                        type="button"
                        size="sm"
                        variant={active ? "default" : "outline"}
                        className="gap-1.5 text-xs"
                        onClick={() => setActiveCategory(cat.key)}
                      >
                        {categoryIcon(cat.key)}
                        {cat.label}
                        <Badge
                          variant={active ? "secondary" : "outline"}
                          className="ml-0.5 px-1.5 text-[10px]"
                        >
                          {categoryCounts[cat.key]}
                        </Badge>
                      </Button>
                    );
                  })}
                </div>

                {/* Filter + custom search */}
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div className="relative min-w-0">
                    <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      value={filterText}
                      onChange={(e) => setFilterText(e.target.value)}
                      placeholder="Filter discovered places..."
                      className="w-full pl-9 text-xs"
                    />
                  </div>
                  <form onSubmit={handleExtraPlaceSearch} className="flex min-w-0 gap-1.5">
                    <Input
                      value={extraSearchQuery}
                      onChange={(e) => setExtraSearchQuery(e.target.value)}
                      placeholder={`Search & add any spot near ${destination.name}...`}
                      className="min-w-0 flex-1 text-xs"
                    />
                    <Button
                      type="submit"
                      size="sm"
                      variant="secondary"
                      disabled={extraSearching}
                      className="shrink-0 gap-1"
                    >
                      {extraSearching ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <Plus className="size-3.5" />
                      )}
                      Find
                    </Button>
                  </form>
                </div>

                {/* Extra search results */}
                {extraResults.length > 0 ? (
                  <div className="mt-3 rounded-xl border border-primary/30 bg-primary/5 p-3">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold">Search results to add</p>
                      <button
                        type="button"
                        onClick={() => setExtraResults([])}
                        className="text-[11px] text-muted-foreground hover:text-foreground"
                      >
                        Clear
                      </button>
                    </div>
                    <div className="mt-2 max-h-[140px] space-y-2 overflow-y-scroll pr-1 [scrollbar-gutter:stable]">
                      {extraResults.map((place) => {
                        const added = selectedIds.has(place.id);
                        return (
                          <div
                            key={`extra-${place.id}`}
                            className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card p-2.5"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-xs font-semibold">{place.name}</p>
                              <p className="truncate text-[11px] text-muted-foreground">
                                {place.address}
                              </p>
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              variant={added ? "default" : "outline"}
                              className="h-7 shrink-0 gap-1 px-2.5 text-xs"
                              onClick={() => togglePlace(place)}
                            >
                              {added ? (
                                <>
                                  <Check className="size-3.5" />
                                  Added
                                </>
                              ) : (
                                <>
                                  <Plus className="size-3.5" />
                                  Add
                                </>
                              )}
                            </Button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : null}
              </section>

              {/* Places Grid */}
              {discoverLoading ? (
                <div className="flex items-center justify-center gap-2 rounded-2xl border border-border bg-card p-10 text-sm text-muted-foreground">
                  <Loader2 className="size-5 animate-spin text-primary" />
                  Loading famous places, hill stations, waterfalls, temples &amp; meditation
                  places…
                </div>
              ) : discoverError ? (
                <div className="rounded-2xl border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive">
                  {discoverError}
                </div>
              ) : filteredCandidates.length === 0 ? (
                <div className="rounded-2xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
                  No places matched this filter. Try selecting <strong>All places</strong> or use
                  the search bar above to add any place manually.
                </div>
              ) : (
                <div className="w-full min-w-0 overflow-hidden rounded-2xl border border-border bg-card/60 p-2.5 shadow-sm">
                  <div className="mb-2 flex items-center justify-between gap-2 px-1 text-[11px] text-muted-foreground">
                    <span>
                      {filteredCandidates.length}{" "}
                      {filteredCandidates.length === 1 ? "place" : "places"} available
                    </span>
                    {filteredCandidates.length > 2 ? (
                      <span>Scroll to browse more</span>
                    ) : null}
                  </div>
                  <div
                    className="max-h-[340px] min-w-0 w-full space-y-2.5 overflow-x-hidden overflow-y-scroll pr-1.5 [scrollbar-gutter:stable]"
                    aria-label="Selectable tour places"
                  >
                  {filteredCandidates.map((cand: CustomTourCandidate) => {
                    const added = selectedIds.has(cand.place.id);
                    return (
                      <article
                        key={cand.place.id}
                        className={`w-full min-w-0 overflow-hidden flex flex-col justify-between rounded-xl border p-3 transition ${
                          added
                            ? "border-primary bg-primary/5 shadow-sm"
                            : "border-border bg-card hover:border-primary/40"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex min-w-0 items-start justify-between gap-2">
                            <h3 className="min-w-0 flex-1 break-words [overflow-wrap:anywhere] text-sm font-semibold leading-snug text-foreground">
                              {cand.place.name}
                            </h3>
                            <Button
                              type="button"
                              size="sm"
                              variant={added ? "default" : "outline"}
                              className="h-7 shrink-0 gap-1 px-2.5 text-xs"
                              aria-pressed={added}
                              onClick={() => togglePlace(cand.place)}
                            >
                              {added ? (
                                <>
                                  <Check className="size-3.5" />
                                  Added
                                </>
                              ) : (
                                <>
                                  <Plus className="size-3.5" />
                                  Add
                                </>
                              )}
                            </Button>
                          </div>

                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            {cand.categories.map((cat) => (
                              <Badge
                                key={`${cand.place.id}-${cat}`}
                                variant="secondary"
                                className="gap-1 text-[10px]"
                              >
                                {categoryIcon(cat)}
                                {categoryLabel(cat)}
                              </Badge>
                            ))}
                            <Badge variant="outline" className="text-[10px]">
                              {cand.placement === "at_destination"
                                ? `${cand.distanceFromDestKm} km from ${destination.name}`
                                : cand.distanceAlongKm !== undefined
                                  ? `~${cand.distanceAlongKm} km along route`
                                  : "Along route"}
                            </Badge>
                          </div>

                          {cand.place.address ? (
                            <p className="mt-2 line-clamp-2 text-xs text-muted-foreground">
                              {cand.place.address}
                            </p>
                          ) : null}
                        </div>

                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2 text-xs">
                          <div className="flex items-center gap-1.5">
                            {cand.place.rating ? (
                              <span className="inline-flex items-center gap-1 font-medium text-foreground">
                                <Star className="size-3.5 fill-amber-400 text-amber-400" />
                                {cand.place.rating.toFixed(1)}
                              </span>
                            ) : (
                              <span className="text-muted-foreground">Unrated</span>
                            )}
                            {cand.place.ratingCount ? (
                              <span className="text-[11px] text-muted-foreground">
                                ({cand.place.ratingCount.toLocaleString("en-IN")} reviews)
                              </span>
                            ) : null}
                          </div>
                          {cand.place.primaryType ? (
                            <span className="truncate text-[11px] text-muted-foreground">
                              {cand.place.primaryType}
                            </span>
                          ) : null}
                        </div>
                      </article>
                    );
                  })}
                  </div>
                </div>
              )}
            </div>

            {/* RIGHT COLUMN: Sticky Custom Plan Builder & Save Panel */}
            <aside className="min-w-0 w-full lg:sticky lg:top-20 lg:self-start">
              <div className="min-w-0 w-full overflow-hidden rounded-2xl border border-border bg-card p-4 shadow-sm">
                <div className="flex min-w-0 items-center justify-between gap-2 border-b border-border pb-3">
                  <div>
                    <h2 className="text-base font-semibold">Your Custom Plan</h2>
                    <p className="text-xs text-muted-foreground">
                      {selectedPlaces.length} {selectedPlaces.length === 1 ? "place" : "places"}{" "}
                      selected (max 20)
                    </p>
                  </div>
                  {selectedPlaces.length > 0 ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2 text-xs text-muted-foreground hover:text-destructive"
                      onClick={() => {
                        setSelectedPlaces([]);
                        setBuiltPlan(null);
                        setBuiltPlanOrigin(null);
                        setIsPlanSaved(false);
                        setSavedNotice(null);
                      }}
                    >
                      Clear all
                    </Button>
                  ) : null}
                </div>

                {/* Route options */}
                <div className="mt-3 min-w-0 space-y-2.5 rounded-xl border border-border bg-background p-3 text-xs">
                  <label className="flex min-w-0 cursor-pointer items-center justify-between gap-3">
                    <span className="min-w-0 flex-1 font-medium leading-snug">
                      Find best optimized route order
                    </span>
                    <input
                      type="checkbox"
                      checked={optimizeOrder}
                      onChange={(e) => {
                        setOptimizeOrder(e.target.checked);
                        setBuiltPlan(null);
                        setBuiltPlanOrigin(null);
                        setIsPlanSaved(false);
                        setSavedNotice(null);
                      }}
                      className="size-4 shrink-0 cursor-pointer accent-primary"
                    />
                  </label>

                  {routeMode === "origin_to_destination" ? (
                    <label className="flex min-w-0 cursor-pointer items-center justify-between gap-3">
                      <span className="inline-flex min-w-0 flex-1 items-center gap-1.5 font-medium leading-snug">
                        <Zap className="size-3.5 shrink-0 text-green-600" />
                        <span className="min-w-0 break-words">Add EV stations (every 150 km)</span>
                      </span>
                      <input
                        type="checkbox"
                        checked={includeEV}
                        onChange={(e) => {
                          setIncludeEV(e.target.checked);
                          setBuiltPlan(null);
                          setBuiltPlanOrigin(null);
                          setIsPlanSaved(false);
                          setSavedNotice(null);
                        }}
                        className="size-4 shrink-0 cursor-pointer accent-primary"
                      />
                    </label>
                  ) : (
                    <label className="flex min-w-0 cursor-pointer items-center justify-between gap-3">
                      <span className="inline-flex min-w-0 flex-1 items-center gap-1.5 font-medium leading-snug">
                        <Navigation className="size-3.5 shrink-0 text-primary" />
                        <span className="min-w-0 break-words">Start route at {destination.name}</span>
                      </span>
                      <input
                        type="checkbox"
                        checked={startAtDestination}
                        onChange={(e) => {
                          setStartAtDestination(e.target.checked);
                          setBuiltPlan(null);
                          setBuiltPlanOrigin(null);
                          setIsPlanSaved(false);
                          setSavedNotice(null);
                        }}
                        className="size-4 shrink-0 cursor-pointer accent-primary"
                      />
                    </label>
                  )}
                </div>

                {/* Selected places list */}
                {selectedPlaces.length === 0 ? (
                  <div className="mt-3 rounded-xl border border-dashed border-border p-5 text-center text-xs text-muted-foreground">
                    Tap <strong>+ Add</strong> on any hill station, famous spot, waterfall, temple,
                    or meditation place to build your custom tour plan.
                  </div>
                ) : (
                  <ol className="mt-3 max-h-[116px] min-w-0 w-full space-y-2 overflow-x-hidden overflow-y-scroll pr-1 [scrollbar-gutter:stable]">
                    {selectedPlaces.map((place, idx) => (
                      <li
                        key={`sel-${place.id}`}
                        className="flex min-w-0 w-full items-center gap-2 rounded-lg border border-border bg-background p-2 text-xs"
                      >
                        <span className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-[11px] font-bold text-primary">
                          {idx + 1}
                        </span>
                        <div className="min-w-0 flex-1 overflow-hidden">
                          <p className="line-clamp-2 break-words [overflow-wrap:anywhere] font-medium leading-snug text-foreground">{place.name}</p>
                          {place.rating ? (
                            <p className="text-[10px] text-muted-foreground">
                              ★ {place.rating.toFixed(1)}
                            </p>
                          ) : null}
                        </div>
                        <div className="flex shrink-0 items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => moveSelectedPlace(idx, -1)}
                            disabled={idx === 0}
                            aria-label="Move up"
                            className="rounded p-1 text-muted-foreground hover:bg-secondary disabled:opacity-30"
                          >
                            <ArrowUp className="size-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveSelectedPlace(idx, 1)}
                            disabled={idx === selectedPlaces.length - 1}
                            aria-label="Move down"
                            className="rounded p-1 text-muted-foreground hover:bg-secondary disabled:opacity-30"
                          >
                            <ArrowDown className="size-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => togglePlace(place)}
                            aria-label={`Remove ${place.name}`}
                            className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ol>
                )}

                {buildError ? (
                  <p className="mt-3 rounded-lg border border-destructive/40 bg-destructive/5 p-2.5 text-xs text-destructive">
                    {buildError}
                  </p>
                ) : null}

                <div className="mt-3">
                  <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
                    Plan name (optional)
                  </label>
                  <Input
                    value={planName}
                    onChange={(e) => {
                      setPlanName(e.target.value);
                      setIsPlanSaved(false);
                      setSavedNotice(null);
                    }}
                    placeholder={
                      routeMode === "at_destination"
                        ? `${destination.name} — Best Route at Destination`
                        : `${destination.name} — Custom Tour`
                    }
                    className="h-8 text-xs"
                  />
                </div>

                <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                  <Button
                    type="button"
                    size="default"
                    variant="default"
                    className="w-full flex-1 gap-2"
                    disabled={selectedPlaces.length === 0 || buildCustomPlanMutation.isPending}
                    onClick={() => buildCustomPlanMutation.mutate({ saveAfterBuild: false })}
                  >
                    {buildCustomPlanMutation.isPending &&
                    !buildCustomPlanMutation.variables?.saveAfterBuild ? (
                      <>
                        <Loader2 className="size-4 animate-spin" />
                        Building best route…
                      </>
                    ) : (
                      <>
                        <RouteIcon className="size-4" />
                        Build Tour Plan
                      </>
                    )}
                  </Button>
                  <Button
                    type="button"
                    size="default"
                    variant={isPlanSaved ? "secondary" : "outline"}
                    className="w-full gap-2 sm:w-auto"
                    disabled={
                      selectedPlaces.length === 0 ||
                      isPlanSaved ||
                      buildCustomPlanMutation.isPending
                    }
                    onClick={handleSaveCustomPlan}
                  >
                    {buildCustomPlanMutation.isPending &&
                    buildCustomPlanMutation.variables?.saveAfterBuild ? (
                      <>
                        <Loader2 className="size-4 animate-spin" />
                        Saving plan…
                      </>
                    ) : isPlanSaved ? (
                      <>
                        <Check className="size-4" />
                        Saved
                      </>
                    ) : (
                      <>
                        <Save className="size-4" />
                        Save Plan
                      </>
                    )}
                  </Button>
                </div>
              </div>
            </aside>
          </div>
        )}
      </main>
    </div>
  );
}
