import { useState } from "react";
import { ChevronRight, FolderOpen, MapPin, Play, Trash2 } from "lucide-react";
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
  variant?: "pill" | "card";
  controlledOpen?: boolean;
  onControlledOpenChange?: (open: boolean) => void;
  hideTrigger?: boolean;
};

export function SavedTourPlansSheet({
  plans,
  onLoadPlan,
  onStartPlan,
  onDeletePlan,
  variant = "card",
  controlledOpen,
  onControlledOpenChange,
  hideTrigger = false,
}: Props) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = typeof controlledOpen === "boolean" ? controlledOpen : internalOpen;
  const setOpen = (next: boolean) => {
    if (typeof controlledOpen === "boolean") onControlledOpenChange?.(next);
    else setInternalOpen(next);
  };

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      {!hideTrigger ? <SheetTrigger asChild>
        {variant === "pill" ? (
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
        ) : (
          <button
            type="button"
            className="mt-3 flex w-full items-center justify-between gap-3 rounded-xl border border-border bg-card px-3.5 py-2.5 text-left transition hover:border-primary/50 hover:bg-accent/30"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <FolderOpen className="size-4" />
              </span>
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                  <span className="truncate">Saved Tour Plans</span>
                  <span className="rounded-full bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                    {plans.length}
                  </span>
                </p>
                <p className="truncate text-[11px] text-muted-foreground">
                  {plans.length > 0
                    ? "Open folder to view on map or start a saved tour"
                    : "Your saved tour plans folder is empty"}
                </p>
              </div>
            </div>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
          </button>
        )}
      </SheetTrigger> : null}
      <SheetContent side="right" className="w-[88vw] max-w-md overflow-y-auto">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2 text-base">
            <FolderOpen className="size-4 text-primary" />
            Saved Tour Plans Folder ({plans.length})
          </SheetTitle>
        </SheetHeader>

        {plans.length === 0 ? (
          <div className="mt-6 rounded-xl border border-dashed border-border bg-muted/20 p-5 text-center">
            <FolderOpen className="mx-auto size-7 text-muted-foreground/60" />
            <p className="mt-2 text-sm font-medium text-foreground">
              Your saved tour folder is empty
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Build a custom, auto, or seasonal tour plan and save it here to
              pull onto the map anytime without cluttering the home screen.
            </p>
          </div>
        ) : (
          <ul className="mt-4 space-y-2.5">
            {plans.map((item) => (
              <li
                key={`saved-folder-${item.id}`}
                className="rounded-xl border border-border bg-card p-3 shadow-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="truncate text-sm font-semibold text-foreground">
                        {item.name}
                      </p>
                      <Badge
                        variant={item.kind === "custom" ? "default" : "secondary"}
                        className="text-[10px]"
                      >
                        {item.kind === "custom" ? "Custom" : "Auto"}
                      </Badge>
                    </div>
                    <p className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground">
                      <MapPin className="size-3 shrink-0 text-primary" />
                      <span className="truncate">{item.destination.name}</span>
                    </p>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      {item.plan.distanceText} · {item.plan.durationText} ·{" "}
                      {item.plan.tourStops.length}{" "}
                      {item.plan.tourStops.length === 1 ? "stop" : "stops"}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-7 px-1.5 text-muted-foreground hover:text-destructive"
                    aria-label={`Delete ${item.name}`}
                    onClick={() => onDeletePlan(item.id)}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>

                <div className="mt-2.5 flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 flex-1 text-xs"
                    onClick={() => {
                      onLoadPlan(item);
                      setOpen(false);
                    }}
                  >
                    View on Map
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="default"
                    className="h-7 flex-1 gap-1 text-xs"
                    onClick={() => {
                      onStartPlan(item);
                      setOpen(false);
                    }}
                  >
                    <Play className="size-3" />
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
