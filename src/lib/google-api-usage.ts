import { getUserKey, isZeroGoogleApiMode } from "@/lib/user-key";

export type GoogleApiActionType =
  | "search"
  | "autocomplete"
  | "nearby"
  | "on_the_way"
  | "place_details"
  | "route"
  | "tour_plan";

export type GoogleApiKeySource = "app_key" | "user_own_key" | "server_key";

export const SEARCH_ACTION_TYPES: ReadonlySet<GoogleApiActionType> = new Set([
  "search",
  "autocomplete",
  "nearby",
  "on_the_way",
]);

export function resolveClientKeySource(apiKey?: string): GoogleApiKeySource {
  const savedUserKey = getUserKey().trim();
  if (savedUserKey && (!apiKey || apiKey.trim() === savedUserKey)) {
    return "user_own_key";
  }
  return "app_key";
}

/**
 * Fire-and-forget client-side logger for Google API key usage.
 * Never throws or blocks search UX; skips silently in SSR/test environments
 * or when no signed-in user session exists.
 */
export function trackGoogleApiUsage(params: {
  actionType: GoogleApiActionType;
  apiKey?: string;
  keySource?: GoogleApiKeySource;
  queryText?: string | null;
}): void {
  if (typeof window === "undefined" || isZeroGoogleApiMode()) return;

  const keySource = params.keySource ?? resolveClientKeySource(params.apiKey);
  const queryText =
    typeof params.queryText === "string" && params.queryText.trim()
      ? params.queryText.trim().slice(0, 160)
      : null;

  void (async () => {
    try {
      const { supabase } = await import("@/integrations/supabase/client");
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.user?.id) return;

      const db = supabase as any;
      const { error: rpcError } = await db.rpc("log_google_api_usage", {
        p_action_type: params.actionType,
        p_key_source: keySource,
        p_query_text: queryText,
      });

      if (rpcError) {
        await db.from("user_google_api_usage").insert({
          user_id: session.user.id,
          action_type: params.actionType,
          key_source: keySource,
          query_text: queryText,
        });
      }
    } catch {
      // Non-blocking analytics: ignore missing migration or transient errors.
    }
  })();
}
