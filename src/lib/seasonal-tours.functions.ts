import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import type { PlaceLite } from "./places.functions";
import type {
  SeasonalTourPlan,
  TourGroupType,
  TourItineraryDay,
  TravelSeason,
} from "./seasonal-tours";
import type { TourCategory } from "./tour-route";

export interface SeasonalTourRow {
  id: string;
  title: string;
  season: TravelSeason;
  category: TourGroupType;
  region: string;
  destination_query: string;
  days: number;
  nights: number;
  price_inr: number;
  price_unit: string;
  unit_noun: string;
  default_qty: number;
  window_label: string;
  group_fit: string;
  ev_ready: boolean;
  parking_verified: boolean;
  hotel_included: boolean;
  recommended_tour_categories: TourCategory[];
  stops: PlaceLite[];
  highlights: string[];
  itinerary: TourItineraryDay[];
  is_active: boolean;
  sort_order: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

const stopSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(1, "Stop name is required."),
  address: z.string().trim().optional().default(""),
  lat: z.coerce.number().finite().min(-90).max(90),
  lng: z.coerce.number().finite().min(-180).max(180),
  primaryType: z.string().trim().optional().default("Tourist Attraction"),
  rating: z.coerce.number().finite().min(0).max(5).optional().default(4.5),
});

const itineraryDaySchema = z.object({
  day: z.string().trim().min(1, "Day label is required."),
  title: z.string().trim().min(1, "Day title is required."),
  desc: z.string().trim().optional().default(""),
});

const tourPayloadSchema = z.object({
  title: z.string().trim().min(2, "Tour title is required.").max(140),
  season: z.enum(["winter", "summer", "monsoon", "festive"]),
  category: z.enum(["couples", "family", "bachelor", "school"]),
  region: z.string().trim().min(1, "Region is required.").max(80),
  destination_query: z.string().trim().min(2, "Destination query is required.").max(140),
  days: z.coerce.number().int().min(1).max(30),
  nights: z.coerce.number().int().min(0).max(30),
  price_inr: z.coerce.number().int().min(0).max(10000000),
  price_unit: z.string().trim().min(1).max(40).default("per person"),
  unit_noun: z.string().trim().min(1).max(24).default("person"),
  default_qty: z.coerce.number().int().min(1).max(120).default(1),
  window_label: z.string().trim().min(1).max(60).default("All season"),
  group_fit: z.string().trim().min(1).max(80).default("2–6 Travelers"),
  ev_ready: z.boolean().default(true),
  parking_verified: z.boolean().default(true),
  hotel_included: z.boolean().default(true),
  recommended_tour_categories: z
    .array(
      z.enum([
        "all",
        "hill_stations",
        "famous",
        "waterfalls",
        "temples",
        "meditation",
      ]),
    )
    .optional()
    .default(["hill_stations", "famous"]),
  stops: z.array(stopSchema).min(1, "Add at least one stop with coordinates."),
  highlights: z.array(z.string().trim().min(1)).optional().default([]),
  itinerary: z.array(itineraryDaySchema).optional().default([]),
  is_active: z.boolean().default(true),
  sort_order: z.coerce.number().int().min(-9999).max(9999).default(0),
});

function toErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message;
  if (err && typeof err === "object" && "message" in err && typeof (err as any).message === "string") {
    return (err as any).message;
  }
  return fallback;
}

function normalizeStops(stops: z.infer<typeof stopSchema>[]): PlaceLite[] {
  return stops.map((s, idx) => ({
    id: s.id?.trim() || `admin-stop-${idx + 1}-${Date.now()}`,
    name: s.name.trim(),
    address: s.address?.trim() || "",
    lat: Number(s.lat),
    lng: Number(s.lng),
    rating: typeof s.rating === "number" ? s.rating : 4.5,
    primaryType: s.primaryType?.trim() || "Tourist Attraction",
  }));
}

export function rowToSeasonalTourPlan(row: SeasonalTourRow): SeasonalTourPlan {
  const stops = Array.isArray(row.stops) ? row.stops : [];
  const highlights = Array.isArray(row.highlights) ? row.highlights : [];
  const itinerary = Array.isArray(row.itinerary) ? row.itinerary : [];
  const recommended =
    Array.isArray(row.recommended_tour_categories) &&
    row.recommended_tour_categories.length > 0
      ? row.recommended_tour_categories
      : (["hill_stations", "famous"] as TourCategory[]);

  return {
    id: row.id,
    season: row.season,
    category: row.category,
    title: row.title,
    region: row.region,
    destinationQuery: row.destination_query,
    days: row.days,
    nights: row.nights,
    priceInr: row.price_inr,
    priceUnit: row.price_unit,
    unitNoun: row.unit_noun,
    defaultQty: row.default_qty,
    windowLabel: row.window_label,
    groupFit: row.group_fit,
    evReady: Boolean(row.ev_ready),
    parkingVerified: Boolean(row.parking_verified),
    hotelIncluded: Boolean(row.hotel_included),
    recommendedTourCategories: recommended,
    stops,
    highlights,
    itinerary,
    isAdminCustom: true,
  };
}

async function resolveSessionUser(accessToken?: string | null) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as any;

  let token = accessToken?.trim() || "";
  if (!token) {
    try {
      const authHeader = getRequest()?.headers?.get("authorization") ?? "";
      if (authHeader.startsWith("Bearer ")) {
        token = authHeader.slice(7).trim();
      }
    } catch {
      // Ignore missing request context
    }
  }

  if (!token) {
    throw new Error("Unauthorized: please sign in again.");
  }

  const { data: userData, error: userErr } = await supabaseAdmin.auth.getUser(token);
  if (userErr || !userData?.user) {
    throw new Error(userErr?.message || "Unauthorized: invalid session.");
  }

  return { supabaseAdmin, db, userId: userData.user.id };
}

async function resolveAdminSession(accessToken?: string | null) {
  const ctx = await resolveSessionUser(accessToken);
  const { data: isAdmin, error: roleErr } = await ctx.db.rpc("has_role", {
    _user_id: ctx.userId,
    _role: "admin",
  });
  if (roleErr || !isAdmin) {
    throw new Error("Forbidden: admin access required.");
  }
  return ctx;
}

/** Public list of active admin-created seasonal tours. */
export const listPublicSeasonalTours = createServerFn({ method: "GET" }).handler(
  async (): Promise<SeasonalTourPlan[]> => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const db = supabaseAdmin as any;
      const { data, error } = await db
        .from("seasonal_tours")
        .select("*")
        .eq("is_active", true)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: false });
      if (error) {
        console.warn("listPublicSeasonalTours skipped:", error.message);
        return [];
      }
      return ((data ?? []) as SeasonalTourRow[]).map(rowToSeasonalTourPlan);
    } catch {
      return [];
    }
  },
);

/** Fetch a single active admin-created seasonal tour by ID. */
export const getPublicSeasonalTourById = createServerFn({ method: "GET" })
  .inputValidator(z.object({ id: z.string().trim().min(1) }))
  .handler(async ({ data }): Promise<SeasonalTourPlan | null> => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const db = supabaseAdmin as any;
      const { data: row, error } = await db
        .from("seasonal_tours")
        .select("*")
        .eq("id", data.id)
        .eq("is_active", true)
        .maybeSingle();
      if (error || !row) return null;
      return rowToSeasonalTourPlan(row as SeasonalTourRow);
    } catch {
      return null;
    }
  });

export const adminListSeasonalTours = createServerFn({ method: "POST" })
  .inputValidator(z.object({ accessToken: z.string().optional() }))
  .handler(async ({ data }): Promise<SeasonalTourRow[]> => {
    const { db } = await resolveAdminSession(data.accessToken);
    const { data: rows, error } = await db
      .from("seasonal_tours")
      .select("*")
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: false });
    if (error) {
      throw new Error(
        toErrorMessage(
          error,
          "Could not load seasonal tours. Make sure migration 0014_seasonal_tours.sql is applied.",
        ),
      );
    }
    return (rows ?? []) as SeasonalTourRow[];
  });

export const adminCreateSeasonalTour = createServerFn({ method: "POST" })
  .inputValidator(
    tourPayloadSchema.extend({
      accessToken: z.string().optional(),
    }),
  )
  .handler(async ({ data }): Promise<SeasonalTourRow> => {
    const { db, userId } = await resolveAdminSession(data.accessToken);
    const { data: created, error } = await db
      .from("seasonal_tours")
      .insert({
        title: data.title,
        season: data.season,
        category: data.category,
        region: data.region,
        destination_query: data.destination_query,
        days: data.days,
        nights: data.nights,
        price_inr: data.price_inr,
        price_unit: data.price_unit,
        unit_noun: data.unit_noun,
        default_qty: data.default_qty,
        window_label: data.window_label,
        group_fit: data.group_fit,
        ev_ready: data.ev_ready,
        parking_verified: data.parking_verified,
        hotel_included: data.hotel_included,
        recommended_tour_categories: data.recommended_tour_categories,
        stops: normalizeStops(data.stops),
        highlights: data.highlights,
        itinerary: data.itinerary,
        is_active: data.is_active,
        sort_order: data.sort_order,
        created_by: userId,
      })
      .select("*")
      .single();
    if (error) {
      throw new Error(toErrorMessage(error, "Could not create seasonal tour."));
    }
    return created as SeasonalTourRow;
  });

export const adminUpdateSeasonalTour = createServerFn({ method: "POST" })
  .inputValidator(
    tourPayloadSchema.extend({
      accessToken: z.string().optional(),
      id: z.string().uuid("Invalid tour ID."),
    }),
  )
  .handler(async ({ data }): Promise<SeasonalTourRow> => {
    const { db } = await resolveAdminSession(data.accessToken);
    const { data: updated, error } = await db
      .from("seasonal_tours")
      .update({
        title: data.title,
        season: data.season,
        category: data.category,
        region: data.region,
        destination_query: data.destination_query,
        days: data.days,
        nights: data.nights,
        price_inr: data.price_inr,
        price_unit: data.price_unit,
        unit_noun: data.unit_noun,
        default_qty: data.default_qty,
        window_label: data.window_label,
        group_fit: data.group_fit,
        ev_ready: data.ev_ready,
        parking_verified: data.parking_verified,
        hotel_included: data.hotel_included,
        recommended_tour_categories: data.recommended_tour_categories,
        stops: normalizeStops(data.stops),
        highlights: data.highlights,
        itinerary: data.itinerary,
        is_active: data.is_active,
        sort_order: data.sort_order,
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.id)
      .select("*")
      .single();
    if (error) {
      throw new Error(toErrorMessage(error, "Could not update seasonal tour."));
    }
    return updated as SeasonalTourRow;
  });

export const adminToggleSeasonalTour = createServerFn({ method: "POST" })
  .inputValidator(
    z.object({
      accessToken: z.string().optional(),
      id: z.string().uuid(),
      is_active: z.boolean(),
    }),
  )
  .handler(async ({ data }): Promise<SeasonalTourRow> => {
    const { db } = await resolveAdminSession(data.accessToken);
    const { data: updated, error } = await db
      .from("seasonal_tours")
      .update({
        is_active: data.is_active,
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.id)
      .select("*")
      .single();
    if (error) {
      throw new Error(toErrorMessage(error, "Could not update visibility."));
    }
    return updated as SeasonalTourRow;
  });

export const adminDeleteSeasonalTour = createServerFn({ method: "POST" })
  .inputValidator(
    z.object({
      accessToken: z.string().optional(),
      id: z.string().uuid(),
    }),
  )
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const { db } = await resolveAdminSession(data.accessToken);
    const { error } = await db.from("seasonal_tours").delete().eq("id", data.id);
    if (error) {
      throw new Error(toErrorMessage(error, "Could not delete seasonal tour."));
    }
    return { ok: true };
  });
