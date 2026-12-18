import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowRight,
  Car,
  Clock,
  Compass,
  MapPin,
  Navigation,
  Plane,
  Route,
  Sparkles,
  Tag,
  Users,
  X,
  Zap,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import {
  formatDistanceKm,
  formatDurationMinutes,
  getCategoryLabel,
  hasSeenRoadTripPopupThisSession,
  isRoadTripPopupDisabledLocal,
  markRoadTripPopupSeenThisSession,
  setRoadTripPopupDisabledLocal,
  type RoadTrip,
} from "@/lib/road-trips";
import {
  getRoadTripPreferences,
  listRoadTripsToday,
  trackRoadTripEvent,
  updateRoadTripPreferences,
} from "@/lib/road-trips.functions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export function RoadTripsTodayPopup() {
  const navigate = useNavigate();
  const { session } = useAuth();
  const listTripsFn = useServerFn(listRoadTripsToday);
  const trackFn = useServerFn(trackRoadTripEvent);
  const getPrefsFn = useServerFn(getRoadTripPreferences);
  const savePrefsFn = useServerFn(updateRoadTripPreferences);

  const [open, setOpen] = useState(false);
  const [dontShowAgain, setDontShowAgain] = useState(false);
  const [prefsLoaded, setPrefsLoaded] = useState(false);
  const [popupDisabled, setPopupDisabled] = useState(() => isRoadTripPopupDisabledLocal());

  const tripsQuery = useQuery({
    queryKey: ["road-trips", "today"],
    queryFn: () => listTripsFn({}),
    staleTime: 60_000,
  });

  const featuredTrip: RoadTrip | null = useMemo(() => {
    const list = tripsQuery.data ?? [];
    if (list.length === 0) return null;
    return list.find((t) => t.isSpecialTrip) ?? list[0];
  }, [tripsQuery.data]);

  const hasSpecialTrip = Boolean(tripsQuery.data?.some((t) => t.isSpecialTrip));

  useEffect(() => {
    let active = true;
    async function loadPrefs() {
      if (!session?.access_token) {
        if (active) setPrefsLoaded(true);
        return;
      }
      try {
        const prefs = await getPrefsFn({ data: { accessToken: session.access_token } });
        if (!active) return;
        setPopupDisabled(Boolean(prefs.disablePopup));
        setRoadTripPopupDisabledLocal(Boolean(prefs.disablePopup));
      } catch {
        // fallback to localStorage
      } finally {
        if (active) setPrefsLoaded(true);
      }
    }
    void loadPrefs();
    return () => {
      active = false;
    };
  }, [session?.access_token, getPrefsFn]);

  useEffect(() => {
    if (!prefsLoaded || tripsQuery.isLoading) return;
    if (popupDisabled) return;
    if (!session?.user) return;
    if (hasSeenRoadTripPopupThisSession()) return;

    const timer = window.setTimeout(() => {
      setOpen(true);
      markRoadTripPopupSeenThisSession();
      void trackFn({
        data: {
          roadTripId: featuredTrip?.id ?? null,
          eventType: "popup_open",
          accessToken: session.access_token,
        },
      });
    }, 900);

    return () => window.clearTimeout(timer);
  }, [
    prefsLoaded,
    tripsQuery.isLoading,
    popupDisabled,
    session?.user,
    session?.access_token,
    featuredTrip?.id,
    trackFn,
  ]);

  const handleClose = async () => {
    setOpen(false);
    markRoadTripPopupSeenThisSession();
    if (dontShowAgain) {
      setPopupDisabled(true);
      setRoadTripPopupDisabledLocal(true);
      try {
        const {
          data: { session: s },
        } = await supabase.auth.getSession();
        if (s?.access_token) {
          await savePrefsFn({
            data: { accessToken: s.access_token, disablePopup: true },
          });
        }
      } catch {
        // local preference already saved
      }
    }
  };

  const handleOpenBubble = () => {
    setOpen(true);
    void trackFn({
      data: {
        roadTripId: featuredTrip?.id ?? null,
        eventType: "popup_open",
        accessToken: session?.access_token,
      },
    });
  };

  const handlePlanTrip = () => {
    setOpen(false);
    markRoadTripPopupSeenThisSession();
    void trackFn({
      data: {
        roadTripId: featuredTrip?.id ?? null,
        eventType: "cta_click",
        accessToken: session?.access_token,
      },
    });
    if (featuredTrip) {
      void navigate({
        to: "/road-trips/$tripId",
        params: { tripId: featuredTrip.id },
      });
    } else {
      void navigate({ to: "/road-trips" });
    }
  };

  const activeOffer = featuredTrip?.offers?.[0] ?? null;

  return (
    <>
      {/* Floating bubble on the right side of the map */}
      {!open ? (
        <button
          type="button"
          onClick={handleOpenBubble}
          aria-label="Open Road Trips Today"
          className="rt-float-bubble fixed bottom-[168px] right-3 z-30 flex items-center gap-2 rounded-full border border-orange-200/90 bg-white/95 py-1.5 pl-1.5 pr-3 shadow-[0_10px_30px_-8px_rgba(234,88,12,0.45)] backdrop-blur-md transition hover:scale-105 hover:bg-orange-50 active:scale-95 md:bottom-24 md:right-5 lg:right-[440px] xl:right-[480px]"
        >
          <span className="relative flex size-9 items-center justify-center rounded-full bg-gradient-to-br from-orange-500 via-amber-500 to-rose-500 text-white shadow-sm">
            <Car className="size-4" />
            {hasSpecialTrip ? (
              <span className="absolute -right-0.5 -top-0.5 flex size-3">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-80" />
                <span className="relative inline-flex size-3 rounded-full border-2 border-white bg-rose-500" />
              </span>
            ) : null}
          </span>
          <span className="flex flex-col items-start leading-tight">
            <span className="text-[11px] font-bold tracking-tight text-slate-900">
              Road Trips Today
            </span>
            <span className="text-[9px] font-medium text-orange-600">
              Explore. Drive. Discover!
            </span>
          </span>
        </button>
      ) : null}

      {/* Non-blocking Floating Promotional Popup */}
      {open ? (
        <div
          role="dialog"
          aria-label="Today's Special Road Trip"
          className="rt-pop-in fixed bottom-[64px] left-3 right-3 z-40 mx-auto max-w-md md:bottom-auto md:left-auto md:right-6 md:top-24 md:w-[390px]"
        >
          <div className="overflow-hidden rounded-3xl border border-white/60 bg-white/95 shadow-[0_24px_60px_-15px_rgba(15,23,42,0.42)] backdrop-blur-xl">
            {/* Scenic Gradient Header */}
            <div className="relative overflow-hidden bg-gradient-to-br from-slate-900 via-orange-950 to-amber-800 p-4 text-white">
              {featuredTrip?.coverImage ? (
                <img
                  src={featuredTrip.coverImage}
                  alt={featuredTrip.title}
                  className="absolute inset-0 h-full w-full object-cover opacity-45"
                />
              ) : null}
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-900/50 to-orange-500/20" />

              {/* Subtle animated travel accents */}
              <Plane className="pointer-events-none absolute right-14 top-3 size-4 rotate-12 text-amber-200/50 animate-pulse" />
              <div className="pointer-events-none absolute -bottom-8 -left-8 size-28 rounded-full bg-orange-400/25 blur-2xl" />

              <div className="relative flex items-start justify-between gap-2">
                <div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-100 backdrop-blur-md">
                    <Sparkles className="size-3 text-amber-300" />
                    {featuredTrip?.isSpecialTrip
                      ? "Today's Special Road Trip"
                      : "Road Trips Today"}
                  </span>
                  <h3 className="mt-2 text-lg font-bold leading-tight tracking-tight text-white">
                    {featuredTrip ? featuredTrip.title : "Explore. Drive. Discover!"}
                  </h3>
                  <p className="mt-0.5 text-xs text-orange-100/90">
                    {featuredTrip?.description
                      ? featuredTrip.description
                      : "Discover scenic highway drives, hidden stops, EV hubs & parking near you."}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleClose()}
                  aria-label="Close Road Trips Today popup"
                  className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur transition hover:bg-white/25"
                >
                  <X className="size-4" />
                </button>
              </div>
            </div>

            {/* Popup Body */}
            <div className="space-y-3 p-4">
              {featuredTrip ? (
                <>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge className="bg-orange-600 text-[10px] text-white hover:bg-orange-700">
                      {getCategoryLabel(featuredTrip.category)}
                    </Badge>
                    {featuredTrip.evFriendly ? (
                      <Badge
                        variant="outline"
                        className="gap-1 border-emerald-500/40 bg-emerald-50 text-[10px] text-emerald-700"
                      >
                        <Zap className="size-2.5" /> EV-Friendly
                      </Badge>
                    ) : null}
                    {featuredTrip.seatAvailability !== null ? (
                      <Badge
                        variant="outline"
                        className="gap-1 border-rose-400/50 bg-rose-50 text-[10px] text-rose-700"
                      >
                        <Users className="size-2.5" />
                        {featuredTrip.seatAvailability} seats left
                      </Badge>
                    ) : null}
                  </div>

                  <div className="grid grid-cols-2 gap-2 rounded-2xl border border-slate-100 bg-slate-50/90 p-2.5 text-[11px]">
                    <div className="flex items-center gap-1.5 text-slate-700">
                      <MapPin className="size-3.5 shrink-0 text-orange-600" />
                      <span className="truncate font-medium">
                        {featuredTrip.startingLocation}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-slate-700">
                      <Navigation className="size-3.5 shrink-0 text-emerald-600" />
                      <span className="truncate font-medium">
                        {featuredTrip.destination}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-slate-600">
                      <Route className="size-3.5 shrink-0 text-slate-500" />
                      <span>{formatDistanceKm(featuredTrip.totalDistanceKm)}</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-slate-600">
                      <Clock className="size-3.5 shrink-0 text-slate-500" />
                      <span>
                        {formatDurationMinutes(featuredTrip.estimatedDurationMinutes)}
                      </span>
                    </div>
                  </div>

                  {featuredTrip.stops.length > 0 ? (
                    <p className="text-[11px] text-slate-600">
                      <span className="font-semibold text-slate-900">
                        {featuredTrip.stops.length} attractions
                      </span>{" "}
                      mapped along the route
                    </p>
                  ) : null}

                  {activeOffer ? (
                    <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/90 px-3 py-2 text-[11px] text-amber-900">
                      <Tag className="mt-0.5 size-3.5 shrink-0 text-amber-600" />
                      <div>
                        <p className="font-semibold">
                          {activeOffer.offerTitle}
                          {activeOffer.discountPercentage != null
                            ? ` (${activeOffer.discountPercentage}% off)`
                            : ""}
                        </p>
                        {activeOffer.offerDescription ? (
                          <p className="text-[10px] text-amber-800/90">
                            {activeOffer.offerDescription}
                          </p>
                        ) : null}
                      </div>
                    </div>
                  ) : null}
                </>
              ) : (
                <div className="rounded-2xl border border-slate-100 bg-slate-50 p-3 text-xs text-slate-600">
                  No special trip is scheduled for today yet. Explore road trips near you or plan a custom highway drive with live EV chargers, parking, and stops along the way.
                </div>
              )}

              <div className="flex items-center gap-2 pt-0.5">
                <Button
                  type="button"
                  onClick={handlePlanTrip}
                  className="h-10 flex-1 gap-1.5 rounded-xl bg-gradient-to-r from-orange-600 to-amber-600 text-xs font-semibold text-white shadow-sm hover:from-orange-700 hover:to-amber-700"
                >
                  <Compass className="size-4" />
                  {featuredTrip ? "Plan This Road Trip" : "Explore Road Trips"}
                  <ArrowRight className="size-3.5" />
                </Button>
                <Button asChild variant="outline" size="sm" className="h-10 rounded-xl text-xs">
                  <Link to="/road-trips" onClick={() => setOpen(false)}>
                    View All
                  </Link>
                </Button>
              </div>

              <label className="flex cursor-pointer items-center gap-2 pt-0.5 text-[11px] text-slate-500">
                <input
                  type="checkbox"
                  checked={dontShowAgain}
                  onChange={(e) => setDontShowAgain(e.target.checked)}
                  className="size-3.5 rounded border-slate-300 accent-orange-600"
                />
                Don&apos;t show this popup automatically
              </label>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
