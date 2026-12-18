import { useCallback, useEffect, useMemo, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Bookmark,
  Car,
  Check,
  Clock,
  Compass,
  ExternalLink,
  IndianRupee,
  Loader2,
  Lock,
  Map as MapIcon,
  MapPin,
  Navigation,
  ParkingCircle,
  Play,
  Plus,
  RefreshCw,
  Repeat,
  Route as RouteIcon,
  Save,
  Share2,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Trash2,
  Utensils,
  Zap,
} from "lucide-react";
import { MapView } from "@/components/MapView";
import { useSearchAccess } from "@/components/SubscriptionGate";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import {
  computeCustomTourRouteWithKey,
  getNearbyWithKey,
  type NearbyGroup,
  type TourPlanResult,
} from "@/lib/places-direct";
import { getDefaultMapsKey, type PlaceLite } from "@/lib/places.functions";
import { activeUserKey, effectiveMapsKey } from "@/lib/user-key";
import { isAllowedTourHost } from "@/lib/seasonal-tours";
import {
  saveCustomTourDraft,
  saveCustomTourPlan,
  upsertSavedTourPlan,
  type SavedCustomTourPlan,
  type SavedTourPlanRecord,
} from "@/lib/tour-route";
import {
  formatDistanceKm,
  formatDurationMinutes,
  getCategoryLabel,
  getRoadTripAppDeepLink,
  getRoadTripShareUrl,
  shareRoadTrip,
  type RoadTrip,
} from "@/lib/road-trips";
import {
  getRoadTripById,
  saveUserRoadTrip,
  trackRoadTripEvent,
} from "@/lib/road-trips.functions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/road-trips/$tripId")({
  head: ({ params }) => ({
    meta: [
      { title: "Road Trip Route Planner — Namma Spot" },
      { property: "og:url", content: getRoadTripShareUrl(params.tripId) },
    ],
  }),
  component: RoadTripDetailPage,
});

function formatMetersKm(meters?: number): string {
  if (!meters || !Number.isFinite(meters)) return "—";
  return formatDistanceKm(meters / 1000);
}

function formatSecondsDuration(seconds?: number): string {
  if (!seconds || !Number.isFinite(seconds)) return "—";
  return formatDurationMinutes(seconds / 60);
}

function mapTripStopsToPlaces(trip: RoadTrip): PlaceLite[] {
  return trip.stops.map((s) => ({
    id: s.placeId || s.id,
    name: s.stopName,
    address: s.address,
    lat: s.latitude,
    lng: s.longitude,
    rating: 4.5,
    primaryType: s.stopType,
  }));
}

function RoadTripDetailPage() {
  const { tripId } = Route.useParams();
  const navigate = useNavigate();
  const { session } = useAuth();
  const access = useSearchAccess();
  const getTripFn = useServerFn(getRoadTripById);
  const saveTripFn = useServerFn(saveUserRoadTrip);
  const trackFn = useServerFn(trackRoadTripEvent);

  const [allowedHost, setAllowedHost] = useState(true);
  const [stops, setStops] = useState<PlaceLite[]>([]);
  const [stopsInitializedForId, setStopsInitializedForId] = useState<string | null>(null);
  const [departureTime, setDepartureTime] = useState("06:30");
  const [isRoundTrip, setIsRoundTrip] = useState(false);
  const [routeResult, setRouteResult] = useState<TourPlanResult | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [nearbyGroups, setNearbyGroups] = useState<NearbyGroup[]>([]);
  const [nearbyLoading, setNearbyLoading] = useState(false);
  const [activeNearbyTab, setActiveNearbyTab] = useState<string>("all");
  const [copied, setCopied] = useState(false);
  const [isPlanSaved, setIsPlanSaved] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    setAllowedHost(isAllowedTourHost());
  }, []);

  const tripQuery = useQuery({
    queryKey: ["road-trip", "detail", tripId],
    queryFn: () => getTripFn({ data: { id: tripId } }),
  });

  const trip: RoadTrip | null = tripQuery.data ?? null;

  useEffect(() => {
    if (!trip) return;
    void trackFn({
      data: {
        roadTripId: trip.id,
        eventType: "view",
        accessToken: session?.access_token,
      },
    });
    setStops(mapTripStopsToPlaces(trip));
    setStopsInitializedForId(trip.id);
    setRouteResult(null);
    setRouteError(null);
    setIsPlanSaved(false);
    setSavedNotice(null);
  }, [trip?.id]);

  const resolveKey = useCallback(async (): Promise<string> => {
    const direct = activeUserKey() || effectiveMapsKey();
    if (direct) return direct;
    const serverKey = await getDefaultMapsKey().catch(() => "");
    return serverKey || "";
  }, []);

  const calculateRoadRoute = useCallback(
    async (stopsOverride?: PlaceLite[]) => {
      if (!trip) return;
      if (access.isLoading) return;
      if (!access.canSearch) {
        setRouteError(null);
        return;
      }

      const activeStops = stopsOverride ?? stops;
      setRouteLoading(true);
      setRouteError(null);
      try {
        const key = await resolveKey();
        if (!key) {
          setRouteError("Google Maps API key is required to calculate driving directions.");
          return;
        }

        const origin = { lat: trip.startingLat, lng: trip.startingLng };
        const destination: PlaceLite = {
          id: `dest-${trip.id}`,
          name: trip.destination,
          address: trip.destination,
          lat: trip.latitude,
          lng: trip.longitude,
          primaryType: "Destination",
        };

        const selectedStops = isRoundTrip
          ? [
              ...activeStops,
              {
                id: `return-${trip.id}`,
                name: `${trip.startingLocation} (Return)`,
                address: trip.startingLocation,
                lat: trip.startingLat,
                lng: trip.startingLng,
                primaryType: "Start",
              },
            ]
          : activeStops;

        const plan = await computeCustomTourRouteWithKey(key, origin, destination, selectedStops, {
          routeMode: "origin_to_destination",
          includeEV: trip.evFriendly,
          evIntervalKm: 150,
          optimizeOrder: false,
        });

        setRouteResult(plan);
        void trackFn({
          data: {
            roadTripId: trip.id,
            eventType: "route_plan",
            accessToken: session?.access_token,
          },
        });
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : "Could not calculate driving route right now. Please try again.";
        if (msg.toLowerCase().includes("access has ended")) {
          setRouteError(null);
        } else {
          setRouteError(msg);
        }
      } finally {
        setRouteLoading(false);
      }
    },
    [
      trip,
      stops,
      isRoundTrip,
      access.isLoading,
      access.canSearch,
      resolveKey,
      trackFn,
      session?.access_token,
    ],
  );

  const loadNearbyAlongRoute = useCallback(async () => {
    if (!trip || access.isLoading || !access.canSearch) return;
    setNearbyLoading(true);
    try {
      const key = await resolveKey();
      if (!key) return;
      const groups = await getNearbyWithKey(key, trip.latitude, trip.longitude, 15);
      setNearbyGroups(groups);
    } catch {
      // graceful fallback
    } finally {
      setNearbyLoading(false);
    }
  }, [trip, access.isLoading, access.canSearch, resolveKey]);

  useEffect(() => {
    if (!trip || stopsInitializedForId !== trip.id) return;
    if (access.isLoading || !access.canSearch) return;
    void calculateRoadRoute(mapTripStopsToPlaces(trip));
    void loadNearbyAlongRoute();
  }, [trip?.id, stopsInitializedForId, access.isLoading, access.canSearch]);

  const buildSavedTourPayload = useCallback((): SavedCustomTourPlan | null => {
    if (!trip) return null;
    const destinationPlace: PlaceLite = {
      id: `dest-${trip.id}`,
      name: trip.destination,
      address: trip.destination,
      lat: trip.latitude,
      lng: trip.longitude,
      primaryType: "Destination",
    };
    const originCoord = { lat: trip.startingLat, lng: trip.startingLng };
    const fallbackStops = stops.map((place, idx) => ({
      kind: "place" as const,
      place,
      distanceAlongKm: Math.round(
        ((trip.totalDistanceKm || 0) * (idx + 1)) / Math.max(1, stops.length + 1),
      ),
      rank: idx + 1,
    }));

    const distanceMeters =
      routeResult?.distanceMeters ?? Math.round((trip.totalDistanceKm || 0) * 1000);
    const durationSeconds =
      routeResult?.durationSeconds ?? Math.round((trip.estimatedDurationMinutes || 0) * 60);

    return {
      id: `road-trip-${trip.id}`,
      savedAt: new Date().toISOString(),
      destination: destinationPlace,
      origin: originCoord,
      routeMode: "origin_to_destination",
      startAtDestination: false,
      selectedPlaces: stops,
      includeEV: trip.evFriendly,
      optimizeOrder: false,
      plan: {
        distanceMeters,
        durationSeconds,
        distanceText: routeResult?.distanceText ?? formatDistanceKm(trip.totalDistanceKm),
        durationText:
          routeResult?.durationText ?? formatDurationMinutes(trip.estimatedDurationMinutes),
        polyline: routeResult?.polyline ?? "",
        fareEstimates: routeResult?.fareEstimates ?? [],
        tourStops: routeResult?.tourStops?.length ? routeResult.tourStops : fallbackStops,
        topPlaces: routeResult?.topPlaces?.length ? routeResult.topPlaces : stops,
        evStations: routeResult?.evStations ?? [],
        evIntervalKm: routeResult?.evIntervalKm ?? 150,
        includeEV: routeResult?.includeEV ?? trip.evFriendly,
        includeAtDestination: routeResult?.includeAtDestination ?? false,
        destinationSpots: routeResult?.destinationSpots ?? [],
        isLongJourney: routeResult?.isLongJourney ?? durationSeconds > 10 * 3600,
        hotelOptions: routeResult?.hotelOptions ?? [],
        categories: routeResult?.categories ?? ["all"],
        isCustom: true,
        routeMode: "origin_to_destination",
      },
    };
  }, [trip, stops, routeResult]);

  const handleOpenCustomizePlan = useCallback(() => {
    if (!trip) return;
    const payload = buildSavedTourPayload();
    if (payload) {
      saveCustomTourDraft({
        destination: payload.destination,
        origin: payload.origin,
        includeEV: payload.includeEV,
        includeAtDestination: false,
        routeMode: "origin_to_destination",
      });
      saveCustomTourPlan(payload, false);
    }
    void navigate({
      to: "/custom-tour",
      search: {
        destId: `dest-${trip.id}`,
        destName: trip.destination,
        destLat: String(trip.latitude),
        destLng: String(trip.longitude),
        destAddress: trip.destination,
        mode: "origin_to_destination",
        ev: trip.evFriendly ? "1" : "0",
        preloadPlan: "1",
        planName: trip.title,
      },
    });
  }, [trip, buildSavedTourPayload, navigate]);

  const handleViewFullPlanOnMap = useCallback(() => {
    const payload = buildSavedTourPayload();
    if (payload) {
      saveCustomTourPlan(payload, true);
    }
    void navigate({ to: "/" });
  }, [buildSavedTourPayload, navigate]);

  const filteredNearbyPlaces = useMemo(() => {
    if (activeNearbyTab === "all") {
      return nearbyGroups.flatMap((g) =>
        g.places.slice(0, 4).map((p) => ({ ...p, groupLabel: g.label, groupKey: g.key })),
      );
    }
    const found = nearbyGroups.find((g) => g.key === activeNearbyTab);
    return (found?.places ?? []).map((p) => ({
      ...p,
      groupLabel: found?.label ?? activeNearbyTab,
      groupKey: activeNearbyTab,
    }));
  }, [nearbyGroups, activeNearbyTab]);

  const moveStop = (idx: number, dir: -1 | 1) => {
    setStops((prev) => {
      const next = [...prev];
      const target = idx + dir;
      if (target < 0 || target >= next.length) return prev;
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
    setIsPlanSaved(false);
  };

  const addStop = (place: PlaceLite) => {
    setStops((prev) => {
      if (prev.some((p) => p.id === place.id || p.name === place.name)) return prev;
      return [...prev, place];
    });
    setIsPlanSaved(false);
  };

  const handleSaveTrip = async () => {
    if (!trip) return;
    setSavedNotice(null);

    const payload = buildSavedTourPayload();
    if (payload) {
      saveCustomTourPlan(payload, false);
      const record: SavedTourPlanRecord = {
        id: payload.id,
        name: trip.title,
        kind: "custom",
        savedAt: payload.savedAt,
        destination: payload.destination,
        origin: payload.origin,
        routeMode: "origin_to_destination",
        startAtDestination: false,
        includeEV: payload.includeEV,
        optimizeOrder: false,
        selectedPlaces: payload.selectedPlaces,
        plan: payload.plan,
      };
      upsertSavedTourPlan(record);
    }

    try {
      const {
        data: { session: s },
      } = await supabase.auth.getSession();
      if (!s?.access_token) {
        setIsPlanSaved(true);
        setSavedNotice("Tour plan saved to My Saved Plans on this device!");
        return;
      }
      await saveTripFn({
        data: {
          accessToken: s.access_token,
          roadTripId: trip.id,
          title: trip.title,
          startingLocation: trip.startingLocation,
          destination: trip.destination,
          totalDistanceKm: routeResult
            ? routeResult.distanceMeters / 1000
            : trip.totalDistanceKm,
          estimatedDurationMinutes: routeResult
            ? Math.round(routeResult.durationSeconds / 60)
            : trip.estimatedDurationMinutes,
          stops: stops.map((st, idx) => ({
            placeId: st.id,
            stopName: st.name,
            stopType: st.primaryType || "attraction",
            address: st.address || "",
            latitude: st.lat,
            longitude: st.lng,
            sequenceNumber: idx + 1,
            distanceFromPreviousKm: 0,
          })),
          departureTime,
          isRoundTrip,
        },
      });
      void trackFn({
        data: { roadTripId: trip.id, eventType: "save", accessToken: s.access_token },
      });
      setIsPlanSaved(true);
      setSavedNotice("Road trip saved to your account & My Saved Plans!");
    } catch (err) {
      setIsPlanSaved(true);
      setSavedNotice(
        err instanceof Error
          ? `Saved locally (${err.message})`
          : "Tour plan saved to My Saved Plans!",
      );
    }
  };

  const handleShare = async () => {
    if (!trip) return;
    const res = await shareRoadTrip(trip);
    void trackFn({
      data: { roadTripId: trip.id, eventType: "share", accessToken: session?.access_token },
    });
    if (res === "copied") {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  const openGoogleMapsNav = () => {
    if (!trip) return;
    const origin = `${trip.startingLat},${trip.startingLng}`;
    const dest = isRoundTrip ? origin : `${trip.latitude},${trip.longitude}`;
    const waypointsList = stops.map((s) => `${s.lat},${s.lng}`);
    if (isRoundTrip) waypointsList.push(`${trip.latitude},${trip.longitude}`);
    const wp =
      waypointsList.length > 0 ? `&waypoints=${encodeURIComponent(waypointsList.join("|"))}` : "";
    const url = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(dest)}${wp}&travelmode=driving`;
    window.open(url, "_blank", "noopener,noreferrer");
  };

  if (!allowedHost) {
    return (
      <main className="flex min-h-screen w-full items-center justify-center bg-background px-4 text-foreground">
        <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 text-center shadow-sm">
          <Lock className="mx-auto size-7 text-primary" />
          <h1 className="mt-3 text-base font-semibold">Open exclusively in Namma Spot</h1>
          <p className="mt-1.5 text-xs text-muted-foreground">
            Shared road trips open exclusively on <strong>godinexus.com</strong> or in the Namma Spot app.
          </p>
          <div className="mt-4 flex flex-col gap-2">
            <Button asChild size="sm">
              <a href={getRoadTripAppDeepLink(tripId)}>
                <Smartphone className="size-4" /> Open in Namma Spot App
              </a>
            </Button>
            <Button asChild variant="outline" size="sm">
              <a href={getRoadTripShareUrl(tripId)}>
                <ExternalLink className="size-4" /> Open on godinexus.com
              </a>
            </Button>
          </div>
        </div>
      </main>
    );
  }

  if (tripQuery.isLoading) {
    return (
      <main className="flex min-h-screen items-center justify-center">
        <Loader2 className="size-5 animate-spin text-orange-600" />
      </main>
    );
  }

  if (!trip) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-3 px-4 text-center">
        <Car className="size-8 text-muted-foreground" />
        <h1 className="text-base font-semibold">Road trip not found</h1>
        <Button asChild size="sm">
          <Link to="/road-trips">
            <ArrowLeft className="size-4" /> Back to Road Trips Today
          </Link>
        </Button>
      </main>
    );
  }

  const distanceText = routeResult
    ? formatMetersKm(routeResult.distanceMeters)
    : formatDistanceKm(trip.totalDistanceKm);
  const durationText = routeResult
    ? formatSecondsDuration(routeResult.durationSeconds)
    : formatDurationMinutes(trip.estimatedDurationMinutes);

  const displayedTourStops = routeResult?.tourStops?.length
    ? routeResult.tourStops
    : stops.map((place, idx) => ({
        kind: "place" as const,
        place,
        distanceAlongKm: Math.round(
          ((trip.totalDistanceKm || 0) * (idx + 1)) / Math.max(1, stops.length + 1),
        ),
        rank: idx + 1,
      }));

  return (
    <main className="min-h-screen w-full max-w-[100vw] overflow-x-clip bg-background text-foreground">
      <header className="sticky top-0 z-20 border-b border-border bg-card/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-6xl min-w-0 items-center justify-between gap-2 px-3 py-3 sm:px-4">
          <div className="flex min-w-0 items-center gap-2">
            <Button asChild variant="ghost" size="sm" className="shrink-0 gap-1 px-2">
              <Link to="/road-trips">
                <ArrowLeft className="size-4" /> Trips
              </Link>
            </Button>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-bold sm:text-base">{trip.title}</h1>
              <p className="truncate text-[11px] text-muted-foreground">
                {trip.startingLocation} → {trip.destination}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="hidden h-8 gap-1 text-xs md:inline-flex"
              onClick={() => {
                document.getElementById("tour-plan-view")?.scrollIntoView({ behavior: "smooth" });
              }}
            >
              <RouteIcon className="size-3.5 text-orange-600" />
              View Tour Plan
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="hidden h-8 gap-1 border-primary/50 text-xs text-primary hover:bg-primary/10 sm:inline-flex"
              onClick={handleOpenCustomizePlan}
            >
              <SlidersHorizontal className="size-3.5" />
              Customise Plan
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 gap-1 text-xs"
              onClick={() => void handleShare()}
            >
              {copied ? <Check className="size-3.5 text-emerald-600" /> : <Share2 className="size-3.5" />}
              <span className="hidden lg:inline">{copied ? "Copied" : "Share"}</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 gap-1 text-xs"
              onClick={() => void handleSaveTrip()}
            >
              <Bookmark className="size-3.5" />
              <span className="hidden lg:inline">Save</span>
            </Button>
            <Button
              type="button"
              size="sm"
              className="h-8 gap-1 bg-orange-600 text-xs text-white hover:bg-orange-700"
              onClick={openGoogleMapsNav}
            >
              <Navigation className="size-3.5" />
              <span>Start</span>
            </Button>
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-6xl min-w-0 flex-col gap-4 px-3 pb-24 pt-4 sm:px-4 sm:pb-16 lg:grid lg:grid-cols-12">
        {/* Left: Overview + View Tour Plan + Map + Stops */}
        <div className="min-w-0 w-full space-y-4 lg:col-span-7">
          {!access.isLoading && !access.canSearch ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-500/40 bg-amber-50 p-3.5 text-xs text-amber-950">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">Live route recalculation &amp; nearby discovery require active access</p>
                <p className="mt-0.5 text-[11px] text-amber-900/80">
                  You can still view this road trip&apos;s planned stops and start navigation in Google Maps, or subscribe to unlock live route calculation and EV/parking search.
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                className="h-8 shrink-0 bg-amber-600 text-xs text-white hover:bg-amber-700"
                onClick={access.openPremiumSearchPopup}
              >
                <Sparkles className="mr-1 size-3.5" />
                Subscribe
              </Button>
            </div>
          ) : null}

          <div className="min-w-0 w-full overflow-hidden rounded-2xl border border-border bg-card p-3.5 shadow-sm sm:p-4">
            <div className="flex flex-wrap items-center gap-1.5">
              {trip.isSpecialTrip ? (
                <Badge className="bg-orange-600 text-[10px] text-white">
                  <Sparkles className="mr-1 size-2.5" /> Today&apos;s Special
                </Badge>
              ) : null}
              <Badge variant="secondary" className="text-[10px]">
                {getCategoryLabel(trip.category)}
              </Badge>
              {trip.evFriendly ? (
                <Badge variant="outline" className="gap-1 border-emerald-500/40 text-[10px] text-emerald-700">
                  <Zap className="size-2.5" /> EV-Friendly
                </Badge>
              ) : null}
            </div>

            {trip.description ? (
              <div className="mt-2 space-y-2">
                <p className="text-xs leading-relaxed text-muted-foreground">{trip.description}</p>
                {trip.description.includes("Itinerary:") ? (
                  <div className="rounded-xl border border-teal-200 bg-teal-50/60 p-2.5 text-[11px] text-teal-950">
                    <p className="mb-1 font-semibold text-teal-900">Planned Itinerary</p>
                    <ul className="space-y-1">
                      {trip.description
                        .split("Itinerary:")[1]
                        .replace(/\.$/, "")
                        .split("|")
                        .map((item) => item.trim())
                        .filter(Boolean)
                        .map((day, idx) => (
                          <li key={idx} className="flex items-start gap-1.5">
                            <span className="mt-0.5 size-1.5 shrink-0 rounded-full bg-teal-600" />
                            <span>{day}</span>
                          </li>
                        ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            ) : null}

            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-xl bg-muted/40 p-2.5">
                <p className="flex items-center gap-1 text-[10px] text-muted-foreground">
                  <RouteIcon className="size-3 text-orange-600" /> Driving Distance
                </p>
                <p className="mt-0.5 text-sm font-bold">{distanceText}</p>
              </div>
              <div className="rounded-xl bg-muted/40 p-2.5">
                <p className="flex items-center gap-1 text-[10px] text-muted-foreground">
                  <Clock className="size-3 text-orange-600" /> Est. Drive Time
                </p>
                <p className="mt-0.5 text-sm font-bold">{durationText}</p>
              </div>
              <div className="rounded-xl bg-muted/40 p-2.5">
                <p className="flex items-center gap-1 text-[10px] text-muted-foreground">
                  <MapPin className="size-3 text-orange-600" /> Total Stops
                </p>
                <p className="mt-0.5 text-sm font-bold">{stops.length}</p>
              </div>
              <div className="rounded-xl bg-muted/40 p-2.5">
                <p className="text-[10px] text-muted-foreground">Departure</p>
                <Input
                  type="time"
                  value={departureTime}
                  onChange={(e) => setDepartureTime(e.target.value)}
                  className="mt-0.5 h-6 border-0 bg-transparent p-0 text-sm font-bold"
                />
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setIsRoundTrip((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
                  isRoundTrip
                    ? "border-orange-500 bg-orange-50 text-orange-700"
                    : "border-border text-muted-foreground"
                }`}
              >
                <Repeat className="size-3.5" />
                {isRoundTrip ? "Round trip enabled" : "One-way trip"}
              </button>
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 gap-1.5 text-xs"
                  onClick={() => void calculateRoadRoute()}
                  disabled={routeLoading || !access.canSearch}
                >
                  <RefreshCw className={`size-3.5 ${routeLoading ? "animate-spin" : ""}`} />
                  Recalculate Route
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="h-8 gap-1.5 text-xs"
                  onClick={handleOpenCustomizePlan}
                >
                  <SlidersHorizontal className="size-3.5" />
                  Customise Plan
                </Button>
              </div>
            </div>
            {routeError ? (
              <p className="mt-2 text-xs text-destructive">{routeError}</p>
            ) : null}
            {savedNotice ? (
              <p className="mt-2 text-xs font-medium text-emerald-700">{savedNotice}</p>
            ) : null}
          </div>

          {/* Complete Tour Plan View (mirrors the Customised Tour Plan flow) */}
          <section
            id="tour-plan-view"
            className="scroll-mt-20 min-w-0 w-full overflow-hidden rounded-2xl border-2 border-primary/35 bg-card p-3.5 shadow-sm sm:p-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={isPlanSaved ? "default" : "secondary"} className="gap-1">
                    {isPlanSaved ? (
                      <>
                        <Check className="size-3" />
                        Saved Tour Plan
                      </>
                    ) : routeLoading ? (
                      <>
                        <Loader2 className="size-3 animate-spin" />
                        Building Live Route…
                      </>
                    ) : (
                      <>
                        <RouteIcon className="size-3" />
                        Tour Plan Ready
                      </>
                    )}
                  </Badge>
                  <Badge variant="outline" className="text-[10px]">
                    {trip.startingLocation} → {trip.destination}
                  </Badge>
                </div>
                <h2 className="mt-2 text-base font-semibold sm:text-lg">
                  Your Complete Tour Plan
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {stops.length} {stops.length === 1 ? "stop" : "stops"}
                  {routeResult?.evStations?.length
                    ? ` · ${routeResult.evStations.length} EV ${routeResult.evStations.length === 1 ? "station" : "stations"}`
                    : trip.evFriendly
                      ? " · EV-friendly route"
                      : ""}
                  {departureTime ? ` · Departure ${departureTime}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-3 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold">
                <span className="inline-flex items-center gap-1">
                  <RouteIcon className="size-3.5 text-primary" />
                  {distanceText}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="size-3.5 text-primary" />
                  {durationText}
                </span>
              </div>
            </div>

            {/* Ordered itinerary timeline */}
            <ol className="mt-4 space-y-2">
              <li className="flex items-center gap-2.5 rounded-lg border border-border bg-background p-2.5 text-xs">
                <span className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-[11px] font-bold text-primary">
                  S
                </span>
                <span className="font-semibold">
                  Start: {trip.startingLocation}
                  {departureTime ? ` (${departureTime})` : ""}
                </span>
              </li>
              {displayedTourStops.map((stop, idx) => (
                <li
                  key={`plan-${stop.kind}-${stop.place.id}-${idx}`}
                  className="flex items-start gap-2.5 rounded-lg border border-border bg-background p-2.5 text-xs"
                >
                  {stop.kind === "ev" ? (
                    <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-green-600 text-[11px] font-bold text-white">
                      ⚡
                    </span>
                  ) : (
                    <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-sky-600 text-[11px] font-bold text-white">
                      {stop.rank ?? idx + 1}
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
              <li className="flex items-center gap-2.5 rounded-lg border border-border bg-background p-2.5 text-xs">
                <span className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-orange-700 text-[11px] font-bold text-white">
                  D
                </span>
                <span className="font-semibold">
                  Destination:{" "}
                  {isRoundTrip
                    ? `${trip.destination} → ${trip.startingLocation}`
                    : trip.destination}
                </span>
              </li>
            </ol>

            {/* Fare estimates (when live route is computed) */}
            {routeResult?.fareEstimates?.length ? (
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {routeResult.fareEstimates.map((fare) => (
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

            {/* Plan actions matching Customised Tour Plan flow */}
            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-3">
              <Button
                type="button"
                size="sm"
                variant="default"
                className="gap-1.5 text-xs"
                onClick={handleViewFullPlanOnMap}
              >
                <MapIcon className="size-4" />
                View Full Plan on Map
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="gap-1.5 border-primary/50 text-xs text-primary hover:bg-primary/10"
                onClick={handleOpenCustomizePlan}
              >
                <SlidersHorizontal className="size-4" />
                Customise Plan
              </Button>
              <Button
                type="button"
                size="sm"
                variant={isPlanSaved ? "secondary" : "outline"}
                className="gap-1.5 text-xs"
                disabled={isPlanSaved}
                onClick={() => void handleSaveTrip()}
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
                className="gap-1.5 text-xs"
                onClick={openGoogleMapsNav}
              >
                <Play className="size-4" />
                Start in Google Maps
              </Button>
            </div>
          </section>

          {/* Interactive Google Map */}
          <div className="h-[300px] w-full min-w-0 overflow-hidden rounded-2xl border border-border bg-card shadow-sm sm:h-[380px]">
            <MapView
              center={{ lat: trip.latitude, lng: trip.longitude }}
              selected={{
                id: trip.id,
                name: trip.destination,
                address: trip.destination,
                lat: trip.latitude,
                lng: trip.longitude,
              }}
              markers={stops}
              polyline={routeResult?.polyline ?? null}
              waypoints={stops.map((s) => ({ lat: s.lat, lng: s.lng }))}
              userLocation={{ lat: trip.startingLat, lng: trip.startingLng }}
              onSelect={() => {}}
              satellite={false}
              fullMap={false}
              onLocate={() => {}}
              onToggleSatellite={() => {}}
              onToggleFullMap={() => {}}
            />
          </div>

          {/* Ordered Stops Editor */}
          <div id="customize-stops" className="min-w-0 w-full overflow-hidden rounded-2xl border border-border bg-card p-3.5 shadow-sm sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-1.5 text-sm font-semibold">
                <Compass className="size-4 text-orange-600" />
                Planned Route Stops ({stops.length})
              </h2>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 gap-1 px-2 text-xs text-primary"
                onClick={handleOpenCustomizePlan}
              >
                <SlidersHorizontal className="size-3.5" />
                Open in Custom Builder
              </Button>
            </div>
            <ol className="mt-3 space-y-2">
              <li className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
                <span className="size-2 rounded-full bg-emerald-600" /> Start: {trip.startingLocation}
              </li>
              {stops.map((stop, idx) => (
                <li
                  key={stop.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-background px-3 py-2 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">
                      {idx + 1}. {stop.name}
                    </p>
                    {stop.address ? (
                      <p className="truncate text-[11px] text-muted-foreground">{stop.address}</p>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-7"
                      disabled={idx === 0}
                      onClick={() => moveStop(idx, -1)}
                    >
                      <ArrowUp className="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-7"
                      disabled={idx === stops.length - 1}
                      onClick={() => moveStop(idx, 1)}
                    >
                      <ArrowDown className="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-7 text-destructive"
                      onClick={() => {
                        setStops((prev) => prev.filter((_, i) => i !== idx));
                        setIsPlanSaved(false);
                      }}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                </li>
              ))}
              <li className="flex items-center gap-2 rounded-lg bg-orange-50 px-3 py-2 text-xs font-medium text-orange-800">
                <span className="size-2 rounded-full bg-orange-600" />
                Destination: {isRoundTrip ? `${trip.destination} → ${trip.startingLocation}` : trip.destination}
              </li>
            </ol>
          </div>
        </div>

        {/* Right: Places along & near route */}
        <div className="min-w-0 w-full space-y-3 lg:col-span-5">
          <div className="min-w-0 w-full overflow-hidden rounded-2xl border border-border bg-card p-3.5 shadow-sm sm:p-4">
            <h2 className="text-sm font-semibold">Places, EV Chargers &amp; Parking</h2>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              Live Google Places near your destination. Tap <strong>+ Add</strong> to insert a stop, then recalculate route.
            </p>

            <div className="mt-3 flex flex-wrap gap-1.5">
              {[
                { key: "all", label: "All", icon: Compass },
                { key: "car_ev", label: "EV Car", icon: Zap },
                { key: "parking", label: "Parking", icon: ParkingCircle },
                { key: "food", label: "Food", icon: Utensils },
              ].map((t) => {
                const Icon = t.icon;
                const active = activeNearbyTab === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setActiveNearbyTab(t.key)}
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                      active
                        ? "border-orange-600 bg-orange-600 text-white"
                        : "border-border bg-background text-muted-foreground hover:border-orange-300"
                    }`}
                  >
                    <Icon className="size-3" /> {t.label}
                  </button>
                );
              })}
            </div>

            <div className="mt-3 max-h-[520px] w-full min-w-0 space-y-2 overflow-x-hidden overflow-y-auto pr-1">
              {nearbyLoading ? (
                <div className="flex items-center justify-center py-8 text-xs text-muted-foreground">
                  <Loader2 className="mr-2 size-4 animate-spin" /> Finding nearby stops…
                </div>
              ) : filteredNearbyPlaces.length === 0 ? (
                <p className="py-6 text-center text-xs text-muted-foreground">
                  {!access.isLoading && !access.canSearch
                    ? "Subscribe to discover nearby EV chargers, parking, and restaurants."
                    : "No places loaded for this category yet."}
                </p>
              ) : (
                filteredNearbyPlaces.map((place) => {
                  const alreadyAdded = stops.some((s) => s.id === place.id || s.name === place.name);
                  return (
                    <div
                      key={`${place.groupKey}-${place.id}`}
                      className="flex w-full min-w-0 items-center justify-between gap-2 rounded-xl border border-border/70 bg-background p-2.5 text-xs"
                    >
                      <div className="min-w-0 flex-1 overflow-hidden">
                        <p className="truncate font-semibold">{place.name}</p>
                        <p className="truncate text-[11px] text-muted-foreground">
                          {place.groupLabel}
                          {place.rating ? ` · ★ ${place.rating}` : ""}
                        </p>
                        {place.address ? (
                          <p className="line-clamp-2 break-words text-[10px] text-muted-foreground">{place.address}</p>
                        ) : null}
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant={alreadyAdded ? "secondary" : "default"}
                        disabled={alreadyAdded}
                        className={`h-8 shrink-0 gap-1 px-2.5 text-[11px] font-semibold ${
                          alreadyAdded ? "" : "bg-orange-600 text-white hover:bg-orange-700"
                        }`}
                        onClick={() => addStop(place)}
                      >
                        {alreadyAdded ? (
                          <>
                            <Check className="size-3" /> Added
                          </>
                        ) : (
                          <>
                            <Plus className="size-3" /> Add
                          </>
                        )}
                      </Button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Mobile sticky View Plan + Customise + Start bar */}
      <div className="fixed bottom-0 left-0 right-0 z-20 flex items-center gap-2 border-t border-border bg-card/95 px-3 py-2.5 backdrop-blur sm:hidden">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-10 flex-1 gap-1 px-2 text-[11px] font-semibold"
          onClick={() => {
            document.getElementById("tour-plan-view")?.scrollIntoView({ behavior: "smooth" });
          }}
        >
          <RouteIcon className="size-3.5 text-orange-600" />
          View Plan
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-10 flex-1 gap-1 border-primary/50 px-2 text-[11px] font-semibold text-primary"
          onClick={handleOpenCustomizePlan}
        >
          <SlidersHorizontal className="size-3.5" />
          Customise
        </Button>
        <Button
          type="button"
          size="sm"
          className="h-10 flex-1 gap-1 bg-orange-600 px-2 text-[11px] font-semibold text-white hover:bg-orange-700"
          onClick={openGoogleMapsNav}
        >
          <Navigation className="size-3.5" />
          Start Trip
        </Button>
      </div>
    </main>
  );
}
