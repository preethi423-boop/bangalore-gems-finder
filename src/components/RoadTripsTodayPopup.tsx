import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Car,
  ChevronRight,
  Clock,
  Compass,
  MapPin,
  Megaphone,
  Mountain,
  Route,
  Sun,
  Users,
  X,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import {
  formatDistanceKm,
  formatDurationMinutes,
  hasSeenRoadTripPopupThisSession,
  isRoadTripPopupDisabledLocal,
  markRoadTripPopupSeenThisSession,
  setRoadTripPopupDisabledLocal,
  type RoadTrip,
} from "@/lib/road-trips";
import {
  getRoadTripPreferences,
  getRoadTripsFeatureStatus,
  listRoadTripsToday,
  trackRoadTripEvent,
  updateRoadTripPreferences,
} from "@/lib/road-trips.functions";

const DEFAULT_HERO_IMAGE = "/images/road-trip-hero.png";

export function RoadTripsTodayPopup({ variant = "floating" }: { variant?: "floating" | "mapControl" } = {}) {
  const navigate = useNavigate();
  const { session } = useAuth();
  const featureStatusFn = useServerFn(getRoadTripsFeatureStatus);
  const listTripsFn = useServerFn(listRoadTripsToday);
  const trackFn = useServerFn(trackRoadTripEvent);
  const getPrefsFn = useServerFn(getRoadTripPreferences);
  const savePrefsFn = useServerFn(updateRoadTripPreferences);

  const [open, setOpen] = useState(false);
  const [dontShowAgain, setDontShowAgain] = useState(false);
  const [prefsLoaded, setPrefsLoaded] = useState(false);
  const [popupDisabled, setPopupDisabled] = useState(() => isRoadTripPopupDisabledLocal());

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

  const featuredTrip: RoadTrip | null = useMemo(() => {
    const list = tripsQuery.data ?? [];
    if (list.length === 0) return null;
    return list.find((t) => t.isSpecialTrip) ?? list[0];
  }, [tripsQuery.data]);

  const specialCount = useMemo(() => {
    const list = tripsQuery.data ?? [];
    const specials = list.filter((t) => t.isSpecialTrip).length;
    return specials > 0 ? specials : list.length;
  }, [tripsQuery.data]);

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
    if (!isFeatureEnabled) return;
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
    void trackFn({
      data: {
        roadTripId: featuredTrip?.id ?? null,
        eventType: "cta_click",
        accessToken: session?.access_token,
      },
    });
    void navigate({ to: "/road-trips" });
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

  const heroImage = featuredTrip?.coverImage?.trim() || DEFAULT_HERO_IMAGE;
  const activeOffer = featuredTrip?.offers?.[0] ?? null;

  // Hide both the floating Trips icon and popup completely when Admin disables Road Trips Today
  if (!isFeatureEnabled) return null;

  const popupDialog = open ? (
    <div
      role="dialog"
      aria-label="Today's Special Road Trip"
      className="rt-pop-in fixed inset-x-3 top-1/2 z-50 mx-auto max-w-[390px] -translate-y-1/2 md:inset-x-auto md:right-6 md:top-28 md:translate-y-0 lg:right-[445px] xl:right-[485px]"
    >
          <div className="relative pt-10 pb-6">
            {/* Decorative sun & mountain silhouette above wooden sign */}
            <div className="pointer-events-none absolute left-10 top-2 flex items-center text-amber-400">
              <Sun className="size-9 fill-amber-300 text-amber-400 drop-shadow-[0_0_12px_rgba(251,191,36,0.75)]" />
            </div>
            <div className="pointer-events-none absolute right-14 top-1 flex items-end text-emerald-700/90">
              <Mountain className="size-10 fill-emerald-600 text-emerald-800" />
            </div>

            {/* Top Rustic Wooden Sign Banner */}
            <div className="relative z-20 mx-auto flex w-[88%] flex-col items-center">
              <div className="relative flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-[#4e2a10] bg-gradient-to-b from-[#a05a28] via-[#7c4016] to-[#5a2c0d] px-4 py-2 text-center shadow-[0_8px_18px_rgba(0,0,0,0.45)] -rotate-[1.5deg]">
                <MapPin className="size-7 shrink-0 fill-amber-400 text-amber-900 drop-shadow" />
                <div className="leading-none">
                  <p className="font-serif text-[13px] font-bold italic text-amber-100 drop-shadow">
                    Today&apos;s
                  </p>
                  <p className="text-[19px] font-extrabold tracking-tight text-amber-300 drop-shadow-[0_2px_2px_rgba(0,0,0,0.5)]">
                    Special Road Trip
                  </p>
                </div>
              </div>
              {/* Lighter Wood Sub-Plank */}
              <div className="-mt-1.5 rounded-lg border border-[#8f6638] bg-gradient-to-b from-[#f3dca9] to-[#d9b372] px-4 py-0.5 text-[11px] font-extrabold italic tracking-wide text-[#4a260a] shadow-md rotate-[1deg]">
                Explore. Drive. Discover!
              </div>
            </div>

            {/* Circular White Close (X) Button */}
            <button
              type="button"
              onClick={() => void handleClose()}
              aria-label="Close Today's Special Road Trip popup"
              className="absolute right-1 top-14 z-30 flex size-9 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-800 shadow-[0_6px_16px_rgba(0,0,0,0.28)] transition hover:scale-105 hover:bg-slate-50 active:scale-95"
            >
              <X className="size-4 stroke-[2.5]" />
            </button>

            {/* Main Scenic Image Card */}
            <div className="relative -mt-6 overflow-hidden rounded-[28px] border-[3px] border-white/90 bg-slate-900 shadow-[0_22px_50px_-10px_rgba(15,23,42,0.58)]">
              <div className="relative h-[230px] w-full">
                <img
                  src={heroImage}
                  alt={featuredTrip?.title ?? "Scenic Road Trip"}
                  className="h-full w-full object-cover object-left"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/65 via-transparent to-black/15" />

                {/* Tucked Cream Info Panel on the right */}
                <div className="absolute bottom-5 right-2.5 w-[64%] rounded-2xl border border-amber-200/80 bg-[#fff8ec]/95 p-3 shadow-[0_10px_24px_rgba(0,0,0,0.25)] backdrop-blur-sm">
                  <div className="flex items-start gap-1.5">
                    <MapPin className="mt-0.5 size-4 shrink-0 fill-red-500 text-red-700" />
                    <div className="min-w-0">
                      <h3 className="truncate text-[13px] font-extrabold leading-tight text-slate-900">
                        {featuredTrip ? featuredTrip.title : "Scenic Drive Near You"}
                      </h3>
                      <p className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-slate-600">
                        {featuredTrip?.description ||
                          "Discover scenic highways, EV hubs, stops & parking!"}
                      </p>
                    </div>
                  </div>

                  {/* 3-column mini metrics bar */}
                  <div className="mt-2 grid grid-cols-3 divide-x divide-amber-200/90 border-t border-amber-200/80 pt-1.5 text-center">
                    <div className="flex flex-col items-center">
                      <Car className="size-3.5 text-slate-800" />
                      <span className="mt-0.5 text-[9px] font-bold text-slate-700">
                        By Road
                      </span>
                    </div>
                    <div className="flex flex-col items-center">
                      <Clock className="size-3.5 text-slate-800" />
                      <span className="mt-0.5 text-[9px] font-bold text-slate-700">
                        {featuredTrip?.estimatedDurationMinutes
                          ? formatDurationMinutes(featuredTrip.estimatedDurationMinutes)
                          : "Today"}
                      </span>
                    </div>
                    <div className="flex flex-col items-center">
                      {featuredTrip?.seatAvailability != null ? (
                        <>
                          <Users className="size-3.5 text-red-600" />
                          <span className="mt-0.5 text-[9px] font-bold text-red-600">
                            {featuredTrip.seatAvailability} Seats
                          </span>
                        </>
                      ) : featuredTrip?.totalDistanceKm ? (
                        <>
                          <Route className="size-3.5 text-orange-600" />
                          <span className="mt-0.5 text-[9px] font-bold text-orange-700">
                            {formatDistanceKm(featuredTrip.totalDistanceKm)}
                          </span>
                        </>
                      ) : (
                        <>
                          <Compass className="size-3.5 text-orange-600" />
                          <span className="mt-0.5 text-[9px] font-bold text-orange-700">
                            Explore
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {activeOffer ? (
                    <p className="mt-1.5 truncate rounded bg-amber-100 px-1.5 py-0.5 text-center text-[9px] font-bold text-amber-900">
                      {activeOffer.offerTitle}
                      {activeOffer.discountPercentage != null
                        ? ` · ${activeOffer.discountPercentage}% OFF`
                        : ""}
                    </p>
                  ) : null}
                </div>
              </div>
            </div>

            {/* Tilted Red "Just Today!" Ribbon Badge */}
            <div className="pointer-events-none absolute bottom-12 left-0 z-20 flex -rotate-6 items-center gap-1 rounded-xl border-2 border-white bg-gradient-to-b from-red-500 to-red-700 px-2.5 py-1.5 text-white shadow-[0_8px_18px_rgba(185,28,28,0.5)]">
              <Megaphone className="size-4 -rotate-12 text-amber-300" />
              <div className="leading-none">
                <p className="text-[11px] font-extrabold text-amber-200">Just</p>
                <p className="text-[13px] font-black tracking-tight text-white">Today!</p>
              </div>
            </div>

            {/* Prominent Golden-Orange Pill CTA Button */}
            <button
              type="button"
              onClick={handlePlanTrip}
              className="relative z-20 mx-auto -mt-5 flex w-[76%] items-center justify-center gap-2 rounded-full border-2 border-amber-200 bg-gradient-to-b from-amber-400 via-orange-500 to-orange-600 px-5 py-3 text-[14px] font-extrabold text-white shadow-[0_10px_24px_-4px_rgba(234,88,12,0.75)] transition hover:scale-[1.03] hover:brightness-105 active:scale-[0.98]"
            >
              <Compass className="size-5 shrink-0" />
              <span>{featuredTrip ? "Plan This Road Trip" : "Explore Road Trips"}</span>
              <ChevronRight className="size-4 shrink-0 stroke-[3]" />
            </button>

            <div className="mt-2 flex items-center justify-center">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  markRoadTripPopupSeenThisSession();
                  void navigate({ to: "/road-trips" });
                }}
                className="rounded-full bg-white/95 px-3.5 py-1 text-[11px] font-semibold text-orange-700 shadow-sm ring-1 ring-orange-200 transition hover:bg-orange-50"
              >
                View all road trip plans (nearest first) →
              </button>
            </div>

            {/* Don't show automatically preference */}
            <div className="mt-2 flex items-center justify-center">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-white/90 px-3 py-1 text-[10px] font-medium text-slate-600 shadow-sm backdrop-blur">
                <input
                  type="checkbox"
                  checked={dontShowAgain}
                  onChange={(e) => setDontShowAgain(e.target.checked)}
                  className="size-3 rounded accent-orange-600"
                />
                Don&apos;t show popup automatically
              </label>
            </div>
          </div>
    </div>
  ) : null;

  return (
    <>
      {!open ? (
        variant === "mapControl" ? (
          <button
            type="button"
            onClick={handleOpenBubble}
            aria-label="Open Road Trips Today"
            title="Road Trips Today"
            className="rt-float-bubble relative flex flex-col items-center focus:outline-none transition-transform hover:scale-105 active:scale-95"
          >
            <span className="relative flex size-9 sm:size-10 items-center justify-center rounded-full border-2 border-white bg-amber-100 p-0 shadow-[var(--shadow-float)] ring-1 ring-orange-300/80">
              <img
                src={heroImage}
                alt="Road Trips Today"
                className="size-full rounded-full object-cover"
              />
              <span className="absolute -right-1 -top-1 flex size-4 items-center justify-center rounded-full border-[1.5px] border-white bg-red-600 text-[9px] font-extrabold text-white shadow">
                {specialCount > 0 ? specialCount : 1}
              </span>
            </span>
            <span className="-mt-1.5 inline-flex items-center rounded-full bg-gradient-to-r from-indigo-700 via-violet-600 to-purple-600 px-1.5 py-0.5 text-[8px] font-bold leading-none text-white shadow ring-1 ring-white/50">
              Trips
            </span>
          </button>
        ) : (
          <button
            type="button"
            onClick={handleOpenBubble}
            aria-label="Open Road Trips Today"
            className="rt-float-bubble fixed bottom-[155px] right-3 z-30 flex flex-col items-center focus:outline-none md:bottom-24 md:right-5 lg:right-[445px] xl:right-[485px]"
          >
            <span className="relative flex size-10 sm:size-11 items-center justify-center rounded-full border-2 border-white bg-amber-100 p-0 shadow-[0_8px_20px_-6px_rgba(30,27,75,0.5)]">
              <img
                src={heroImage}
                alt="Road Trips Today"
                className="size-full rounded-full object-cover"
              />
              <span className="absolute -right-1 -top-1 flex size-4 items-center justify-center rounded-full border-[1.5px] border-white bg-red-600 text-[9px] font-extrabold text-white shadow">
                {specialCount > 0 ? specialCount : 1}
              </span>
            </span>
            <span className="-mt-1.5 inline-flex items-center rounded-full bg-gradient-to-r from-indigo-700 via-violet-600 to-purple-600 px-1.5 py-0.5 text-[8px] font-bold leading-none text-white shadow ring-1 ring-white/40">
              Trips
            </span>
          </button>
        )
      ) : null}

      {popupDialog && typeof document !== "undefined"
        ? createPortal(popupDialog, document.body)
        : popupDialog}
    </>
  );
}
