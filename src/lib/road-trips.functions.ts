import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import type {
  RoadTrip,
  RoadTripAnalyticsSummary,
  RoadTripCategory,
  RoadTripOffer,
  RoadTripPreferences,
  RoadTripStop,
} from "./road-trips";

const categoryEnum = z.enum([
  "today_special",
  "near_me",
  "weekend",
  "one_day",
  "family",
  "nature_adventure",
  "scenic",
  "ev_friendly",
]);

const stopInputSchema = z.object({
  placeId: z.string().optional().nullable(),
  stopName: z.string().trim().min(1),
  stopType: z.string().trim().optional().default("attraction"),
  address: z.string().trim().optional().default(""),
  latitude: z.coerce.number().finite().min(-90).max(90),
  longitude: z.coerce.number().finite().min(-180).max(180),
  sequenceNumber: z.coerce.number().int().min(1).optional(),
  distanceFromPreviousKm: z.coerce.number().finite().min(0).optional().default(0),
});

const offerInputSchema = z.object({
  offerTitle: z.string().trim().min(1),
  offerDescription: z.string().trim().optional().default(""),
  discountPercentage: z.coerce.number().min(0).max(100).optional().nullable(),
  validFrom: z.string().optional().nullable(),
  validUntil: z.string().optional().nullable(),
  isActive: z.boolean().optional().default(true),
});

const roadTripPayloadSchema = z.object({
  title: z.string().trim().min(2).max(140),
  description: z.string().trim().max(1200).default(""),
  startingLocation: z.string().trim().min(2).max(140),
  startingLat: z.coerce.number().finite().min(-90).max(90),
  startingLng: z.coerce.number().finite().min(-180).max(180),
  destination: z.string().trim().min(2).max(140),
  latitude: z.coerce.number().finite().min(-90).max(90),
  longitude: z.coerce.number().finite().min(-180).max(180),
  totalDistanceKm: z.coerce.number().finite().min(0).default(0),
  estimatedDurationMinutes: z.coerce.number().int().min(0).default(0),
  coverImage: z.string().trim().optional().default(""),
  category: categoryEnum.default("scenic"),
  isSpecialTrip: z.boolean().default(false),
  isActive: z.boolean().default(true),
  evFriendly: z.boolean().default(false),
  seatAvailability: z.coerce.number().int().min(0).nullable().optional(),
  validFrom: z.string().nullable().optional(),
  validUntil: z.string().nullable().optional(),
  sortOrder: z.coerce.number().int().min(-9999).max(9999).default(0),
  stops: z.array(stopInputSchema).optional().default([]),
  offer: offerInputSchema.nullable().optional(),
});

function toErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message;
  if (err && typeof err === "object" && "message" in err && typeof (err as any).message === "string") {
    return (err as any).message;
  }
  return fallback;
}

function mapStopRow(s: any): RoadTripStop {
  return {
    id: String(s.id),
    roadTripId: String(s.road_trip_id),
    placeId: s.place_id ?? null,
    stopName: String(s.stop_name),
    stopType: String(s.stop_type ?? "attraction"),
    address: String(s.address ?? ""),
    latitude: Number(s.latitude),
    longitude: Number(s.longitude),
    sequenceNumber: Number(s.sequence_number ?? 1),
    distanceFromPreviousKm: Number(s.distance_from_previous_km ?? 0),
  };
}

function mapOfferRow(o: any): RoadTripOffer {
  return {
    id: String(o.id),
    roadTripId: String(o.road_trip_id),
    offerTitle: String(o.offer_title),
    offerDescription: String(o.offer_description ?? ""),
    discountPercentage: o.discount_percentage != null ? Number(o.discount_percentage) : null,
    validFrom: o.valid_from ?? null,
    validUntil: o.valid_until ?? null,
    isActive: Boolean(o.is_active),
  };
}

function mapTripRow(row: any, stops: RoadTripStop[] = [], offers: RoadTripOffer[] = []): RoadTrip {
  return {
    id: String(row.id),
    title: String(row.title),
    description: String(row.description ?? ""),
    startingLocation: String(row.starting_location),
    startingLat: Number(row.starting_lat),
    startingLng: Number(row.starting_lng),
    destination: String(row.destination),
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    totalDistanceKm: Number(row.total_distance_km ?? 0),
    estimatedDurationMinutes: Number(row.estimated_duration_minutes ?? 0),
    coverImage: String(row.cover_image ?? ""),
    category: row.category as RoadTripCategory,
    isSpecialTrip: Boolean(row.is_special_trip),
    isActive: Boolean(row.is_active),
    evFriendly: Boolean(row.ev_friendly),
    seatAvailability: row.seat_availability != null ? Number(row.seat_availability) : null,
    validFrom: row.valid_from ?? null,
    validUntil: row.valid_until ?? null,
    sortOrder: Number(row.sort_order ?? 0),
    stops: stops.sort((a, b) => a.sequenceNumber - b.sequenceNumber),
    offers,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function isWithinValidityWindow(trip: RoadTrip, nowMs: number): boolean {
  if (trip.validFrom) {
    const fromMs = Date.parse(trip.validFrom);
    if (!Number.isNaN(fromMs) && nowMs < fromMs) return false;
  }
  if (trip.validUntil) {
    const untilMs = Date.parse(trip.validUntil);
    if (!Number.isNaN(untilMs) && nowMs > untilMs) return false;
  }
  return true;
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
      // ignore missing request context
    }
  }
  if (!token) throw new Error("Unauthorized: please sign in again.");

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
  if (roleErr || !isAdmin) throw new Error("Forbidden: admin access required.");
  return ctx;
}

async function hydrateTrips(db: any, tripRows: any[], onlyActiveOffers: boolean): Promise<RoadTrip[]> {
  if (!tripRows.length) return [];
  const ids = tripRows.map((r) => r.id);

  const [{ data: stopsRows }, { data: offersRows }] = await Promise.all([
    db
      .from("road_trip_stops")
      .select("*")
      .in("road_trip_id", ids)
      .order("sequence_number", { ascending: true }),
    onlyActiveOffers
      ? db.from("road_trip_offers").select("*").in("road_trip_id", ids).eq("is_active", true)
      : db.from("road_trip_offers").select("*").in("road_trip_id", ids),
  ]);

  const stopsByTrip = new Map<string, RoadTripStop[]>();
  for (const s of stopsRows ?? []) {
    const mapped = mapStopRow(s);
    const list = stopsByTrip.get(mapped.roadTripId) ?? [];
    list.push(mapped);
    stopsByTrip.set(mapped.roadTripId, list);
  }

  const offersByTrip = new Map<string, RoadTripOffer[]>();
  for (const o of offersRows ?? []) {
    const mapped = mapOfferRow(o);
    const list = offersByTrip.get(mapped.roadTripId) ?? [];
    list.push(mapped);
    offersByTrip.set(mapped.roadTripId, list);
  }

  return tripRows.map((r) =>
    mapTripRow(r, stopsByTrip.get(String(r.id)) ?? [], offersByTrip.get(String(r.id)) ?? []),
  );
}

async function isRoadTripsFeatureEnabled(db: any): Promise<boolean> {
  try {
    const { data, error } = await db
      .from("road_trips_feature_settings")
      .select("feature_enabled")
      .eq("id", true)
      .maybeSingle();
    if (error || !data) return true;
    return data.feature_enabled !== false;
  } catch {
    return true;
  }
}

/** Public check for whether the Road Trips Today feature is currently enabled by Admin. */
export const getRoadTripsFeatureStatus = createServerFn({ method: "GET" }).handler(
  async (): Promise<{ enabled: boolean }> => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const enabled = await isRoadTripsFeatureEnabled(supabaseAdmin as any);
      return { enabled };
    } catch {
      return { enabled: true };
    }
  },
);

/** Admin-only master switch to enable or disable the Road Trips Today feature for users. */
export const adminSetRoadTripsFeatureStatus = createServerFn({ method: "POST" })
  .inputValidator(
    z.object({
      accessToken: z.string().optional(),
      enabled: z.boolean(),
    }),
  )
  .handler(async ({ data }): Promise<{ enabled: boolean }> => {
    const { db, userId } = await resolveAdminSession(data.accessToken);
    const { error } = await db.from("road_trips_feature_settings").upsert(
      {
        id: true,
        feature_enabled: data.enabled,
        updated_by: userId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" },
    );
    if (error) {
      throw new Error(
        toErrorMessage(
          error,
          "Could not update Road Trips Today feature status. Run migration 0016_road_trips_feature_settings.sql in Supabase first.",
        ),
      );
    }
    return { enabled: data.enabled };
  });

/** Public list of active Road Trips Today (with stops & active offers). */
export const listRoadTripsToday = createServerFn({ method: "GET" })
  .inputValidator(
    z
      .object({
        category: categoryEnum.optional(),
        specialOnly: z.boolean().optional(),
      })
      .optional(),
  )
  .handler(async ({ data }): Promise<RoadTrip[]> => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const db = supabaseAdmin as any;
      if (!(await isRoadTripsFeatureEnabled(db))) {
        return [];
      }
      let query = db
        .from("road_trips")
        .select("*")
        .eq("is_active", true)
        .order("is_special_trip", { ascending: false })
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: false });

      if (data?.specialOnly) query = query.eq("is_special_trip", true);
      if (data?.category && data.category !== "today_special") {
        query = query.eq("category", data.category);
      }

      const { data: rows, error } = await query;
      if (error) {
        console.warn("listRoadTripsToday skipped:", error.message);
        return [];
      }
      const hydrated = await hydrateTrips(db, rows ?? [], true);
      const nowMs = Date.now();
      return hydrated.filter((t) => isWithinValidityWindow(t, nowMs));
    } catch {
      return [];
    }
  });

/** Public single road trip lookup with stops & active offers. */
export const getRoadTripById = createServerFn({ method: "GET" })
  .inputValidator(z.object({ id: z.string().trim().min(1) }))
  .handler(async ({ data }): Promise<RoadTrip | null> => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const db = supabaseAdmin as any;
      if (!(await isRoadTripsFeatureEnabled(db))) {
        return null;
      }
      const { data: row, error } = await db
        .from("road_trips")
        .select("*")
        .eq("id", data.id)
        .eq("is_active", true)
        .maybeSingle();
      if (error || !row) return null;
      const hydrated = await hydrateTrips(db, [row], true);
      return hydrated[0] ?? null;
    } catch {
      return null;
    }
  });

/** Track user engagement events (view, popup_open, cta_click, save, share, route_plan). */
export const trackRoadTripEvent = createServerFn({ method: "POST" })
  .inputValidator(
    z.object({
      roadTripId: z.string().uuid().nullable().optional(),
      eventType: z.enum(["view", "popup_open", "cta_click", "save", "share", "route_plan"]),
      accessToken: z.string().optional(),
    }),
  )
  .handler(async ({ data }): Promise<{ ok: boolean }> => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const db = supabaseAdmin as any;
      let userId: string | null = null;
      if (data.accessToken) {
        const { data: u } = await supabaseAdmin.auth.getUser(data.accessToken);
        userId = u?.user?.id ?? null;
      }
      await db.from("road_trip_analytics").insert({
        road_trip_id: data.roadTripId ?? null,
        user_id: userId,
        event_type: data.eventType,
      });
      return { ok: true };
    } catch {
      return { ok: false };
    }
  });

/** Save a customized road trip for the signed-in user. */
export const saveUserRoadTrip = createServerFn({ method: "POST" })
  .inputValidator(
    z.object({
      accessToken: z.string().optional(),
      roadTripId: z.string().uuid().nullable().optional(),
      title: z.string().trim().min(1).max(160),
      startingLocation: z.string().trim().min(1).max(160),
      destination: z.string().trim().min(1).max(160),
      totalDistanceKm: z.coerce.number().finite().min(0).default(0),
      estimatedDurationMinutes: z.coerce.number().int().min(0).default(0),
      stops: z.array(stopInputSchema).default([]),
      departureTime: z.string().nullable().optional(),
      isRoundTrip: z.boolean().default(false),
    }),
  )
  .handler(async ({ data }): Promise<{ id: string }> => {
    const { db, userId } = await resolveSessionUser(data.accessToken);
    const { data: saved, error } = await db
      .from("user_saved_road_trips")
      .insert({
        user_id: userId,
        road_trip_id: data.roadTripId ?? null,
        title: data.title,
        starting_location: data.startingLocation,
        destination: data.destination,
        total_distance_km: data.totalDistanceKm,
        estimated_duration_minutes: data.estimatedDurationMinutes,
        stops_json: data.stops,
        departure_time: data.departureTime ?? null,
        is_round_trip: data.isRoundTrip,
      })
      .select("id")
      .single();
    if (error) throw new Error(toErrorMessage(error, "Could not save road trip."));
    return { id: String(saved.id) };
  });

/** Get signed-in user's road trip popup & discovery preferences. */
export const getRoadTripPreferences = createServerFn({ method: "POST" })
  .inputValidator(z.object({ accessToken: z.string().optional() }))
  .handler(async ({ data }): Promise<RoadTripPreferences> => {
    try {
      const { db, userId } = await resolveSessionUser(data.accessToken);
      const { data: row } = await db
        .from("road_trip_preferences")
        .select("*")
        .eq("user_id", userId)
        .maybeSingle();
      if (!row) {
        return { disablePopup: false, preferredCategories: [], preferredEv: false };
      }
      return {
        disablePopup: Boolean(row.disable_popup),
        preferredCategories: Array.isArray(row.preferred_categories)
          ? (row.preferred_categories as RoadTripCategory[])
          : [],
        preferredEv: Boolean(row.preferred_ev),
      };
    } catch {
      return { disablePopup: false, preferredCategories: [], preferredEv: false };
    }
  });

/** Update signed-in user's road trip popup & discovery preferences. */
export const updateRoadTripPreferences = createServerFn({ method: "POST" })
  .inputValidator(
    z.object({
      accessToken: z.string().optional(),
      disablePopup: z.boolean().optional(),
      preferredCategories: z.array(categoryEnum).optional(),
      preferredEv: z.boolean().optional(),
    }),
  )
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const { db, userId } = await resolveSessionUser(data.accessToken);
    const { error } = await db.from("road_trip_preferences").upsert({
      user_id: userId,
      ...(data.disablePopup !== undefined ? { disable_popup: data.disablePopup } : {}),
      ...(data.preferredCategories !== undefined
        ? { preferred_categories: data.preferredCategories }
        : {}),
      ...(data.preferredEv !== undefined ? { preferred_ev: data.preferredEv } : {}),
      updated_at: new Date().toISOString(),
    });
    if (error) throw new Error(toErrorMessage(error, "Could not update preferences."));
    return { ok: true };
  });

// --- ADMIN ENDPOINTS ---

export const adminListRoadTrips = createServerFn({ method: "POST" })
  .inputValidator(z.object({ accessToken: z.string().optional() }))
  .handler(async ({ data }): Promise<RoadTrip[]> => {
    const { db } = await resolveAdminSession(data.accessToken);
    const { data: rows, error } = await db
      .from("road_trips")
      .select("*")
      .order("is_special_trip", { ascending: false })
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: false });
    if (error) {
      throw new Error(
        toErrorMessage(
          error,
          "Could not load road trips. Run drizzle/migrations/0015_road_trips_today.sql in Supabase first.",
        ),
      );
    }
    return hydrateTrips(db, rows ?? [], false);
  });

export const adminCreateRoadTrip = createServerFn({ method: "POST" })
  .inputValidator(roadTripPayloadSchema.extend({ accessToken: z.string().optional() }))
  .handler(async ({ data }): Promise<RoadTrip> => {
    const { db, userId } = await resolveAdminSession(data.accessToken);
    const { data: created, error } = await db
      .from("road_trips")
      .insert({
        title: data.title,
        description: data.description,
        starting_location: data.startingLocation,
        starting_lat: data.startingLat,
        starting_lng: data.startingLng,
        destination: data.destination,
        latitude: data.latitude,
        longitude: data.longitude,
        total_distance_km: data.totalDistanceKm,
        estimated_duration_minutes: data.estimatedDurationMinutes,
        cover_image: data.coverImage,
        category: data.category,
        is_special_trip: data.isSpecialTrip,
        is_active: data.isActive,
        ev_friendly: data.evFriendly,
        seat_availability: data.seatAvailability ?? null,
        valid_from: data.validFrom || null,
        valid_until: data.validUntil || null,
        sort_order: data.sortOrder,
        created_by: userId,
      })
      .select("*")
      .single();
    if (error) throw new Error(toErrorMessage(error, "Could not create road trip."));

    if (data.stops.length > 0) {
      await db.from("road_trip_stops").insert(
        data.stops.map((s, idx) => ({
          road_trip_id: created.id,
          place_id: s.placeId ?? null,
          stop_name: s.stopName,
          stop_type: s.stopType,
          address: s.address,
          latitude: s.latitude,
          longitude: s.longitude,
          sequence_number: s.sequenceNumber ?? idx + 1,
          distance_from_previous_km: s.distanceFromPreviousKm ?? 0,
        })),
      );
    }

    if (data.offer?.offerTitle) {
      await db.from("road_trip_offers").insert({
        road_trip_id: created.id,
        offer_title: data.offer.offerTitle,
        offer_description: data.offer.offerDescription ?? "",
        discount_percentage: data.offer.discountPercentage ?? null,
        valid_from: data.offer.validFrom || null,
        valid_until: data.offer.validUntil || null,
        is_active: data.offer.isActive ?? true,
      });
    }

    const [hydrated] = await hydrateTrips(db, [created], false);
    return hydrated;
  });

export const adminUpdateRoadTrip = createServerFn({ method: "POST" })
  .inputValidator(
    roadTripPayloadSchema.extend({
      accessToken: z.string().optional(),
      id: z.string().uuid(),
    }),
  )
  .handler(async ({ data }): Promise<RoadTrip> => {
    const { db } = await resolveAdminSession(data.accessToken);
    const { data: updated, error } = await db
      .from("road_trips")
      .update({
        title: data.title,
        description: data.description,
        starting_location: data.startingLocation,
        starting_lat: data.startingLat,
        starting_lng: data.startingLng,
        destination: data.destination,
        latitude: data.latitude,
        longitude: data.longitude,
        total_distance_km: data.totalDistanceKm,
        estimated_duration_minutes: data.estimatedDurationMinutes,
        cover_image: data.coverImage,
        category: data.category,
        is_special_trip: data.isSpecialTrip,
        is_active: data.isActive,
        ev_friendly: data.evFriendly,
        seat_availability: data.seatAvailability ?? null,
        valid_from: data.validFrom || null,
        valid_until: data.validUntil || null,
        sort_order: data.sortOrder,
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.id)
      .select("*")
      .single();
    if (error) throw new Error(toErrorMessage(error, "Could not update road trip."));

    await db.from("road_trip_stops").delete().eq("road_trip_id", data.id);
    if (data.stops.length > 0) {
      await db.from("road_trip_stops").insert(
        data.stops.map((s, idx) => ({
          road_trip_id: data.id,
          place_id: s.placeId ?? null,
          stop_name: s.stopName,
          stop_type: s.stopType,
          address: s.address,
          latitude: s.latitude,
          longitude: s.longitude,
          sequence_number: s.sequenceNumber ?? idx + 1,
          distance_from_previous_km: s.distanceFromPreviousKm ?? 0,
        })),
      );
    }

    await db.from("road_trip_offers").delete().eq("road_trip_id", data.id);
    if (data.offer?.offerTitle) {
      await db.from("road_trip_offers").insert({
        road_trip_id: data.id,
        offer_title: data.offer.offerTitle,
        offer_description: data.offer.offerDescription ?? "",
        discount_percentage: data.offer.discountPercentage ?? null,
        valid_from: data.offer.validFrom || null,
        valid_until: data.offer.validUntil || null,
        is_active: data.offer.isActive ?? true,
      });
    }

    const [hydrated] = await hydrateTrips(db, [updated], false);
    return hydrated;
  });

export const adminToggleRoadTrip = createServerFn({ method: "POST" })
  .inputValidator(
    z.object({
      accessToken: z.string().optional(),
      id: z.string().uuid(),
      isActive: z.boolean(),
    }),
  )
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const { db } = await resolveAdminSession(data.accessToken);
    const { error } = await db
      .from("road_trips")
      .update({ is_active: data.isActive, updated_at: new Date().toISOString() })
      .eq("id", data.id);
    if (error) throw new Error(toErrorMessage(error, "Could not update trip visibility."));
    return { ok: true };
  });

export const adminDeleteRoadTrip = createServerFn({ method: "POST" })
  .inputValidator(z.object({ accessToken: z.string().optional(), id: z.string().uuid() }))
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const { db } = await resolveAdminSession(data.accessToken);
    const { error } = await db.from("road_trips").delete().eq("id", data.id);
    if (error) throw new Error(toErrorMessage(error, "Could not delete road trip."));
    return { ok: true };
  });

export const adminGetRoadTripAnalytics = createServerFn({ method: "POST" })
  .inputValidator(z.object({ accessToken: z.string().optional() }))
  .handler(async ({ data }): Promise<RoadTripAnalyticsSummary> => {
    const { db } = await resolveAdminSession(data.accessToken);
    const { data: rows, error } = await db.from("road_trip_analytics").select("event_type");
    if (error) {
      return {
        totalViews: 0,
        totalPopupOpens: 0,
        totalCtaClicks: 0,
        totalSaves: 0,
        totalShares: 0,
        totalRoutePlans: 0,
      };
    }
    const summary: RoadTripAnalyticsSummary = {
      totalViews: 0,
      totalPopupOpens: 0,
      totalCtaClicks: 0,
      totalSaves: 0,
      totalShares: 0,
      totalRoutePlans: 0,
    };
    for (const r of rows ?? []) {
      switch (r.event_type) {
        case "view":
          summary.totalViews += 1;
          break;
        case "popup_open":
          summary.totalPopupOpens += 1;
          break;
        case "cta_click":
          summary.totalCtaClicks += 1;
          break;
        case "save":
          summary.totalSaves += 1;
          break;
        case "share":
          summary.totalShares += 1;
          break;
        case "route_plan":
          summary.totalRoutePlans += 1;
          break;
      }
    }
    return summary;
  });
