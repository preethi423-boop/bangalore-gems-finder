import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  MapPin,
  Star,
  Heart,
  ArrowRight,
  LocateFixed,
  Compass,
  UtensilsCrossed,
  BedDouble,
  ShoppingBag,
  CircleParking,
  Zap,
  Camera,
} from "lucide-react";
import { getPlacePhoto, type PlaceLite } from "@/lib/places.functions";
import { getPlacePhotoWithKey } from "@/lib/places-direct";
import { activeUserKey } from "@/lib/user-key";
import { explorationSignal } from "@/lib/access-session";
import { useAuth } from "@/hooks/useAuth";
import type { HomeCopy } from "@/lib/i18n";

export type NearbyPickItem = PlaceLite & {
  kind?: string;
  categoryLabel?: string;
  distanceKm?: number;
};

const CATEGORY_VISUAL: Record<string, { gradient: string; icon: typeof MapPin; label: string }> = {
  sights: {
    gradient: "from-amber-100 via-orange-100 to-sky-100",
    icon: Camera,
    label: "Landmark",
  },
  streetfood: {
    gradient: "from-orange-100 via-amber-100 to-rose-100",
    icon: UtensilsCrossed,
    label: "Food",
  },
  cafes: {
    gradient: "from-amber-100 via-yellow-50 to-orange-100",
    icon: UtensilsCrossed,
    label: "Cafe & Food",
  },
  stays: {
    gradient: "from-rose-100 via-pink-50 to-amber-100",
    icon: BedDouble,
    label: "Hotel",
  },
  shopping: {
    gradient: "from-violet-100 via-purple-50 to-sky-100",
    icon: ShoppingBag,
    label: "Shopping",
  },
  parking: {
    gradient: "from-blue-100 via-sky-50 to-indigo-100",
    icon: CircleParking,
    label: "Parking",
  },
  evcar: {
    gradient: "from-emerald-100 via-green-50 to-teal-100",
    icon: Zap,
    label: "EV Charging",
  },
  evbike: {
    gradient: "from-lime-100 via-emerald-50 to-green-100",
    icon: Zap,
    label: "Bike EV",
  },
};

function PlacePickCard({
  item,
  isFav,
  onToggleFav,
  onViewDetails,
  viewDetailsLabel,
  gridMode,
}: {
  item: NearbyPickItem;
  isFav: boolean;
  onToggleFav: (item: NearbyPickItem) => void;
  onViewDetails: (item: NearbyPickItem) => void;
  viewDetailsLabel: string;
  gridMode: boolean;
}) {
  const { session } = useAuth();
  const key = activeUserKey();
  const loadPhoto = useServerFn(getPlacePhoto);
  const [imgFailed, setImgFailed] = useState(false);

  const photoQuery = useQuery({
    queryKey: ["place-thumb", item.id, item.photoName, key ? "personal" : "managed"],
    enabled: Boolean(item.photoName && (session || key) && !imgFailed),
    queryFn: async () => {
      explorationSignal();
      if (!item.photoName) return "";
      return key
        ? getPlacePhotoWithKey(key, item.photoName)
        : loadPhoto({ data: { name: item.photoName } });
    },
    staleTime: 10 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    retry: false,
    refetchOnWindowFocus: false,
  });

  const visual = CATEGORY_VISUAL[item.kind ?? ""] ?? {
    gradient: "from-amber-100 via-orange-50 to-sky-100",
    icon: Compass,
    label: item.primaryType || "Place",
  };
  const FallbackIcon = visual.icon;
  const categoryText = item.categoryLabel || item.primaryType || visual.label;

  return (
    <article
      className={`group flex flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_8px_22px_-12px_rgba(15,23,42,0.18)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_14px_30px_-12px_rgba(15,23,42,0.24)] ${
        gridMode ? "w-full" : "w-[172px] shrink-0 snap-start sm:w-[196px]"
      }`}
    >
      {/* Photo container */}
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100">
        {photoQuery.data && !imgFailed ? (
          <img
            src={photoQuery.data}
            alt={item.name}
            loading="lazy"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div
            className={`flex h-full w-full items-center justify-center bg-gradient-to-br ${visual.gradient}`}
          >
            <FallbackIcon className="size-8 text-[#8F3A00]/45" />
          </div>
        )}

        {/* Subtle bottom vignette for rating legibility */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-black/55 to-transparent" />

        {/* Favourite Heart Toggle */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleFav(item);
          }}
          aria-label={isFav ? `Remove ${item.name} from favourites` : `Save ${item.name} to favourites`}
          aria-pressed={isFav}
          className="absolute right-2 top-2 flex size-8 items-center justify-center rounded-full bg-black/25 text-white backdrop-blur-sm transition-all duration-200 hover:bg-black/40 active:scale-90"
        >
          <Heart
            className={`size-4 transition-transform ${
              isFav ? "scale-110 fill-[#FF4D4F] text-[#FF4D4F]" : "text-white"
            }`}
          />
        </button>

        {/* Rating Badge */}
        {typeof item.rating === "number" && item.rating > 0 ? (
          <div className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-bold text-white backdrop-blur-xs">
            <Star className="size-3 fill-amber-400 text-amber-400" />
            <span>{item.rating.toFixed(1)}</span>
          </div>
        ) : null}
      </div>

      {/* Card Body */}
      <div className="flex flex-1 flex-col p-2.5">
        <h3 className="truncate text-[14px] font-bold leading-snug text-[#0F172A]">{item.name}</h3>
        <p className="mt-1 flex items-center gap-1 truncate text-[11.5px] font-medium text-slate-500">
          <MapPin className="size-3 shrink-0 text-[#C25416]" />
          <span className="truncate">
            {item.distanceKm != null ? `${item.distanceKm.toFixed(1)} km • ` : ""}
            {categoryText}
          </span>
        </p>

        <button
          type="button"
          onClick={() => onViewDetails(item)}
          className="mt-2.5 inline-flex w-full items-center justify-center gap-1 rounded-xl bg-[#FDF0E3] px-3 py-2 text-[12px] font-bold text-[#8F3A00] transition-all duration-200 hover:bg-[#FADEC4] active:scale-[0.98]"
        >
          <span>{viewDetailsLabel}</span>
          <ArrowRight className="size-3.5" />
        </button>
      </div>
    </article>
  );
}

function SkeletonPickCard({ gridMode }: { gridMode: boolean }) {
  return (
    <div
      className={`overflow-hidden rounded-2xl border border-slate-200/70 bg-white ${
        gridMode ? "w-full" : "w-[172px] shrink-0 sm:w-[196px]"
      }`}
    >
      <div className="ns-skeleton aspect-[4/3] w-full" />
      <div className="space-y-2 p-2.5">
        <div className="ns-skeleton h-4 w-4/5 rounded-md" />
        <div className="ns-skeleton h-3 w-3/5 rounded-md" />
        <div className="ns-skeleton mt-2 h-8 w-full rounded-xl" />
      </div>
    </div>
  );
}

type NearbyPicksSectionProps = {
  items: NearbyPickItem[];
  loading: boolean;
  favoriteIds: Set<string>;
  onToggleFavorite: (item: NearbyPickItem) => void;
  onViewDetails: (item: NearbyPickItem) => void;
  onDiscoverNearMe: () => void;
  seeAllExpanded: boolean;
  onToggleSeeAll: () => void;
  rangeKm: number;
  activeCategoryLabel?: string;
  t: HomeCopy;
  forceGrid?: boolean;
};

export function NearbyPicksSection({
  items,
  loading,
  favoriteIds,
  onToggleFavorite,
  onViewDetails,
  onDiscoverNearMe,
  seeAllExpanded,
  onToggleSeeAll,
  rangeKm,
  activeCategoryLabel,
  t,
  forceGrid = false,
}: NearbyPicksSectionProps) {
  const isGrid = forceGrid || seeAllExpanded;
  const visibleItems = isGrid ? items : items.slice(0, 12);

  return (
    <section aria-labelledby="nearby-picks-heading" className="ns-animate-up">
      {/* Header Row */}
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[#8F3A00]/10 text-[#8F3A00]">
            <MapPin className="size-4 fill-[#8F3A00]/20" />
          </span>
          <div className="min-w-0">
            <h2
              id="nearby-picks-heading"
              className="truncate text-[17px] font-extrabold leading-tight tracking-tight text-[#0F172A]"
            >
              {activeCategoryLabel ? `${t.nearbyPicks} · ${activeCategoryLabel}` : t.nearbyPicks}
            </h2>
            <p className="truncate text-[12px] font-medium text-slate-500">{t.nearbySubtitle}</p>
          </div>
        </div>

        {items.length > 0 && !forceGrid ? (
          <button
            type="button"
            onClick={onToggleSeeAll}
            className="inline-flex shrink-0 items-center gap-1 text-[13px] font-bold text-[#8F3A00] transition hover:opacity-80"
          >
            <span>{seeAllExpanded ? t.showLess : t.seeAll}</span>
            <ArrowRight className="size-3.5" />
          </button>
        ) : null}
      </div>

      {/* Loading Skeletons */}
      {loading ? (
        <div>
          <p className="mb-2.5 text-xs font-medium text-slate-500">{t.loadingNearby}</p>
          <div
            className={
              isGrid
                ? "grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-2"
                : "ns-no-scrollbar -mx-1 flex gap-3 overflow-x-auto px-1 pb-2"
            }
          >
            {[0, 1, 2].map((n) => (
              <SkeletonPickCard key={n} gridMode={isGrid} />
            ))}
          </div>
        </div>
      ) : items.length === 0 ? (
        /* Empty State with Explicit User-Triggered Geolocation CTA */
        <div className="rounded-2xl border border-dashed border-[#8F3A00]/25 bg-gradient-to-br from-[#FFF9F3] to-white p-4 text-center sm:p-5">
          <div className="mx-auto flex size-11 items-center justify-center rounded-2xl bg-[#8F3A00]/10 text-[#8F3A00]">
            <Compass className="size-5" />
          </div>
          <h3 className="mt-2.5 text-sm font-bold text-[#0F172A]">{t.emptyNearbyTitle}</h3>
          <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-slate-500">
            {t.emptyNearbyDesc}
          </p>
          <button
            type="button"
            onClick={onDiscoverNearMe}
            className="mt-3.5 inline-flex items-center gap-1.5 rounded-full bg-[#8F3A00] px-4 py-2 text-xs font-bold text-white shadow-[0_6px_16px_-4px_rgba(143,58,0,0.45)] transition-all duration-200 hover:brightness-110 active:scale-95"
          >
            <LocateFixed className="size-3.5" />
            <span>
              {t.findNearbyCta} ({rangeKm} km)
            </span>
          </button>
        </div>
      ) : (
        /* Destination Cards */
        <div
          className={
            isGrid
              ? "grid grid-cols-2 gap-3 pb-1 sm:grid-cols-3 lg:grid-cols-2"
              : "ns-no-scrollbar -mx-1 flex snap-x snap-mandatory gap-3 overflow-x-auto px-1 pb-2"
          }
        >
          {visibleItems.map((item) => (
            <PlacePickCard
              key={`${item.id}-${item.kind ?? ""}`}
              item={item}
              isFav={favoriteIds.has(item.id)}
              onToggleFav={onToggleFavorite}
              onViewDetails={onViewDetails}
              viewDetailsLabel={t.viewDetails}
              gridMode={isGrid}
            />
          ))}
        </div>
      )}
    </section>
  );
}
