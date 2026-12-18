import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useNavigate } from "@tanstack/react-router";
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
  ChevronRight,
  Route,
  ListChecks,
  Share2,
  Check,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  SEASONAL_TOUR_PLANS,
  SEASON_OPTIONS,
  TOUR_GROUP_OPTIONS,
  detectCurrentSeason,
  shareTourPlan,
  type TravelSeason,
  type TourGroupType,
  type SeasonalTourPlan,
} from "@/lib/seasonal-tours";
import { listPublicSeasonalTours } from "@/lib/seasonal-tours.functions";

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

export function SeasonalTourSuggestions({ onBuildTourPlan }: Props) {
  const navigate = useNavigate();
  const [season, setSeason] = useState<TravelSeason>(() => detectCurrentSeason());
  const [category, setCategory] = useState<TourGroupType | "all">("all");
  const [copiedTourId, setCopiedTourId] = useState<string | null>(null);
  const fetchAdminTours = useServerFn(listPublicSeasonalTours);

  const adminToursQuery = useQuery({
    queryKey: ["seasonal-tours", "public"],
    queryFn: () => fetchAdminTours(),
    staleTime: 60_000,
  });

  const allTours = useMemo(
    () => [...(adminToursQuery.data ?? []), ...SEASONAL_TOUR_PLANS],
    [adminToursQuery.data],
  );

  const filteredTours = useMemo(
    () =>
      allTours.filter(
        (tour) =>
          tour.season === season &&
          (category === "all" || tour.category === category),
      ),
    [allTours, season, category],
  );

  const handleShare = async (tour: SeasonalTourPlan) => {
    const result = await shareTourPlan(tour);
    if (result === "copied") {
      setCopiedTourId(tour.id);
      window.setTimeout(() => setCopiedTourId(null), 2000);
    }
  };

  const activeSeasonMeta =
    SEASON_OPTIONS.find((s) => s.id === season) ?? SEASON_OPTIONS[0];

  const openTourDetailPage = (tourId: string) => {
    void navigate({
      to: "/seasonal-tour/$tourId",
      params: { tourId },
    });
  };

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
              {activeSeasonMeta.tagline} Tap any tour to open its full itinerary
              and stop details, or click{" "}
              <span className="font-medium text-foreground">Build Tour Plan</span>{" "}
              to route all stops onto the map.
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
                onClick={() => setSeason(tab.id)}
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
            onClick={() => setCategory("all")}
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
                onClick={() => setCategory(tab.id)}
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

      <div className="grid gap-3 sm:grid-cols-2">
        {filteredTours.map((tour) => {
          const groupMeta = TOUR_GROUP_OPTIONS.find(
            (g) => g.id === tour.category,
          );
          return (
            <div
              key={tour.id}
              role="button"
              tabIndex={0}
              onClick={() => openTourDetailPage(tour.id)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  openTourDetailPage(tour.id);
                }
              }}
              className="group flex cursor-pointer flex-col justify-between rounded-xl border border-border bg-card p-3.5 text-left transition hover:border-primary/50 hover:bg-accent/20"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
                        {groupMeta?.shortLabel ?? tour.category}
                      </Badge>
                      {tour.isAdminCustom ? (
                        <Badge className="px-1.5 py-0 text-[10px]">Featured</Badge>
                      ) : null}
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
                    <h3 className="mt-1.5 text-sm font-semibold leading-snug text-foreground group-hover:text-primary">
                      {tour.title}
                    </h3>
                  </div>
                  <ChevronRight className="mt-1 size-4 shrink-0 text-muted-foreground/70 transition group-hover:translate-x-0.5 group-hover:text-primary" />
                </div>

                <p className="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground">
                  <MapPin className="size-3 shrink-0 text-primary" />
                  <span className="truncate">{tour.region}</span>
                </p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {tour.groupFit}
                </p>

                <div className="mt-2.5 rounded-lg border border-border/70 bg-background/80 p-2">
                  <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-primary">
                    <ListChecks className="size-3" />
                    Itinerary ({tour.itinerary.length} days)
                  </p>
                  <ul className="mt-1 space-y-0.5">
                    {tour.itinerary.slice(0, 3).map((step) => (
                      <li
                        key={step.day}
                        className="truncate text-[11px] text-muted-foreground"
                      >
                        <span className="font-medium text-foreground">
                          {step.day}:
                        </span>{" "}
                        {step.title}
                      </li>
                    ))}
                    {tour.itinerary.length > 3 ? (
                      <li className="text-[10px] font-medium text-primary">
                        +{tour.itinerary.length - 3} more day — tap for full details
                      </li>
                    ) : null}
                  </ul>
                </div>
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
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 gap-1 px-2 text-[11px]"
                    title="Share tour (opens only on godinexus.com or Namma Spot app)"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleShare(tour);
                    }}
                  >
                    {copiedTourId === tour.id ? (
                      <>
                        <Check className="size-3 text-emerald-600" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Share2 className="size-3" />
                        Share
                      </>
                    )}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    className="h-7 gap-1 px-2.5 text-[11px]"
                    onClick={(e) => {
                      e.stopPropagation();
                      onBuildTourPlan(tour);
                    }}
                  >
                    <Compass className="size-3" />
                    Build Tour Plan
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
