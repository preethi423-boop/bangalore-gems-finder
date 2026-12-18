import { NAMMA_SPOT_ORIGIN } from "./seasonal-tours";

export type RoadTripCategory =
  | "today_special"
  | "near_me"
  | "weekend"
  | "one_day"
  | "family"
  | "nature_adventure"
  | "scenic"
  | "ev_friendly";

export type RoadTripCategoryMeta = {
  id: RoadTripCategory;
  label: string;
  shortLabel: string;
  description: string;
};

export const ROAD_TRIP_CATEGORIES: RoadTripCategoryMeta[] = [
  {
    id: "today_special",
    label: "Today's Special",
    shortLabel: "Special",
    description: "Featured drives curated for today",
  },
  {
    id: "near_me",
    label: "Road Trips Near Me",
    shortLabel: "Near Me",
    description: "Drives starting close to your location",
  },
  {
    id: "weekend",
    label: "Weekend Road Trips",
    shortLabel: "Weekend",
    description: "Ideal 2–3 day highway getaways",
  },
  {
    id: "one_day",
    label: "One-Day Road Trips",
    shortLabel: "1-Day",
    description: "Start morning, return by night",
  },
  {
    id: "family",
    label: "Family Road Trips",
    shortLabel: "Family",
    description: "Relaxed drives with parking & rest stops",
  },
  {
    id: "nature_adventure",
    label: "Nature & Adventure",
    shortLabel: "Nature",
    description: "Forests, waterfalls, and mountain passes",
  },
  {
    id: "scenic",
    label: "Scenic Road Trips",
    shortLabel: "Scenic",
    description: "Viewpoints, lakes, and winding highways",
  },
  {
    id: "ev_friendly",
    label: "EV-Friendly Drives",
    shortLabel: "EV",
    description: "Corridors with mapped charging hubs",
  },
];

export type RoadTripStop = {
  id: string;
  roadTripId: string;
  placeId?: string | null;
  stopName: string;
  stopType: string;
  address: string;
  latitude: number;
  longitude: number;
  sequenceNumber: number;
  distanceFromPreviousKm: number;
};

export type RoadTripOffer = {
  id: string;
  roadTripId: string;
  offerTitle: string;
  offerDescription: string;
  discountPercentage: number | null;
  validFrom: string | null;
  validUntil: string | null;
  isActive: boolean;
};

export type RoadTrip = {
  id: string;
  title: string;
  description: string;
  startingLocation: string;
  startingLat: number;
  startingLng: number;
  destination: string;
  latitude: number;
  longitude: number;
  totalDistanceKm: number;
  estimatedDurationMinutes: number;
  coverImage: string;
  category: RoadTripCategory;
  isSpecialTrip: boolean;
  isActive: boolean;
  evFriendly: boolean;
  seatAvailability: number | null;
  validFrom: string | null;
  validUntil: string | null;
  sortOrder: number;
  stops: RoadTripStop[];
  offers: RoadTripOffer[];
  createdAt: string;
  updatedAt: string;
};

export type RoadTripAnalyticsEvent =
  | "view"
  | "popup_open"
  | "cta_click"
  | "save"
  | "share"
  | "route_plan";

export type RoadTripAnalyticsSummary = {
  totalViews: number;
  totalPopupOpens: number;
  totalCtaClicks: number;
  totalSaves: number;
  totalShares: number;
  totalRoutePlans: number;
};

export type RoadTripPreferences = {
  disablePopup: boolean;
  preferredCategories: RoadTripCategory[];
  preferredEv: boolean;
};

const POPUP_SESSION_KEY = "namma_spot_rtt_popup_seen_v1";
const POPUP_DISABLE_KEY = "namma_spot_rtt_popup_disabled_v1";

export function formatDistanceKm(km: number): string {
  if (!Number.isFinite(km) || km <= 0) return "—";
  return km >= 100 ? `${Math.round(km)} km` : `${km.toFixed(1)} km`;
}

export function formatDurationMinutes(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return "—";
  const hrs = Math.floor(minutes / 60);
  const mins = Math.round(minutes % 60);
  if (hrs === 0) return `${mins} min`;
  if (mins === 0) return `${hrs} hr`;
  return `${hrs} hr ${mins} min`;
}

export function getCategoryLabel(id: RoadTripCategory): string {
  return ROAD_TRIP_CATEGORIES.find((c) => c.id === id)?.label ?? id;
}

export function getRoadTripShareUrl(tripId: string): string {
  return `${NAMMA_SPOT_ORIGIN}/road-trips/${encodeURIComponent(tripId)}?source=share&app=godinexus`;
}

export function getRoadTripAppDeepLink(tripId: string): string {
  return `nammaspot://road-trips/${encodeURIComponent(tripId)}`;
}

export function getRoadTripShareText(trip: RoadTrip): string {
  const dist = trip.totalDistanceKm > 0 ? ` · ${formatDistanceKm(trip.totalDistanceKm)}` : "";
  return `Road Trips Today on Namma Spot: ${trip.title} (${trip.startingLocation} → ${trip.destination}${dist}). Explore. Drive. Discover!`;
}

export async function shareRoadTrip(trip: RoadTrip): Promise<"shared" | "copied" | "failed"> {
  const url = getRoadTripShareUrl(trip.id);
  const text = getRoadTripShareText(trip);
  try {
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      await navigator.share({
        title: `${trip.title} — Road Trips Today · Namma Spot`,
        text,
        url,
      });
      return "shared";
    }
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") return "failed";
  }
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(`${text} ${url}`);
      return "copied";
    }
  } catch {
    // ignore clipboard fallback failure
  }
  return "failed";
}

export function hasSeenRoadTripPopupThisSession(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.sessionStorage.getItem(POPUP_SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

export function markRoadTripPopupSeenThisSession(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(POPUP_SESSION_KEY, "1");
  } catch {
    // ignore
  }
}

export function isRoadTripPopupDisabledLocal(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(POPUP_DISABLE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setRoadTripPopupDisabledLocal(disabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    if (disabled) window.localStorage.setItem(POPUP_DISABLE_KEY, "1");
    else window.localStorage.removeItem(POPUP_DISABLE_KEY);
  } catch {
    // ignore
  }
}
