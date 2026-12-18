export type SupabaseLikeError = {
  code?: string;
  message?: string;
  details?: string | null;
};

/**
 * Separates PostgreSQL permission errors (42501) from missing-table errors (42P01)
 * so the Admin Road Trips Today UI shows an accurate message instead of always
 * saying "Run drizzle/migrations/0015_road_trips_today.sql in Supabase SQL Editor first."
 */
export function formatRoadTripsError(error: SupabaseLikeError | null | undefined): string {
  if (!error) return "Unknown error loading road trips.";
  const code = error.code ?? "";
  const msg = error.message ?? "";

  if (code === "42501" || /permission denied/i.test(msg)) {
    return "Permission denied for table road_trips. Run drizzle/migrations/0015_road_trips_today_permissions_fix.sql in Supabase SQL Editor to apply GRANT & RLS policies.";
  }

  if (code === "42P01" || /relation .* does not exist/i.test(msg)) {
    return "Run drizzle/migrations/0015_road_trips_today.sql in Supabase SQL Editor first.";
  }

  return msg || "Failed to access road_trips table.";
}
