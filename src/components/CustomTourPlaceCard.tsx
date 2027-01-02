import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  BedDouble,
  Check,
  Compass,
  MapPin,
  Mountain,
  Plus,
  Sparkles,
  Star,
  Waves,
  Zap,
} from "lucide-react";
import { getPlacePhoto, type PlaceLite } from "@/lib/places.functions";
import { getPlacePhotoWithKey } from "@/lib/places-direct";
import { activeUserKey, effectiveMapsKey, isZeroGoogleApiMode } from "@/lib/user-key";
import { explorationSignal } from "@/lib/access-session";
import { useAuth } from "@/hooks/useAuth";
import {
  CUSTOM_TOUR_CATEGORIES,
  type CustomTourCandidate,
  type CustomTourCategory,
} from "@/lib/tour-route";

const TOUR_CATEGORY_VISUAL: Record<
  CustomTourCategory,
  { gradient: string; icon: typeof Compass; label: string }
> = {
  hill_stations: {
    gradient: "from-emerald-100 via-teal-50 to-sky-100",
    icon: Mountain,
    label: "Hill Station",
  },
  waterfalls: {
    gradient: "from-sky-100 via-cyan-50 to-blue-100",
    icon: Waves,
    label: "Waterfall",
  },
  temples: {
    gradient: "from-amber-100 via-orange-50 to-yellow-100",
    icon: Compass,
    label: "Temple",
  },
  meditation: {
    gradient: "from-violet-100 via-purple-50 to-indigo-100",
    icon: Sparkles,
    label: "Meditation",
  },
  famous: {
    gradient: "from-amber-100 via-orange-100 to-sky-100",
    icon: Star,
    label: "Famous",
  },
};

export type TourStopVisualVariant = "spot" | "ev" | "hotel" | "destination";

const STOP_VARIANT_VISUAL: Record<
  TourStopVisualVariant,
  { gradient: string; icon: typeof Compass }
> = {
  spot: {
    gradient: "from-amber-100 via-orange-100 to-sky-100",
    icon: Compass,
  },
  ev: {
    gradient: "from-emerald-100 via-green-50 to-teal-100",
    icon: Zap,
  },
  hotel: {
    gradient: "from-indigo-100 via-sky-50 to-rose-100",
    icon: BedDouble,
  },
  destination: {
    gradient: "from-orange-100 via-amber-100 to-rose-100",
    icon: MapPin,
  },
};

function categoryShortLabel(key: CustomTourCategory): string {
  return CUSTOM_TOUR_CATEGORIES.find((c) => c.key === key)?.shortLabel ?? key;
}

function usePlacePhotoUrl(
  placeId: string,
  photoName?: string,
  mapsApiKey?: string,
) {
  const { session } = useAuth();
  const resolvedKey = activeUserKey() || effectiveMapsKey() || mapsApiKey || "";
  const loadPhoto = useServerFn(getPlacePhoto);
  const [imgFailed, setImgFailed] = useState(false);

  const isDirectUrl = Boolean(photoName?.startsWith("https://"));
  const zeroGoogle = isZeroGoogleApiMode();
  const query = useQuery({
    queryKey: ["place-thumb", placeId, photoName, resolvedKey ? "personal" : "managed"],
    enabled: Boolean(photoName && !imgFailed && (isDirectUrl || (!zeroGoogle && (session || resolvedKey)))),
    queryFn: async () => {
      explorationSignal();
      if (!photoName) return "";
      if (photoName.startsWith("https://")) return photoName;
      return resolvedKey
        ? getPlacePhotoWithKey(resolvedKey, photoName)
        : loadPhoto({ data: { name: photoName } });
    },
    staleTime: 10 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    retry: false,
    refetchOnWindowFocus: false,
  });

  return {
    photoUrl: !imgFailed ? query.data : undefined,
    onError: () => setImgFailed(true),
  };
}

export function CustomTourPlaceThumb({
  place,
  mapsApiKey,
  category,
  variant,
  size = "md",
}: {
  place: Pick<PlaceLite, "id" | "name" | "photoName">;
  mapsApiKey?: string;
  category?: CustomTourCategory;
  variant?: TourStopVisualVariant;
  size?: "sm" | "md";
}) {
  const { photoUrl, onError } = usePlacePhotoUrl(place.id, place.photoName, mapsApiKey);
  const visual = variant
    ? STOP_VARIANT_VISUAL[variant]
    : (category && TOUR_CATEGORY_VISUAL[category]) || TOUR_CATEGORY_VISUAL.famous;
  const FallbackIcon = visual.icon;
  const dimClass = size === "sm" ? "size-9 rounded-lg" : "size-12 rounded-xl";

  return (
    <div
      className={`relative shrink-0 overflow-hidden border border-slate-200/80 bg-slate-100 ${dimClass}`}
    >
      {photoUrl ? (
        <img
          src={photoUrl}
          alt={place.name}
          loading="lazy"
          onError={onError}
          className="h-full w-full object-cover"
        />
      ) : (
        <div
          className={`flex h-full w-full items-center justify-center bg-gradient-to-br ${visual.gradient}`}
        >
          <FallbackIcon
            className={size === "sm" ? "size-4 text-[#8F3A00]/50" : "size-5 text-[#8F3A00]/50"}
          />
        </div>
      )}
    </div>
  );
}

export function CustomTourPlaceCard({
  candidate,
  destinationName,
  added,
  onToggle,
  mapsApiKey,
}: {
  candidate: CustomTourCandidate;
  destinationName: string;
  added: boolean;
  onToggle: (place: PlaceLite) => void;
  mapsApiKey?: string;
}) {
  const { place } = candidate;
  const primaryCat = candidate.categories[0] ?? "famous";
  const visual = TOUR_CATEGORY_VISUAL[primaryCat] ?? TOUR_CATEGORY_VISUAL.famous;
  const FallbackIcon = visual.icon;

  const { photoUrl, onError } = usePlacePhotoUrl(place.id, place.photoName, mapsApiKey);

  const distanceText =
    candidate.placement === "at_destination"
      ? `${candidate.distanceFromDestKm} km from ${destinationName}`
      : candidate.distanceAlongKm !== undefined
        ? `~${candidate.distanceAlongKm} km along route`
        : "Along route";

  const categoryText =
    candidate.categories.map(categoryShortLabel).slice(0, 2).join(" • ") ||
    place.primaryType ||
    visual.label;

  return (
    <article
      className={`group flex w-full min-w-0 flex-col overflow-hidden rounded-2xl border bg-white shadow-[0_6px_18px_-10px_rgba(15,23,42,0.18)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_12px_26px_-10px_rgba(15,23,42,0.22)] dark:bg-card ${
        added
          ? "border-primary ring-2 ring-primary/25"
          : "border-slate-200/80 dark:border-border"
      }`}
    >
      {/* Photo container — matches PlacePickCard in search place details */}
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-100 sm:aspect-[4/3]">
        {photoUrl ? (
          <img
            src={photoUrl}
            alt={place.name}
            loading="lazy"
            onError={onError}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div
            className={`flex h-full w-full items-center justify-center bg-gradient-to-br ${visual.gradient}`}
          >
            <FallbackIcon className="size-7 text-[#8F3A00]/45" />
          </div>
        )}

        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-11 bg-gradient-to-t from-black/60 to-transparent" />

        {/* Category pill */}
        <span className="absolute left-1.5 top-1.5 inline-flex max-w-[70%] items-center gap-1 truncate rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-xs sm:left-2 sm:top-2">
          <FallbackIcon className="size-2.5 shrink-0" />
          <span className="truncate">{categoryShortLabel(primaryCat)}</span>
        </span>

        {/* Selected badge */}
        {added ? (
          <span
            aria-label="Added to plan"
            className="absolute right-1.5 top-1.5 inline-flex size-6 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm sm:right-2 sm:top-2 sm:size-7"
          >
            <Check className="size-3.5" />
          </span>
        ) : null}

        {/* Rating Badge */}
        {typeof place.rating === "number" && place.rating > 0 ? (
          <div className="absolute bottom-1.5 left-1.5 inline-flex items-center gap-0.5 rounded-full bg-black/60 px-1.5 py-0.5 text-[10px] font-bold text-white backdrop-blur-xs sm:bottom-2 sm:left-2 sm:gap-1 sm:px-2 sm:text-[11px]">
            <Star className="size-2.5 fill-amber-400 text-amber-400 sm:size-3" />
            <span>{place.rating.toFixed(1)}</span>
            {place.ratingCount ? (
              <span className="font-normal text-white/80">
                ({place.ratingCount > 999 ? `${(place.ratingCount / 1000).toFixed(1)}k` : place.ratingCount})
              </span>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Card Body */}
      <div className="flex flex-1 flex-col p-2.5 sm:p-3">
        <h3
          title={place.name}
          className="line-clamp-1 text-[13px] font-bold leading-snug text-[#0F172A] dark:text-foreground sm:text-[14px]"
        >
          {place.name}
        </h3>

        <p className="mt-0.5 flex items-center gap-1 truncate text-[10.5px] font-medium text-slate-500 dark:text-muted-foreground sm:mt-1 sm:text-[11.5px]">
          <MapPin className="size-2.5 shrink-0 text-[#C25416] sm:size-3" />
          <span className="truncate">{distanceText}</span>
        </p>

        <p className="mt-0.5 truncate text-[10.5px] text-slate-500/90 dark:text-muted-foreground sm:text-[11px]">
          {place.primaryType || categoryText}
          {place.address ? ` · ${place.address}` : ""}
        </p>

        <button
          type="button"
          aria-pressed={added}
          onClick={() => onToggle(place)}
          className={`mt-auto inline-flex w-full items-center justify-center gap-1 rounded-xl px-2.5 py-1.5 text-[11.5px] font-bold transition-all duration-200 active:scale-[0.98] sm:px-3 sm:py-2 sm:text-[12px] ${
            added
              ? "mt-2.5 bg-primary text-primary-foreground shadow-xs hover:brightness-105"
              : "mt-2.5 bg-[#FDF0E3] text-[#8F3A00] hover:bg-[#FADEC4]"
          }`}
        >
          {added ? (
            <>
              <Check className="size-3.5" />
              <span>Added</span>
            </>
          ) : (
            <>
              <Plus className="size-3.5" />
              <span>Add to plan</span>
            </>
          )}
        </button>
      </div>
    </article>
  );
}

export function TourPlanStopPhotoCard({
  place,
  mapsApiKey,
  variant = "spot",
  rankBadge,
  distanceBadge,
  subtitle,
  highlighted = false,
  onSelect,
  actions,
}: {
  place: Pick<PlaceLite, "id" | "name" | "address" | "rating" | "ratingCount" | "primaryType" | "photoName">;
  mapsApiKey?: string;
  variant?: TourStopVisualVariant;
  rankBadge?: ReactNode;
  distanceBadge?: string;
  subtitle?: string;
  highlighted?: boolean;
  onSelect?: () => void;
  actions?: ReactNode;
}) {
  const { photoUrl, onError } = usePlacePhotoUrl(place.id, place.photoName, mapsApiKey);
  const visual = STOP_VARIANT_VISUAL[variant] ?? STOP_VARIANT_VISUAL.spot;
  const FallbackIcon = visual.icon;

  return (
    <article
      className={`group flex w-full min-w-0 flex-col overflow-hidden rounded-2xl border bg-white shadow-[0_6px_18px_-10px_rgba(15,23,42,0.18)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_12px_26px_-10px_rgba(15,23,42,0.22)] dark:bg-card ${
        highlighted
          ? "border-primary ring-2 ring-primary/25"
          : "border-slate-200/80 dark:border-border"
      }`}
    >
      {/* Photo header */}
      <div
        onClick={onSelect}
        role={onSelect ? "button" : undefined}
        tabIndex={onSelect ? 0 : undefined}
        onKeyDown={
          onSelect
            ? (e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelect();
                }
              }
            : undefined
        }
        className={`relative aspect-[16/10] w-full overflow-hidden bg-slate-100 sm:aspect-[4/3] ${
          onSelect ? "cursor-pointer" : ""
        }`}
      >
        {photoUrl ? (
          <img
            src={photoUrl}
            alt={place.name}
            loading="lazy"
            onError={onError}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div
            className={`flex h-full w-full items-center justify-center bg-gradient-to-br ${visual.gradient}`}
          >
            <FallbackIcon className="size-7 text-[#8F3A00]/45" />
          </div>
        )}

        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-11 bg-gradient-to-t from-black/60 to-transparent" />

        {/* Top-left rank / type badge */}
        {rankBadge ? <div className="absolute left-2 top-2">{rankBadge}</div> : null}

        {/* Bottom-left rating badge */}
        {typeof place.rating === "number" && place.rating > 0 ? (
          <div className="absolute bottom-1.5 left-1.5 inline-flex items-center gap-0.5 rounded-full bg-black/60 px-1.5 py-0.5 text-[10px] font-bold text-white backdrop-blur-xs sm:bottom-2 sm:left-2 sm:gap-1 sm:px-2 sm:text-[11px]">
            <Star className="size-2.5 fill-amber-400 text-amber-400 sm:size-3" />
            <span>{place.rating.toFixed(1)}</span>
            {place.ratingCount ? (
              <span className="font-normal text-white/80">
                ({place.ratingCount > 999 ? `${(place.ratingCount / 1000).toFixed(1)}k` : place.ratingCount})
              </span>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Card Body */}
      <div className="flex flex-1 flex-col p-2.5 sm:p-3">
        {onSelect ? (
          <button
            type="button"
            onClick={onSelect}
            title={place.name}
            className="line-clamp-1 text-left text-[13px] font-bold leading-snug text-[#0F172A] hover:text-primary hover:underline dark:text-foreground sm:text-[14px]"
          >
            {place.name}
          </button>
        ) : (
          <h3
            title={place.name}
            className="line-clamp-1 text-[13px] font-bold leading-snug text-[#0F172A] dark:text-foreground sm:text-[14px]"
          >
            {place.name}
          </h3>
        )}

        {distanceBadge ? (
          <p className="mt-0.5 flex items-center gap-1 truncate text-[10.5px] font-medium text-slate-500 dark:text-muted-foreground sm:mt-1 sm:text-[11.5px]">
            <MapPin className="size-2.5 shrink-0 text-[#C25416] sm:size-3" />
            <span className="truncate">{distanceBadge}</span>
          </p>
        ) : null}

        {subtitle || place.primaryType || place.address ? (
          <p className="mt-0.5 line-clamp-2 text-[10.5px] text-slate-500/90 dark:text-muted-foreground sm:text-[11px]">
            {subtitle ||
              [place.primaryType, place.address].filter(Boolean).join(" · ")}
          </p>
        ) : null}

        {actions ? <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-2.5">{actions}</div> : null}
      </div>
    </article>
  );
}
