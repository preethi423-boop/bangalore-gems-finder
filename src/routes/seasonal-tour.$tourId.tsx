import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowLeft,
  CheckCircle2,
  Compass,
  Hotel,
  IndianRupee,
  MapPin,
  Navigation,
  ParkingCircle,
  Route as RouteIcon,
  Sparkles,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  SEASONAL_TOUR_PLANS,
  SEASON_OPTIONS,
  TOUR_GROUP_OPTIONS,
  saveSeasonalTourAction,
  type SeasonalTourPlan,
} from "@/lib/seasonal-tours";

export const Route = createFileRoute("/seasonal-tour/$tourId")({
  head: ({ params }) => {
    const tour = SEASONAL_TOUR_PLANS.find((t) => t.id === params.tourId);
    return {
      meta: [
        {
          title: tour
            ? `${tour.title} — Seasonal Tour Details · Namma Spot`
            : "Tour Details — Namma Spot",
        },
        {
          name: "description",
          content: tour
            ? `${tour.title} (${tour.days}D / ${tour.nights}N) in ${tour.region}. ${tour.stops.length} stops, full day-by-day itinerary, and 1-click map tour builder.`
            : "Seasonal tour itinerary and multi-stop map planner on Namma Spot.",
        },
      ],
    };
  },
  component: SeasonalTourDetailPage,
});

function formatInr(amount: number): string {
  return `₹${amount.toLocaleString("en-IN")}`;
}

function SeasonalTourDetailPage() {
  const { tourId } = Route.useParams();
  const navigate = useNavigate();
  const tour: SeasonalTourPlan | undefined = SEASONAL_TOUR_PLANS.find(
    (t) => t.id === tourId,
  );
  const [qty, setQty] = useState<number>(tour?.defaultQty ?? 2);

  if (!tour) {
    return (
      <main className="min-h-screen w-full bg-background text-foreground">
        <div className="mx-auto max-w-3xl px-4 py-12 text-center">
          <p className="text-base font-semibold">Tour plan not found</p>
          <p className="mt-1 text-sm text-muted-foreground">
            The seasonal tour you selected could not be found.
          </p>
          <Button asChild size="sm" className="mt-4 gap-1.5">
            <Link to="/seasonal-tours">
              <ArrowLeft className="size-4" />
              Back to Seasonal Tours
            </Link>
          </Button>
        </div>
      </main>
    );
  }

  const seasonMeta = SEASON_OPTIONS.find((s) => s.id === tour.season);
  const groupMeta = TOUR_GROUP_OPTIONS.find((g) => g.id === tour.category);
  const effectiveQty = Math.max(1, Math.min(120, qty || tour.defaultQty || 1));
  const estimatedTotal = tour.priceInr * effectiveQty;

  const handleBuildTourPlan = () => {
    saveSeasonalTourAction({ mode: "build", tour });
    void navigate({ to: "/" });
  };

  const handleExploreOnMap = () => {
    saveSeasonalTourAction({ mode: "search", tour });
    void navigate({ to: "/" });
  };

  return (
    <main className="min-h-screen w-full bg-background text-foreground">
      <header className="sticky top-0 z-20 border-b border-border bg-card/95 backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <Button
              asChild
              variant="ghost"
              size="sm"
              className="shrink-0 gap-1.5 px-2.5"
            >
              <Link to="/seasonal-tours">
                <ArrowLeft className="size-4" />
                All tours
              </Link>
            </Button>
            <div className="min-w-0">
              <h1 className="flex items-center gap-1.5 truncate text-sm font-semibold sm:text-base">
                <Sparkles className="size-4 shrink-0 text-primary" />
                <span className="truncate">{tour.title}</span>
              </h1>
              <p className="truncate text-[11px] text-muted-foreground">
                {tour.region} · {tour.days}D / {tour.nights}N ·{" "}
                {tour.windowLabel}
              </p>
            </div>
          </div>
          <Button
            asChild
            size="sm"
            variant="outline"
            className="shrink-0 gap-1.5"
          >
            <Link to="/">
              <Compass className="size-3.5" />
              Map
            </Link>
          </Button>
        </div>
      </header>

      <div className="mx-auto max-w-4xl space-y-4 px-4 pb-14 pt-4">
        <div className="rounded-xl border border-primary/30 bg-card p-4 shadow-sm sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-1.5">
                {seasonMeta ? (
                  <Badge variant="secondary" className="text-[11px]">
                    {seasonMeta.label} ({seasonMeta.months})
                  </Badge>
                ) : null}
                <Badge className="text-[11px]">
                  {groupMeta?.label ?? tour.category}
                </Badge>
                <Badge variant="outline" className="text-[11px]">
                  {tour.days}D / {tour.nights}N
                </Badge>
                <Badge variant="outline" className="text-[11px]">
                  {tour.windowLabel}
                </Badge>
              </div>

              <h2 className="mt-2 text-lg font-bold tracking-tight text-foreground sm:text-xl">
                {tour.title}
              </h2>
              <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground sm:text-sm">
                <MapPin className="size-3.5 shrink-0 text-primary" />
                <span>
                  {tour.region} · {tour.groupFit}
                </span>
              </p>

              <div className="mt-2.5 flex flex-wrap gap-1.5 text-[11px]">
                {tour.evReady ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-0.5 font-medium text-emerald-700 dark:text-emerald-400">
                    <Zap className="size-3" /> EV-friendly
                  </span>
                ) : null}
                {tour.parkingVerified ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/10 px-2.5 py-0.5 font-medium text-sky-700 dark:text-sky-400">
                    <ParkingCircle className="size-3" /> Parking verified
                  </span>
                ) : null}
                {tour.hotelIncluded ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2.5 py-0.5 font-medium text-amber-700 dark:text-amber-400">
                    <Hotel className="size-3" /> Stay options
                  </span>
                ) : null}
              </div>
            </div>

            <div className="rounded-xl bg-primary/10 px-3.5 py-2.5 text-right">
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                Est. budget
              </p>
              <p className="flex items-center justify-end gap-0.5 text-lg font-bold text-primary">
                <IndianRupee className="size-4" />
                {formatInr(estimatedTotal).replace("₹", "")}
              </p>
              <p className="text-[11px] text-muted-foreground">
                for {effectiveQty} {tour.unitNoun} ({formatInr(tour.priceInr)}{" "}
                {tour.priceUnit})
              </p>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3.5">
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <span>Qty ({tour.unitNoun}):</span>
              <input
                type="number"
                min={1}
                max={120}
                value={qty}
                onChange={(e) =>
                  setQty(Math.max(1, Number(e.target.value) || 1))
                }
                className="h-8 w-20 rounded-md border border-border bg-background px-2.5 text-xs font-medium text-foreground"
              />
            </label>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 gap-1.5 text-xs"
                onClick={handleExploreOnMap}
              >
                <Navigation className="size-3.5" />
                Explore on Map
              </Button>
              <Button
                type="button"
                size="sm"
                className="h-9 gap-1.5 text-xs"
                onClick={handleBuildTourPlan}
              >
                <Compass className="size-3.5" />
                Build {tour.stops.length}-Stop Plan on Map
              </Button>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
            <RouteIcon className="size-4 text-primary" />
            All {tour.stops.length} Places Routed on Map
          </h3>
          <ol className="mt-3 space-y-2">
            {tour.stops.map((stop, idx) => (
              <li
                key={stop.id}
                className="flex items-start gap-2.5 rounded-lg border border-border/70 bg-background p-2.5 text-xs"
              >
                <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-[11px] font-semibold text-primary">
                  {idx + 1}
                </span>
                <div className="min-w-0">
                  <p className="font-semibold text-foreground">{stop.name}</p>
                  {stop.address ? (
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {stop.address}
                    </p>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
        </div>

        <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
          <h3 className="text-sm font-semibold text-foreground">
            Day-by-Day Itinerary ({tour.days} Days)
          </h3>
          <div className="mt-3 space-y-2.5">
            {tour.itinerary.map((step) => (
              <div
                key={step.day}
                className="rounded-lg border border-border/80 bg-background p-3 text-xs"
              >
                <p className="font-semibold text-primary">
                  {step.day}:{" "}
                  <span className="text-foreground">{step.title}</span>
                </p>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  {step.desc}
                </p>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
          <h3 className="text-sm font-semibold text-foreground">
            Tour Highlights
          </h3>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {tour.highlights.map((item) => (
              <span
                key={item}
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3 py-1 text-xs text-foreground"
              >
                <CheckCircle2 className="size-3.5 text-primary" />
                {item}
              </span>
            ))}
          </div>
        </div>
      </div>
    </main>
  );
}
