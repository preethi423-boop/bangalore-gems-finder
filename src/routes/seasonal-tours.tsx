import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Compass, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SeasonalTourSuggestions } from "@/components/SeasonalTourSuggestions";
import {
  saveSeasonalTourAction,
  type SeasonalTourPlan,
} from "@/lib/seasonal-tours";

export const Route = createFileRoute("/seasonal-tours")({
  head: () => ({
    meta: [
      { title: "Seasonal Tour Plans — Namma Spot · Across India" },
      {
        name: "description",
        content:
          "Explore curated Winter, Summer, Monsoon, and Festive tour plans for Couples, Family Tours, Bachelor Parties, and School Outings on Namma Spot.",
      },
    ],
  }),
  component: SeasonalToursPage,
});

function SeasonalToursPage() {
  const navigate = useNavigate();

  const handleBuildTourPlan = (tour: SeasonalTourPlan) => {
    saveSeasonalTourAction({ mode: "build", tour });
    void navigate({ to: "/" });
  };

  const handleExploreOnMap = (tour: SeasonalTourPlan) => {
    saveSeasonalTourAction({ mode: "search", tour });
    void navigate({ to: "/" });
  };

  return (
    <main className="min-h-screen w-full bg-background text-foreground">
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
              <h1 className="flex items-center gap-1.5 truncate text-sm font-semibold sm:text-base">
                <Sparkles className="size-4 shrink-0 text-primary" />
                Seasonal Tour Plans
              </h1>
              <p className="truncate text-[11px] text-muted-foreground">
                Namma Spot · Across India · Couples, Family, Bachelor &amp; School Trips
              </p>
            </div>
          </div>
          <Button asChild size="sm" variant="outline" className="hidden shrink-0 gap-1.5 sm:inline-flex">
            <Link to="/">
              <Compass className="size-3.5" />
              Open Map
            </Link>
          </Button>
        </div>
      </header>

      <div className="mx-auto max-w-5xl px-4 pb-12 pt-3">
        <SeasonalTourSuggestions
          onExploreOnMap={handleExploreOnMap}
          onBuildTourPlan={handleBuildTourPlan}
        />
      </div>
    </main>
  );
}
