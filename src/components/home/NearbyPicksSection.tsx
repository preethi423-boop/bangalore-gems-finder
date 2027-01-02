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
import { activeUserKey, isZeroGoogleApiMode } from "@/lib/user-key";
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

export function PlacePickCard({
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

  const isDirectUrl = Boolean(item.photoName?.startsWith("https://"));
  const zeroGoogle = isZeroGoogleApiMode();
  const photoQuery = useQuery({
    queryKey: ["place-thumb", item.id, item.photoName, key ? "personal" : "managed"],
    enabled: Boolean(item.photoName && !imgFailed && (isDirectUrl || (!zeroGoogle && (session || key)))),
    queryFn: async () => {
      explorationSignal();
      if (!item.photoName) return "";
      if (item.photoName.startsWith("https://")) return item.photoName;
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
      className={`group flex flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_6px_18px_-10px_rgba(15,23,42,0.18)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_12px_26px_-10px_rgba(15,23,42,0.22)] ${
        gridMode ? "w-full" : "w-[152px] shrink-0 snap-start sm:w-[190px]"
      }`}
    >
      {/* Photo container */}
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-100 sm:aspect-[4/3]">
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
            <FallbackIcon className="size-7 text-[#8F3A00]/45" />
          </div>
        )}

        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-black/55 to-transparent" />

        {/* Favourite Heart Toggle */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleFav(item);
          }}
          aria-label={isFav ? `Remove ${item.name} from favourites` : `Save ${item.name} to favourites`}
          aria-pressed={isFav}
          className="absolute right-1.5 top-1.5 flex size-7 items-center justify-center rounded-full bg-black/25 text-white backdrop-blur-sm transition-all duration-200 hover:bg-black/40 active:scale-90 sm:right-2 sm:top-2 sm:size-8"
        >
          <Heart
            className={`size-3.5 transition-transform sm:size-4 ${
              isFav ? "scale-110 fill-[#FF4D4F] text-[#FF4D4F]" : "text-white"
            }`}
          />
        </button>

        {/* Rating Badge */}
        {typeof item.rating === "number" && item.rating > 0 ? (
          <div className="absolute bottom-1.5 left-1.5 inline-flex items-center gap-0.5 rounded-full bg-black/60 px-1.5 py-0.5 text-[10px] font-bold text-white backdrop-blur-xs sm:bottom-2 sm:left-2 sm:gap-1 sm:px-2 sm:text-[11px]">
            <Star className="size-2.5 fill-amber-400 text-amber-400 sm:size-3" />
            <span>{item.rating.toFixed(1)}</span>
          </div>
        ) : null}
      </div>

      {/* Card Body */}
      <div className="flex flex-1 flex-col p-2 sm:p-2.5">
        <h3 className="truncate text-[12.5px] font-bold leading-snug text-[#0F172A] sm:text-[14px]">
          {item.name}
        </h3>
        <p className="mt-0.5 flex items-center gap-1 truncate text-[10.5px] font-medium text-slate-500 sm:mt-1 sm:text-[11.5px]">
          <MapPin className="size-2.5 shrink-0 text-[#C25416] sm:size-3" />
          <span className="truncate">
            {item.distanceKm != null ? `${item.distanceKm.toFixed(1)} km • ` : ""}
            {categoryText}
          </span>
        </p>

        <button
          type="button"
          onClick={() => onViewDetails(item)}
          className="mt-2 inline-flex w-full items-center justify-center gap-1 rounded-xl bg-[#FDF0E3] px-2.5 py-1.5 text-[11px] font-bold text-[#8F3A00] transition-all duration-200 hover:bg-[#FADEC4] active:scale-[0.98] sm:mt-2.5 sm:px-3 sm:py-2 sm:text-[12px]"
        >
          <span>{viewDetailsLabel}</span>
          <ArrowRight className="size-3 sm:size-3.5" />
        </button>
      </div>
    </article>
  );
}

function SkeletonPickCard({ gridMode }: { gridMode: boolean }) {
  return (
    <div
      className={`overflow-hidden rounded-2xl border border-slate-200/70 bg-white ${
        gridMode ? "w-full" : "w-[152px] shrink-0 sm:w-[190px]"
      }`}
    >
      <div className="ns-skeleton aspect-[16/10] w-full sm:aspect-[4/3]" />
      <div className="space-y-1.5 p-2 sm:space-y-2 sm:p-2.5">
        <div className="ns-skeleton h-3.5 w-4/5 rounded-md" />
        <div className="ns-skeleton h-2.5 w-3/5 rounded-md" />
        <div className="ns-skeleton mt-1.5 h-7 w-full rounded-xl" />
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
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-[#8F3A00]/10 text-[#8F3A00] sm:size-8">
            <MapPin className="size-3.5 fill-[#8F3A00]/20 sm:size-4" />
          </span>
          <div className="min-w-0">
            <h2
              id="nearby-picks-heading"
              className="truncate text-[15px] font-extrabold leading-tight tracking-tight text-[#0F172A] sm:text-[17px]"
            >
              {activeCategoryLabel ? `${t.nearbyPicks} · ${activeCategoryLabel}` : t.nearbyPicks}
            </h2>
            <p className="truncate text-[11px] font-medium text-slate-500 sm:text-[12px]">
              {t.nearbySubtitle}
            </p>
          </div>
        </div>

        {items.length > 0 && !forceGrid ? (
          <button
            type="button"
            onClick={onToggleSeeAll}
            className="inline-flex shrink-0 items-center gap-1 text-[12px] font-bold text-[#8F3A00] transition hover:opacity-80 sm:text-[13px]"
          >
            <span>{seeAllExpanded ? t.showLess : t.seeAll}</span>
            <ArrowRight className="size-3.5" />
          </button>
        ) : null}
      </div>

      {/* Loading Skeletons */}
      {loading ? (
        <div>
          <p className="mb-2 text-[11px] font-medium text-slate-500">{t.loadingNearby}</p>
          <div
            className={
              isGrid
                ? "grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-2"
                : "ns-no-scrollbar -mx-1 flex gap-2.5 overflow-x-auto px-1 pb-1.5"
            }
          >
            {[0, 1, 2].map((n) => (
              <SkeletonPickCard key={n} gridMode={isGrid} />
            ))}
          </div>
        </div>
      ) : items.length === 0 ? (
        /* Empty State with Explicit User-Triggered Geolocation CTA */
        <div className="rounded-2xl border border-dashed border-[#8F3A00]/25 bg-gradient-to-br from-[#FFF9F3] to-white p-3.5 text-center sm:p-5">
          <div className="mx-auto flex size-9 items-center justify-center rounded-xl bg-[#8F3A00]/10 text-[#8F3A00] sm:size-11">
            <Compass className="size-4 sm:size-5" />
          </div>
          <h3 className="mt-2 text-[13px] font-bold text-[#0F172A] sm:text-sm">
            {t.emptyNearbyTitle}
          </h3>
          <p className="mx-auto mt-1 max-w-sm text-[11px] leading-relaxed text-slate-500 sm:text-xs">
            {t.emptyNearbyDesc}
          </p>
          <button
            type="button"
            onClick={onDiscoverNearMe}
            className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[#8F3A00] px-3.5 py-1.5 text-[11.5px] font-bold text-white shadow-[0_6px_16px_-4px_rgba(143,58,0,0.45)] transition-all duration-200 hover:brightness-110 active:scale-95 sm:px-4 sm:py-2 sm:text-xs"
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
              ? "grid grid-cols-2 gap-2.5 pb-1 sm:grid-cols-3 lg:grid-cols-2"
              : "ns-no-scrollbar -mx-1 flex snap-x snap-mandatory gap-2.5 overflow-x-auto px-1 pb-1.5"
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
