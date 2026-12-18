export type SupabaseLikeError = {
  code?: string;
  message?: string;
  details?: string | null;
};

/**
 * Separates PostgreSQL permission errors (42501) from missing-table errors (42P01)
 * so Admin Road Trips Today displays the exact root cause.
 */
export function formatRoadTripsError(error: unknown): string {
  if (!error) return "Unknown error loading road trips.";
  const errObj =
    typeof error === "object" && error !== null
      ? (error as SupabaseLikeError)
      : { message: String(error) };
  const code = errObj.code ?? "";
  const msg = errObj.message ?? (error instanceof Error ? error.message : String(error));

  if (code === "42501" || /permission denied/i.test(msg)) {
    return "Permission denied for table road_trips. Run drizzle/migrations/0015_road_trips_today_permissions_fix.sql in Supabase SQL Editor.";
  }

  if (code === "42P01" || /relation .* does not exist/i.test(msg)) {
    return "Run drizzle/migrations/0015_road_trips_today.sql in Supabase SQL Editor first.";
  }

  return msg || "Failed to access road_trips table.";
}
