import { useMemo, useState } from "react";
import {
  Calendar,
  Compass,
  Heart,
  Users,
  PartyPopper,
  GraduationCap,
  MapPin,
  Sparkles,
  IndianRupee,
  Sun,
  CloudRain,
  Snowflake,
  Flame,
  Navigation,
  ChevronRight,
  CheckCircle2,
  Route,
  Zap,
  ParkingCircle,
  Hotel,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  SEASONAL_TOUR_PLANS,
  SEASON_OPTIONS,
  TOUR_GROUP_OPTIONS,
  detectCurrentSeason,
  type TravelSeason,
  type TourGroupType,
  type SeasonalTourPlan,
} from "@/lib/seasonal-tours";

type Props = {
  onBuildTourPlan: (tour: SeasonalTourPlan) => void;
  onExploreOnMap?: (tour: SeasonalTourPlan) => void;
};

const SEASON_ICONS: Record<TravelSeason, typeof Snowflake> = {
  winter: Snowflake,
  summer: Sun,
  monsoon: CloudRain,
  festive: Flame,
};

const GROUP_ICONS: Record<TourGroupType | "all", typeof Sparkles> = {
  all: Sparkles,
  couples: Heart,
  family: Users,
  bachelor: PartyPopper,
  school: GraduationCap,
};

function formatInr(amount: number): string {
  return `₹${amount.toLocaleString("en-IN")}`;
}

export function SeasonalTourSuggestions({
  onBuildTourPlan,
  onExploreOnMap,
}: Props) {
  const [season, setSeason] = useState<TravelSeason>(() => detectCurrentSeason());
  const [category, setCategory] = useState<TourGroupType | "all">("all");
  const [selectedTourId, setSelectedTourId] = useState<string | null>(null);
  const [qty, setQty] = useState<number>(2);

  const filteredTours = useMemo(
    () =>
      SEASONAL_TOUR_PLANS.filter(
        (tour) =>
          tour.season === season &&
          (category === "all" || tour.category === category),
      ),
    [season, category],
  );

  const selectedTour = useMemo(
    () =>
      filteredTours.find((t) => t.id === selectedTourId) ??
      filteredTours[0] ??
      null,
    [filteredTours, selectedTourId],
  );

  const activeSeasonMeta =
    SEASON_OPTIONS.find((s) => s.id === season) ?? SEASON_OPTIONS[0];

  const handleSelectTour = (tour: SeasonalTourPlan) => {
    setSelectedTourId(tour.id);
    setQty(tour.defaultQty);
  };

  const handleSeasonChange = (nextSeason: TravelSeason) => {
    setSeason(nextSeason);
    const first = SEASONAL_TOUR_PLANS.find(
      (t) =>
        t.season === nextSeason &&
        (category === "all" || t.category === category),
    );
    if (first) {
      setSelectedTourId(first.id);
      setQty(first.defaultQty);
    }
  };

  const handleCategoryChange = (nextCategory: TourGroupType | "all") => {
    setCategory(nextCategory);
    const first = SEASONAL_TOUR_PLANS.find(
      (t) =>
        t.season === season &&
        (nextCategory === "all" || t.category === nextCategory),
    );
    if (first) {
      setSelectedTourId(first.id);
      setQty(first.defaultQty);
    }
  };

  const effectiveQty = Math.max(
    1,
    Math.min(120, qty || selectedTour?.defaultQty || 1),
  );
  const estimatedTotal = selectedTour
    ? selectedTour.priceInr * effectiveQty
    : 0;

  return (
    <section className="space-y-4">
      <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5">
              <Sparkles className="size-4 text-primary" />
              <h2 className="text-base font-semibold tracking-tight text-foreground sm:text-lg">
                Curated Seasonal Tours Across India
              </h2>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {activeSeasonMeta.tagline} Click{" "}
              <span className="font-medium text-foreground">Build Tour Plan</span>{" "}
              to route all tour stops onto the map for review.
            </p>
          </div>
          <Badge variant="secondary" className="gap-1 text-[11px]">
            <Calendar className="size-3 text-primary" />
            {activeSeasonMeta.months} · {activeSeasonMeta.badge}
          </Badge>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {SEASON_OPTIONS.map((tab) => {
            const Icon = SEASON_ICONS[tab.id];
            const active = season === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSeasonChange(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                  active
                    ? "border-primary bg-primary text-primary-foreground shadow-sm"
                    : "border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground"
                }`}
              >
                <Icon className="size-3.5" />
                <span>{tab.label}</span>
                <span
                  className={`text-[10px] ${
                    active ? "text-primary-foreground/85" : "text-muted-foreground/80"
                  }`}
                >
                  {tab.months}
                </span>
              </button>
            );
          })}
        </div>

        <div className="mt-2.5 flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => handleCategoryChange("all")}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
              category === "all"
                ? "border-primary/60 bg-primary/10 text-primary"
                : "border-border bg-background/60 text-muted-foreground hover:border-primary/30 hover:text-foreground"
            }`}
          >
            <Sparkles className="size-3" />
            <span>All groups</span>
          </button>
          {TOUR_GROUP_OPTIONS.map((tab) => {
            const Icon = GROUP_ICONS[tab.id];
            const active = category === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleCategoryChange(tab.id)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                  active
                    ? "border-primary/60 bg-primary/10 text-primary"
                    : "border-border bg-background/60 text-muted-foreground hover:border-primary/30 hover:text-foreground"
                }`}
              >
                <Icon className="size-3" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        <div className="grid gap-2.5 sm:grid-cols-2 lg:col-span-7">
          {filteredTours.map((tour) => {
            const isSelected = selectedTour?.id === tour.id;
            const groupMeta = TOUR_GROUP_OPTIONS.find(
              (g) => g.id === tour.category,
            );
            return (
              <div
                key={tour.id}
                role="button"
                tabIndex={0}
                onClick={() => handleSelectTour(tour)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    handleSelectTour(tour);
                  }
                }}
                className={`group flex flex-col justify-between rounded-xl border p-3.5 text-left transition cursor-pointer ${
                  isSelected
                    ? "border-primary bg-primary/[0.04] ring-1 ring-primary/30"
                    : "border-border bg-card hover:border-primary/40 hover:bg-accent/20"
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge
                          variant={isSelected ? "default" : "secondary"}
                          className="px-1.5 py-0 text-[10px]"
                        >
                          {groupMeta?.shortLabel ?? tour.category}
                        </Badge>
                        <span className="text-[11px] font-medium text-muted-foreground">
                          {tour.days}D / {tour.nights}N
                        </span>
                        <Badge
                          variant="outline"
                          className="gap-0.5 border-primary/30 px-1.5 py-0 text-[10px] text-primary"
                        >
                          <Route className="size-2.5" />
                          {tour.stops.length} stops
                        </Badge>
                      </div>
                      <h3 className="mt-1.5 text-sm font-semibold leading-snug text-foreground">
                        {tour.title}
                      </h3>
                    </div>
                    <ChevronRight
                      className={`mt-1 size-4 shrink-0 transition ${
                        isSelected
                          ? "translate-x-0.5 text-primary"
                          : "text-muted-foreground/60 group-hover:text-foreground"
                      }`}
                    />
                  </div>

                  <p className="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground">
                    <MapPin className="size-3 shrink-0 text-primary" />
                    <span className="truncate">{tour.region}</span>
                  </p>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {tour.groupFit}
                  </p>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2.5">
                  <div>
                    <p className="flex items-center gap-0.5 text-xs font-semibold text-foreground">
                      <IndianRupee className="size-3 text-primary" />
                      {formatInr(tour.priceInr).replace("₹", "")}
                      <span className="text-[10px] font-normal text-muted-foreground">
                        {tour.priceUnit}
                      </span>
                    </p>
                    <p className="text-[10px] text-muted-foreground">
                      {tour.windowLabel}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    className="h-7 gap-1 px-2.5 text-[11px]"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleSelectTour(tour);
                      onBuildTourPlan(tour);
                    }}
                  >
                    <Compass className="size-3" />
                    Build Tour Plan
                  </Button>
                </div>
              </div>
            );
          })}
        </div>

        {selectedTour ? (
          <div className="lg:col-span-5">
            <div className="sticky top-20 rounded-xl border border-primary/30 bg-card p-4 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge className="text-[10px]">
                      {TOUR_GROUP_OPTIONS.find(
                        (g) => g.id === selectedTour.category,
                      )?.label ?? selectedTour.category}
                    </Badge>
                    <Badge variant="outline" className="text-[10px]">
                      {selectedTour.days}D / {selectedTour.nights}N
                    </Badge>
                    <Badge variant="secondary" className="text-[10px]">
                      {selectedTour.windowLabel}
                    </Badge>
                  </div>
                  <h3 className="mt-1.5 text-base font-semibold text-foreground">
                    {selectedTour.title}
                  </h3>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {selectedTour.region} · {selectedTour.groupFit}
                  </p>
                </div>
                <div className="rounded-lg bg-primary/10 px-2.5 py-1.5 text-right">
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                    Est. budget
                  </p>
                  <p className="text-sm font-bold text-primary">
                    {formatInr(estimatedTotal)}
                  </p>
                  <p className="text-[10px] text-muted-foreground">
                    for {effectiveQty} {selectedTour.unitNoun}
                  </p>
                </div>
              </div>

              <div className="mt-2.5 flex flex-wrap gap-1.5 text-[10px] text-muted-foreground">
                {selectedTour.evReady ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 font-medium text-emerald-700 dark:text-emerald-400">
                    <Zap className="size-3" /> EV-friendly
                  </span>
                ) : null}
                {selectedTour.parkingVerified ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/10 px-2 py-0.5 font-medium text-sky-700 dark:text-sky-400">
                    <ParkingCircle className="size-3" /> Parking verified
                  </span>
                ) : null}
                {selectedTour.hotelIncluded ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2 py-0.5 font-medium text-amber-700 dark:text-amber-400">
                    <Hotel className="size-3" /> Stay options
                  </span>
                ) : null}
              </div>

              <div className="mt-3 rounded-lg border border-border bg-background p-2.5">
                <p className="flex items-center gap-1.5 text-[11px] font-semibold text-foreground">
                  <Route className="size-3.5 text-primary" />
                  All {selectedTour.stops.length} places routed on map
                </p>
                <ol className="mt-1.5 space-y-1">
                  {selectedTour.stops.map((stop, idx) => (
                    <li
                      key={stop.id}
                      className="flex items-start gap-2 text-[11px] text-muted-foreground"
                    >
                      <span className="mt-0.5 inline-flex size-4 shrink-0 items-center justify-center rounded-full bg-primary/15 text-[10px] font-semibold text-primary">
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <span className="font-medium text-foreground">
                          {stop.name}
                        </span>
                        {stop.address ? (
                          <span className="ml-1 text-[10px] text-muted-foreground">
                            — {stop.address}
                          </span>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ol>
              </div>

              <div className="mt-3 flex flex-wrap gap-1.5">
                {selectedTour.highlights.map((item) => (
                  <span
                    key={item}
                    className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2 py-0.5 text-[11px] text-foreground"
                  >
                    <CheckCircle2 className="size-3 text-primary" />
                    {item}
                  </span>
                ))}
              </div>

              <div className="mt-3 grid gap-1.5">
                {selectedTour.itinerary.map((step) => (
                  <div
                    key={step.day}
                    className="rounded-lg border border-border/80 bg-background px-2.5 py-2 text-xs"
                  >
                    <span className="font-semibold text-primary">
                      {step.day}:{" "}
                    </span>
                    <span className="font-medium text-foreground">
                      {step.title}
                    </span>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {step.desc}
                    </p>
                  </div>
                ))}
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  <span>Qty ({selectedTour.unitNoun}):</span>
                  <input
                    type="number"
                    min={1}
                    max={120}
                    value={qty}
                    onChange={(e) =>
                      setQty(Math.max(1, Number(e.target.value) || 1))
                    }
                    className="h-8 w-16 rounded-md border border-border bg-background px-2 text-xs font-medium text-foreground"
                  />
                </label>

                <div className="flex flex-wrap items-center gap-1.5">
                  {onExploreOnMap ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-8 gap-1 text-xs"
                      onClick={() => onExploreOnMap(selectedTour)}
                    >
                      <Navigation className="size-3.5" />
                      Explore on Map
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    size="sm"
                    className="h-8 gap-1 text-xs"
                    onClick={() => onBuildTourPlan(selectedTour)}
                  >
                    <Compass className="size-3.5" />
                    Build {selectedTour.stops.length}-Stop Plan on Map
                  </Button>
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
