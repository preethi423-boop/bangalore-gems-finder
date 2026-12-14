import { useState } from "react";
import { FolderOpen, MapPin, Play, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import type { SavedTourPlanRecord } from "@/lib/tour-route";

type Props = {
  plans: SavedTourPlanRecord[];
  onLoadPlan: (item: SavedTourPlanRecord) => void;
  onStartPlan: (item: SavedTourPlanRecord) => void;
  onDeletePlan: (id: string) => void;
};

export function SavedTourPlansSheet({
  plans,
  onLoadPlan,
  onStartPlan,
  onDeletePlan,
}: Props) {
  const [open, setOpen] = useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <button
          type="button"
          className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-border bg-card/90 px-2 py-1 text-[11px] text-muted-foreground backdrop-blur transition hover:border-primary/50 hover:text-foreground sm:px-3 sm:text-xs"
        >
          <FolderOpen className="size-3 sm:size-3.5 text-primary" />
          <span>Saved tours</span>
          {plans.length > 0 ? (
            <span className="rounded-full bg-primary px-1.5 text-[10px] font-semibold text-primary-foreground">
              {plans.length}
            </span>
          ) : null}
        </button>
      </SheetTrigger>
      <SheetContent side="right" className="w-[88vw] max-w-md overflow-y-auto">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2 text-base">
            <FolderOpen className="size-4 text-primary" />
            Saved Tour Plans Folder
            {plans.length > 0 ? (
              <Badge variant="secondary" className="text-[11px]">
                {plans.length}
              </Badge>
            ) : null}
          </SheetTitle>
        </SheetHeader>

        {plans.length === 0 ? (
          <div className="mt-6 rounded-xl border border-dashed border-border p-6 text-center">
            <FolderOpen className="mx-auto size-8 text-muted-foreground/60" />
            <p className="mt-2 text-sm font-medium text-foreground">Your tour folder is empty</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Build any tour plan from Seasonal tours or Customise my plan and tap “Save plan” to keep it organized here.
            </p>
          </div>
        ) : (
          <ul className="mt-4 space-y-2.5">
            {plans.map((item) => (
              <li
                key={item.id}
                className="rounded-xl border border-border bg-card p-3 shadow-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="truncate text-sm font-semibold text-foreground">{item.name}</p>
                      <Badge variant="secondary" className="text-[10px]">
                        {item.kind === "custom" ? "Custom" : "Auto"}
                      </Badge>
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {item.plan.distanceText} · {item.plan.durationText} ·{" "}
                      {item.plan.tourStops.length}{" "}
                      {item.plan.tourStops.length === 1 ? "stop" : "stops"}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-7 shrink-0 text-muted-foreground hover:text-destructive"
                    aria-label={`Delete ${item.name}`}
                    onClick={() => onDeletePlan(item.id)}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>

                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 gap-1 px-2.5 text-xs"
                    onClick={() => {
                      setOpen(false);
                      onLoadPlan(item);
                    }}
                  >
                    <MapPin className="size-3.5" />
                    View on Map
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    className="h-7 gap-1 px-2.5 text-xs"
                    onClick={() => {
                      setOpen(false);
                      onStartPlan(item);
                    }}
                  >
                    <Play className="size-3.5" />
                    Start
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </SheetContent>
    </Sheet>
  );
}
