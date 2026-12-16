import { Link } from "@tanstack/react-router";
import {
  Heart,
  Star,
  UtensilsCrossed,
  BedDouble,
  ShoppingBag,
  CircleParking,
  Zap,
  Camera,
  ChevronDown,
  SlidersHorizontal,
  Compass,
  Sparkles,
  PlayCircle,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { HomeCopy } from "@/lib/i18n";

export type HomeCategoryId =
  | "nearme"
  | "favourites"
  | "food"
  | "hotels"
  | "shopping"
  | "parking"
  | "ev"
  | "sights";

type CategoryChipsProps = {
  activeCategory: HomeCategoryId;
  onSelectCategory: (cat: HomeCategoryId) => void;
  favoritesCount: number;
  rangeKm: number;
  ranges: number[];
  onChangeRange: (km: number) => void;
  onOpenCustomTour: () => void;
  t: HomeCopy;
};

export function CategoryChips({
  activeCategory,
  onSelectCategory,
  favoritesCount,
  rangeKm,
  ranges,
  onChangeRange,
  onOpenCustomTour,
  t,
}: CategoryChipsProps) {
  const chips: Array<{
    id: HomeCategoryId;
    label: string;
    icon: typeof Star;
    badge?: number;
  }> = [
    {
      id: "favourites",
      label: t.catFavourites,
      icon: Heart,
      badge: favoritesCount > 0 ? favoritesCount : undefined,
    },
    { id: "nearme", label: t.catNearMe, icon: Star },
    { id: "food", label: t.catFood, icon: UtensilsCrossed },
    { id: "hotels", label: t.catHotels, icon: BedDouble },
    { id: "shopping", label: t.catShopping, icon: ShoppingBag },
    { id: "parking", label: t.catParking, icon: CircleParking },
    { id: "ev", label: t.catEvCharging, icon: Zap },
    { id: "sights", label: t.catMustSee, icon: Camera },
  ];

  return (
    <div
      className="pointer-events-auto ns-no-scrollbar flex flex-nowrap items-center gap-1.5 overflow-x-auto py-0.5 sm:gap-2"
      role="tablist"
      aria-label="Quick discovery categories"
    >
      {chips.map((chip) => {
        const Icon = chip.icon;
        const active = activeCategory === chip.id;
        return (
          <button
            key={chip.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onSelectCategory(chip.id)}
            className={`inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-3 text-[11.5px] font-semibold transition-all duration-200 active:scale-95 sm:h-9 sm:gap-1.5 sm:px-3.5 sm:text-[13px] ${
              active
                ? "bg-[#8F3A00] text-white shadow-[0_4px_12px_-3px_rgba(143,58,0,0.48)]"
                : "bg-white/95 text-[#1E293B] shadow-[0_3px_10px_-4px_rgba(15,23,42,0.12)] ring-1 ring-slate-200/80 hover:bg-white hover:ring-[#8F3A00]/40"
            }`}
          >
            <Icon
              className={`size-3 shrink-0 sm:size-3.5 ${
                active
                  ? chip.id === "nearme"
                    ? "fill-white/20 text-white"
                    : "text-white"
                  : "text-slate-600"
              }`}
            />
            <span>{chip.label}</span>
            {chip.badge ? (
              <span
                className={`ml-0.5 rounded-full px-1.5 text-[9.5px] font-bold ${
                  active ? "bg-white/20 text-white" : "bg-[#8F3A00]/12 text-[#8F3A00]"
                }`}
              >
                {chip.badge}
              </span>
            ) : null}
          </button>
        );
      })}

      {/* More dropdown: Search range + Seasonal / Custom Tours + Demo Videos */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-white/95 px-3 text-[11.5px] font-semibold text-[#1E293B] shadow-[0_3px_10px_-4px_rgba(15,23,42,0.12)] ring-1 ring-slate-200/80 transition-all duration-200 hover:bg-white hover:ring-[#8F3A00]/40 active:scale-95 sm:h-9 sm:px-3.5 sm:text-[13px]"
          >
            <span>{t.catMore}</span>
            <ChevronDown className="size-3 text-slate-500 sm:size-3.5" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56 rounded-2xl p-2 shadow-xl">
          <DropdownMenuLabel className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <SlidersHorizontal className="size-3.5 text-[#8F3A00]" />
            {t.searchRange} ({rangeKm} km)
          </DropdownMenuLabel>
          <div className="mb-1.5 flex items-center gap-1.5 px-2 py-1">
            {ranges.map((km) => (
              <button
                key={km}
                type="button"
                onClick={() => onChangeRange(km)}
                className={`flex-1 rounded-full py-1 text-xs font-semibold transition ${
                  rangeKm === km
                    ? "bg-[#8F3A00] text-white shadow-xs"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {km} km
              </button>
            ))}
          </div>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onSelect={onOpenCustomTour}
            className="cursor-pointer rounded-xl px-2.5 py-2 text-xs font-medium"
          >
            <Compass className="size-4 text-[#8F3A00]" />
            Custom Tour Builder
          </DropdownMenuItem>
          <DropdownMenuItem asChild className="rounded-xl px-2.5 py-2 text-xs font-medium">
            <Link to="/seasonal-tours">
              <Sparkles className="size-4 text-[#8F3A00]" />
              Seasonal Tours
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild className="rounded-xl px-2.5 py-2 text-xs font-medium">
            <Link to="/demo-videos">
              <PlayCircle className="size-4 text-[#8F3A00]" />
              Demo Videos
            </Link>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
