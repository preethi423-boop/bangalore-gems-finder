import { useCallback, useEffect, useMemo, useState } from "react";
import { createFileRoute, Link, Outlet, useMatch, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowLeft,
  Car,
  Check,
  Clock,
  Compass,
  Loader2,
  MapPin,
  Navigation,
  Route as RouteIcon,
  Share2,
  Sparkles,
  Tag,
  Users,
  Zap,
} from "lucide-react";
import {
  ROAD_TRIP_CATEGORIES,
  formatDistanceKm,
  formatDurationMinutes,
  getCategoryLabel,
  shareRoadTrip,
  type RoadTrip,
  type RoadTripCategory,
} from "@/lib/road-trips";
import { getRoadTripsFeatureStatus, listRoadTripsToday, trackRoadTripEvent } from "@/lib/road-trips.functions";
import { SubscriptionGate } from "@/components/SubscriptionGate";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/road-trips")({
  head: () => ({
    meta: [
      { title: "Road Trips Today — Explore. Drive. Discover! · Namma Spot" },
      {
        name: "description",
        content:
          "Discover curated highway road trips, weekend drives, scenic routes, and EV-friendly itineraries across India on Namma Spot.",
      },
    ],
  }),
  component: () => (
    <SubscriptionGate>
      <RoadTripsPage />
    </SubscriptionGate>
  ),
});

function haversineApproxKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function RoadTripsPage() {
  const navigate = useNavigate();
  const detailMatch = useMatch({ from: "/road-trips/$tripId", shouldThrow: false });
  const featureStatusFn = useServerFn(getRoadTripsFeatureStatus);
  const listTripsFn = useServerFn(listRoadTripsToday);
  const trackFn = useServerFn(trackRoadTripEvent);

  const [category, setCategory] = useState<RoadTripCategory | "all">("all");
  const [searchText, setSearchText] = useState("");
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const featureStatusQuery = useQuery({
    queryKey: ["road-trips", "feature-status"],
    queryFn: () => featureStatusFn(),
    staleTime: 30_000,
  });
  const isFeatureEnabled = featureStatusQuery.data?.enabled ?? true;

  const tripsQuery = useQuery({
    queryKey: ["road-trips", "today"],
    queryFn: () => listTripsFn({}),
    enabled: isFeatureEnabled,
    staleTime: 60_000,
  });

  const requestLocation = useCallback((switchToNearMe = false) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        if (switchToNearMe) setCategory("near_me");
        setLocating(false);
      },
      () => setLocating(false),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60_000 },
    );
  }, []);

  // Automatically detect current location on page open so the closest plan appears first
  useEffect(() => {
    if (detailMatch) return;
    requestLocation(false);
  }, [detailMatch, requestLocation]);

  const handleUseLocation = () => {
    requestLocation(false);
  };

  const filteredTrips = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    let list = [...(tripsQuery.data ?? [])].map((trip) => {
      const distanceFromUserKm = userCoords
        ? Math.round(
            haversineApproxKm(userCoords.lat, userCoords.lng, trip.latitude, trip.longitude),
          )
        : null;
      const distanceToStartKm = userCoords
        ? Math.round(
            haversineApproxKm(userCoords.lat, userCoords.lng, trip.startingLat, trip.startingLng),
          )
        : null;
      return { trip, distanceFromUserKm, distanceToStartKm };
    });

    if (category === "today_special") {
      list = list.filter(
        ({ trip }) => trip.isSpecialTrip || trip.category === "today_special",
      );
    } else if (category === "ev_friendly") {
      list = list.filter(({ trip }) => trip.evFriendly || trip.category === "ev_friendly");
    } else if (category !== "all" && category !== "near_me") {
      list = list.filter(({ trip }) => trip.category === category);
    }

    if (q) {
      list = list.filter(
        ({ trip }) =>
          trip.title.toLowerCase().includes(q) ||
          trip.startingLocation.toLowerCase().includes(q) ||
          trip.destination.toLowerCase().includes(q) ||
          trip.description.toLowerCase().includes(q),
      );
    }

    // Always sort by distance from current location (closest destination first),
    // falling back to shortest trip distance when GPS is unavailable.
    list.sort((a, b) => {
      if (a.distanceFromUserKm !== null && b.distanceFromUserKm !== null) {
        if (a.distanceFromUserKm !== b.distanceFromUserKm) {
          return a.distanceFromUserKm - b.distanceFromUserKm;
        }
        return (a.distanceToStartKm ?? 0) - (b.distanceToStartKm ?? 0);
      }
      return (a.trip.totalDistanceKm || Number.POSITIVE_INFINITY) -
        (b.trip.totalDistanceKm || Number.POSITIVE_INFINITY);
    });

    return list;
  }, [tripsQuery.data, category, searchText, userCoords]);

  const handleShare = async (trip: RoadTrip) => {
    const res = await shareRoadTrip(trip);
    void trackFn({ data: { roadTripId: trip.id, eventType: "share" } });
    if (res === "copied") {
      setCopiedId(trip.id);
      window.setTimeout(() => setCopiedId(null), 2000);
    }
  };

  if (!featureStatusQuery.isLoading && !isFeatureEnabled) {
    return (
      <main className="flex min-h-screen w-full flex-col items-center justify-center bg-background px-4 text-center text-foreground">
        <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-sm">
          <Car className="mx-auto size-9 text-muted-foreground" />
          <h1 className="mt-3 text-base font-bold">Road Trips Today is currently unavailable</h1>
          <p className="mt-1.5 text-xs text-muted-foreground">
            This feature has been temporarily paused by the administrator. Please check back soon or continue exploring on the map.
          </p>
          <Button asChild size="sm" className="mt-4 gap-1.5 bg-orange-600 text-white hover:bg-orange-700">
            <Link to="/">
              <ArrowLeft className="size-4" /> Back to map
            </Link>
          </Button>
        </div>
      </main>
    );
  }

  if (detailMatch) {
    return <Outlet />;
  }

  return (
    <main className="min-h-screen w-full max-w-[100vw] overflow-x-clip bg-background text-foreground">
      <header className="sticky top-0 z-20 border-b border-border bg-card/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <Button asChild variant="ghost" size="sm" className="shrink-0 gap-1.5 px-2.5">
              <Link to="/">
                <ArrowLeft className="size-4" />
                Back to map
              </Link>
            </Button>
            <div className="min-w-0">
              <h1 className="flex items-center gap-1.5 truncate text-sm font-bold sm:text-base">
                <Car className="size-4 shrink-0 text-orange-600" />
                Road Trips Today
              </h1>
              <p className="truncate text-[11px] font-medium text-orange-600">
                Explore. Drive. Discover! · Real highway routes, EV hubs &amp; stops
              </p>
            </div>
          </div>
          <Button asChild size="sm" variant="outline" className="hidden shrink-0 gap-1.5 sm:inline-flex">
            <Link to="/custom-tour">
              <Compass className="size-3.5" />
              Custom Plan
            </Link>
          </Button>
        </div>
      </header>

      <div className="mx-auto max-w-5xl space-y-4 px-4 pb-16 pt-4">
        {/* Hero Filter Card */}
        <div className="rounded-2xl border border-orange-200/70 bg-gradient-to-br from-orange-50/80 via-white to-amber-50/70 p-4 shadow-sm">
          <div className="flex flex-wrap items-center gap-2">
            <Input
              placeholder="Search destination, starting city, or drive..."
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              className="h-9 flex-1 bg-white text-xs sm:min-w-[240px]"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 gap-1.5 bg-white text-xs"
              onClick={handleUseLocation}
              disabled={locating}
            >
              {locating ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Navigation className="size-3.5 text-orange-600" />
              )}
              {locating ? "Locating..." : userCoords ? "Sorted: Nearest first" : "Sort by my location"}
            </Button>
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setCategory("all")}
              className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[11px] font-medium transition ${
                category === "all"
                  ? "border-orange-600 bg-orange-600 text-white"
                  : "border-border bg-white text-muted-foreground hover:border-orange-300 hover:text-foreground"
              }`}
            >
              <Sparkles className="size-3" /> All Drives
            </button>
            {ROAD_TRIP_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id)}
                className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[11px] font-medium transition ${
                  category === cat.id
                    ? "border-orange-600 bg-orange-600 text-white"
                    : "border-border bg-white text-muted-foreground hover:border-orange-300 hover:text-foreground"
                }`}
              >
                {cat.shortLabel}
              </button>
            ))}
          </div>
        </div>

        {/* Trips Grid */}
        {tripsQuery.isLoading ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-56 animate-pulse rounded-2xl border border-border bg-muted/40" />
            ))}
          </div>
        ) : filteredTrips.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-card p-8 text-center">
            <Car className="mx-auto size-8 text-orange-500/70" />
            <h2 className="mt-2 text-sm font-semibold">No road trips found for this filter</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Admins can publish live road trips from <strong>Admin → Road Trips Today</strong>, or you can plan your own multi-stop drive right now.
            </p>
            <Button asChild size="sm" className="mt-4 gap-1.5 bg-orange-600 hover:bg-orange-700">
              <Link to="/custom-tour">
                <Compass className="size-3.5" />
                Plan a Custom Road Trip
              </Link>
            </Button>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {filteredTrips.map(({ trip, distanceFromUserKm }, idx) => {
              const offer = trip.offers?.[0] ?? null;
              const isNearest = idx === 0 && distanceFromUserKm !== null;
              return (
                <article
                  key={trip.id}
                  onClick={() =>
                    void navigate({ to: "/road-trips/$tripId", params: { tripId: trip.id } })
                  }
                  className="group flex cursor-pointer flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-sm transition hover:border-orange-400 hover:shadow-md"
                >
                  <div className="relative h-36 w-full overflow-hidden bg-gradient-to-br from-slate-800 via-orange-900 to-amber-700">
                    {trip.coverImage ? (
                      <img
                        src={trip.coverImage}
                        alt={trip.title}
                        loading="lazy"
                        className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                      />
                    ) : null}
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-900/20 to-transparent" />
                    <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
                      {isNearest ? (
                        <Badge className="bg-emerald-600 text-[10px] text-white shadow">
                          <Navigation className="mr-1 size-2.5" /> Nearest to you
                        </Badge>
                      ) : null}
                      {trip.isSpecialTrip ? (
                        <Badge className="bg-orange-600 text-[10px] text-white">
                          Today&apos;s Special
                        </Badge>
                      ) : null}
                      <Badge variant="secondary" className="bg-white/90 text-[10px] text-slate-900">
                        {getCategoryLabel(trip.category)}
                      </Badge>
                      {trip.evFriendly ? (
                        <Badge className="gap-1 bg-emerald-600 text-[10px] text-white">
                          <Zap className="size-2.5" /> EV
                        </Badge>
                      ) : null}
                    </div>
                    <div className="absolute bottom-2.5 left-3 right-3 text-white">
                      <h2 className="truncate text-base font-bold leading-snug">{trip.title}</h2>
                      <p className="flex items-center gap-1 truncate text-[11px] text-orange-100">
                        <MapPin className="size-3 shrink-0" />
                        {trip.startingLocation} → {trip.destination}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-1 flex-col justify-between gap-3 p-3.5">
                    <div className="space-y-2">
                      {trip.description ? (
                        <p className="line-clamp-2 text-xs text-muted-foreground">
                          {trip.description}
                        </p>
                      ) : null}
                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-700">
                        {distanceFromUserKm !== null ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                            <Navigation className="size-3.5 text-emerald-600" />
                            {distanceFromUserKm} km from you
                          </span>
                        ) : null}
                        <span className="inline-flex items-center gap-1">
                          <RouteIcon className="size-3.5 text-orange-600" />
                          {formatDistanceKm(trip.totalDistanceKm)}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="size-3.5 text-orange-600" />
                          {formatDurationMinutes(trip.estimatedDurationMinutes)}
                        </span>
                        {trip.stops.length > 0 ? (
                          <span className="inline-flex items-center gap-1">
                            <Compass className="size-3.5 text-orange-600" />
                            {trip.stops.length} stops
                          </span>
                        ) : null}
                        {trip.seatAvailability !== null ? (
                          <span className="inline-flex items-center gap-1 font-medium text-rose-600">
                            <Users className="size-3.5" />
                            {trip.seatAvailability} seats
                          </span>
                        ) : null}
                      </div>

                      {offer ? (
                        <p className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2 py-1 text-[10px] font-semibold text-amber-800">
                          <Tag className="size-3" />
                          {offer.offerTitle}
                          {offer.discountPercentage != null
                            ? ` · ${offer.discountPercentage}% off`
                            : ""}
                        </p>
                      ) : null}
                    </div>

                    <div className="flex items-center justify-between gap-2 border-t border-border/70 pt-2.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-8 gap-1 text-xs"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleShare(trip);
                        }}
                      >
                        {copiedId === trip.id ? (
                          <>
                            <Check className="size-3.5 text-emerald-600" /> Copied
                          </>
                        ) : (
                          <>
                            <Share2 className="size-3.5" /> Share
                          </>
                        )}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        className="h-8 gap-1 bg-orange-600 text-xs text-white hover:bg-orange-700"
                        onClick={(e) => {
                          e.stopPropagation();
                          void trackFn({ data: { roadTripId: trip.id, eventType: "cta_click" } });
                          void navigate({
                            to: "/road-trips/$tripId",
                            params: { tripId: trip.id },
                          });
                        }}
                      >
                        <RouteIcon className="size-3.5" />
                        View Tour Plan
                      </Button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}
