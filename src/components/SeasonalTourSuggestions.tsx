import { useMemo, useState } from "react";
import {
  BedDouble,
  Calendar,
  CircleParking,
  CloudRain,
  Compass,
  Flame,
  GraduationCap,
  Heart,
  IndianRupee,
  Loader2,
  MapPin,
  Route as RouteIcon,
  Snowflake,
  Sparkles,
  Sun,
  Users,
  X,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  SEASON_OPTIONS,
  SEASONAL_TOUR_PLANS,
  TOUR_GROUP_OPTIONS,
  detectCurrentSeason,
  type SeasonalTourPlan,
  type TourGroupType,
  type TravelSeason,
} from "@/lib/seasonal-tours";

type Props = {
  onExploreOnMap: (tour: SeasonalTourPlan) => void;
  onBuildTourPlan: (tour: SeasonalTourPlan) => void;
  buildingTourId?: string | null;
};

const SEASON_ICONS: Record<TravelSeason, typeof Snowflake> = {
  winter: Snowflake,
  summer: Sun,
  monsoon: CloudRain,
  festive: Sparkles,
};

const GROUP_ICONS: Record<TourGroupType, typeof Heart> = {
  couples: Heart,
  family: Users,
  bachelor: Flame,
  school: GraduationCap,
};

function formatINR(amount: number) {
  return `₹${Math.round(amount).toLocaleString("en-IN")}`;
}

export function SeasonalTourSuggestions({
  onExploreOnMap,
  onBuildTourPlan,
  buildingTourId = null,
}: Props) {
  const [season, setSeason] = useState<TravelSeason>(() => detectCurrentSeason());
  const [group, setGroup] = useState<TourGroupType | "all">("all");
  const [selectedTour, setSelectedTour] = useState<SeasonalTourPlan | null>(null);
  const [qty, setQty] = useState<number>(1);
  const [includeEvAssist, setIncludeEvAssist] = useState<boolean>(false);
  const [includeTransport, setIncludeTransport] = useState<boolean>(false);

  const activeSeasonMeta = useMemo(
    () => SEASON_OPTIONS.find((s) => s.id === season) ?? SEASON_OPTIONS[0],
    [season],
  );

  const filteredTours = useMemo(() => {
    return SEASONAL_TOUR_PLANS.filter((tour) => {
      if (tour.season !== season) return false;
      if (group !== "all" && tour.category !== group) return false;
      return true;
    });
  }, [season, group]);

  const openTourDetail = (tour: SeasonalTourPlan) => {
    setSelectedTour(tour);
    setQty(tour.defaultQty);
    setIncludeEvAssist(false);
    setIncludeTransport(false);
  };

  const estimatedTotal = useMemo(() => {
    if (!selectedTour) return 0;
    const base = selectedTour.priceInr * qty;
    const evCost = includeEvAssist ? 1200 : 0;
    const transportCost = includeTransport
      ? selectedTour.category === "school"
        ? 18000
        : 5500
      : 0;
    return base + evCost + transportCost;
  }, [selectedTour, qty, includeEvAssist, includeTransport]);

  return (
    <section
      id="seasonal-tours-section"
      aria-label="Seasonal tour suggestions"
      className="mt-5 rounded-2xl border border-border bg-card/80 p-3.5 shadow-sm sm:p-4"
    >
      {/* Header & Season Indicator */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5">
            <Sparkles className="size-4 text-primary" />
            <h3 className="text-sm font-semibold text-foreground sm:text-base">
              Seasonal Tour Suggestions
            </h3>
            <Badge variant="secondary" className="text-[10px]">
              {activeSeasonMeta.label} · {activeSeasonMeta.months}
            </Badge>
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">{activeSeasonMeta.tagline}</p>
        </div>
      </div>

      {/* Step 1: Season Switcher */}
      <div
        role="tablist"
        aria-label="Choose travel season"
        className="mt-3 flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {SEASON_OPTIONS.map((opt) => {
          const Icon = SEASON_ICONS[opt.id];
          const active = season === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setSeason(opt.id);
                setSelectedTour(null);
              }}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                active
                  ? "border-primary bg-primary text-primary-foreground shadow-sm"
                  : "border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground"
              }`}
            >
              <Icon className="size-3.5" />
              <span>{opt.label}</span>
              <span className={`text-[10px] ${active ? "opacity-90" : "opacity-70"}`}>
                ({opt.months})
              </span>
            </button>
          );
        })}
      </div>

      {/* Step 2: Group Category Filter (Couples, Family, Bachelor, School) */}
      <div className="mt-2.5 flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <button
          type="button"
          onClick={() => setGroup("all")}
          className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
            group === "all"
              ? "border-foreground bg-foreground text-background"
              : "border-border bg-background text-muted-foreground hover:text-foreground"
          }`}
        >
          All Groups
        </button>
        {TOUR_GROUP_OPTIONS.map((g) => {
          const Icon = GROUP_ICONS[g.id];
          const active = group === g.id;
          return (
            <button
              key={g.id}
              type="button"
              onClick={() => setGroup(active ? "all" : g.id)}
              className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                active
                  ? g.accentClass
                  : "border-border bg-background text-muted-foreground hover:text-foreground"
              }`}
            >
              <Icon className="size-3" />
              <span>{g.label}</span>
            </button>
          );
        })}
      </div>

      {/* Step 3: Selected Tour Inline Preview (Stops + Itinerary + INR Estimator + 1-Click Build Tour Plan) */}
      {selectedTour ? (
        <div className="mt-3 rounded-xl border border-primary/30 bg-background p-3.5 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant="outline" className="text-[10px]">
                  {TOUR_GROUP_OPTIONS.find((g) => g.id === selectedTour.category)?.label}
                </Badge>
                <span className="text-[11px] text-muted-foreground">
                  {selectedTour.days}D/{selectedTour.nights}N · {selectedTour.region} ·{" "}
                  {selectedTour.stops.length} stops
                </span>
              </div>
              <h4 className="mt-1 text-sm font-semibold text-foreground">{selectedTour.title}</h4>
            </div>
            <button
              type="button"
              onClick={() => setSelectedTour(null)}
              aria-label="Close tour preview"
              className="rounded-full p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
            >
              <X className="size-4" />
            </button>
          </div>

          {/* All Stops Included in Route */}
          <div className="mt-2.5 rounded-lg border border-border/70 bg-secondary/30 p-2.5">
            <p className="flex items-center gap-1 text-[11px] font-semibold text-foreground">
              <RouteIcon className="size-3.5 text-primary" />
              All {selectedTour.stops.length} places routed on map:
            </p>
            <ol className="mt-1.5 flex flex-wrap gap-1.5">
              {selectedTour.stops.map((stop, idx) => (
                <li
                  key={stop.id}
                  className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2 py-0.5 text-[11px] text-foreground"
                >
                  <span className="inline-flex size-4 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground">
                    {idx + 1}
                  </span>
                  <span>{stop.name}</span>
                </li>
              ))}
            </ol>
          </div>

          {/* Day-by-Day Summary */}
          <ol className="mt-3 space-y-1.5">
            {selectedTour.itinerary.map((step) => (
              <li
                key={step.day}
                className="flex items-start gap-2 rounded-lg border border-border/70 bg-card/70 px-2.5 py-2 text-xs"
              >
                <span className="shrink-0 rounded bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                  {step.day}
                </span>
                <div className="min-w-0">
                  <p className="font-medium text-foreground">{step.title}</p>
                  <p className="text-[11px] text-muted-foreground">{step.desc}</p>
                </div>
              </li>
            ))}
          </ol>

          {/* Compact INR Group Cost Estimator */}
          <div className="mt-3 rounded-xl border border-border bg-secondary/40 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-foreground">
                  Group Estimate ({selectedTour.unitNoun}s)
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {formatINR(selectedTour.priceInr)} {selectedTour.priceUnit}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 w-7 p-0"
                  onClick={() => {
                    const step = selectedTour.category === "school" ? 5 : 1;
                    const min = selectedTour.category === "school" ? 15 : 1;
                    setQty((prev) => Math.max(min, prev - step));
                  }}
                >
                  -
                </Button>
                <span className="min-w-7 text-center text-xs font-bold">{qty}</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 w-7 p-0"
                  onClick={() => {
                    const step = selectedTour.category === "school" ? 5 : 1;
                    setQty((prev) => Math.min(200, prev + step));
                  }}
                >
                  +
                </Button>
              </div>
            </div>

            <div className="mt-2.5 flex flex-wrap gap-3 text-[11px]">
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={includeEvAssist}
                  onChange={(e) => setIncludeEvAssist(e.target.checked)}
                  className="rounded border-border"
                />
                <span>EV &amp; Parking Assist (+₹1,200)</span>
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={includeTransport}
                  onChange={(e) => setIncludeTransport(e.target.checked)}
                  className="rounded border-border"
                />
                <span>
                  {selectedTour.category === "school"
                    ? "45-Seater AC Bus (+₹18,000)"
                    : "Private Cab / Tempo (+₹5,500)"}
                </span>
              </label>
            </div>

            <div className="mt-2.5 flex items-center justify-between border-t border-border/70 pt-2">
              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                <IndianRupee className="size-3.5 text-primary" />
                Est. Total ({formatINR(estimatedTotal / Math.max(1, qty))} / {selectedTour.unitNoun})
              </span>
              <span className="text-sm font-bold text-foreground">
                {formatINR(estimatedTotal)}
              </span>
            </div>
          </div>

          {/* 1-Click Build Tour Plan on Map for Review */}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              className="gap-1.5"
              disabled={Boolean(buildingTourId)}
              onClick={() => onBuildTourPlan(selectedTour)}
            >
              {buildingTourId === selectedTour.id ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Compass className="size-3.5" />
              )}
              {buildingTourId === selectedTour.id
                ? "Building plan on map…"
                : "Build Tour Plan"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="gap-1.5"
              disabled={Boolean(buildingTourId)}
              onClick={() => onExploreOnMap(selectedTour)}
            >
              <MapPin className="size-3.5" />
              Search Destination
            </Button>
          </div>
        </div>
      ) : null}

      {/* Tour Suggestion Cards */}
      <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {filteredTours.map((tour) => {
          const groupMeta = TOUR_GROUP_OPTIONS.find((g) => g.id === tour.category);
          const isSelected = selectedTour?.id === tour.id;
          const isBuilding = buildingTourId === tour.id;
          return (
            <div
              key={tour.id}
              className={`flex flex-col justify-between rounded-xl border p-3 transition ${
                isSelected
                  ? "border-primary bg-primary/5"
                  : "border-border bg-background hover:border-primary/40"
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-foreground">
                    <span className={`size-2 rounded-full ${groupMeta?.dotClass ?? "bg-primary"}`} />
                    {groupMeta?.shortLabel}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                    <Calendar className="size-3" />
                    {tour.days}D/{tour.nights}N · {tour.stops.length} places
                  </span>
                </div>

                <h4 className="mt-1 text-sm font-semibold leading-snug text-foreground">
                  {tour.title}
                </h4>
                <p className="text-[11px] text-muted-foreground">
                  {tour.region} · {tour.groupFit}
                </p>

                {/* Included stops preview */}
                <p className="mt-2 line-clamp-2 text-[11px] text-muted-foreground">
                  <span className="font-medium text-foreground">Places:</span>{" "}
                  {tour.stops.map((s) => s.name).join(" → ")}
                </p>

                <div className="mt-2 flex flex-wrap gap-1">
                  {tour.evReady ? (
                    <span className="inline-flex items-center gap-1 rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                      <Zap className="size-2.5" /> EV
                    </span>
                  ) : null}
                  {tour.parkingVerified ? (
                    <span className="inline-flex items-center gap-1 rounded bg-blue-500/10 px-1.5 py-0.5 text-[10px] font-medium text-blue-700 dark:text-blue-300">
                      <CircleParking className="size-2.5" /> Parking
                    </span>
                  ) : null}
                  {tour.hotelIncluded ? (
                    <span className="inline-flex items-center gap-1 rounded bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300">
                      <BedDouble className="size-2.5" /> Stays
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between gap-2 border-t border-border/60 pt-2.5">
                <div>
                  <span className="text-sm font-bold text-foreground">
                    {formatINR(tour.priceInr)}
                  </span>
                  <span className="ml-1 text-[10px] text-muted-foreground">{tour.priceUnit}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 px-2.5 text-[11px]"
                    onClick={() => openTourDetail(tour)}
                  >
                    Details
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    className="h-7 gap-1 px-2.5 text-[11px]"
                    disabled={Boolean(buildingTourId)}
                    onClick={() => onBuildTourPlan(tour)}
                  >
                    {isBuilding ? (
                      <Loader2 className="size-3 animate-spin" />
                    ) : (
                      <Compass className="size-3" />
                    )}
                    {isBuilding ? "Building…" : "Build Tour Plan"}
                  </Button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
