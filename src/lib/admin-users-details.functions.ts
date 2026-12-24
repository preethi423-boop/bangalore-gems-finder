import { createServerFn } from "@tanstack/react-start";
import {
  SEARCH_ACTION_TYPES,
  type GoogleApiActionType,
  type GoogleApiKeySource,
} from "@/lib/google-api-usage";

export type UserAccountTier =
  | "admin"
  | "paid"
  | "free_active"
  | "free_expiring"
  | "free_expired";

export interface UserRecentSearchItem {
  actionType: GoogleApiActionType;
  keySource: GoogleApiKeySource;
  queryText: string | null;
  createdAt: string;
}

export interface UserAdminRequestItem {
  id: string;
  requestType: "account_deletion" | "device_mismatch";
  status: string;
  reason: string | null;
  createdAt: string;
  reviewedAt: string | null;
}

export interface UserApiBreakdown {
  search: number;
  autocomplete: number;
  nearby: number;
  on_the_way: number;
  place_details: number;
  route: number;
  tour_plan: number;
}

export interface AdminUserDetail {
  userId: string;
  displayName: string;
  email: string;
  authProvider: string;
  tier: UserAccountTier;
  accountCreatedAt: string | null;
  firstLoginAt: string | null;
  lastLoginAt: string | null;
  subscriptionEndsAt: string | null;
  freeTrialEndsAt: string | null;
  effectiveTrialDays: number;
  daysRemaining: number;
  paidOrdersCount: number;
  totalPaidPaise: number;
  registeredDeviceLabel: string | null;
  // Google API key search & call metrics
  googleSearchCount: number;
  googleTotalApiCalls: number;
  appKeySearchCount: number;
  userOwnKeySearchCount: number;
  appKeyTotalApiCalls: number;
  userOwnKeyTotalApiCalls: number;
  lastSearchAt: string | null;
  apiBreakdown: UserApiBreakdown;
  recentSearches: UserRecentSearchItem[];
  // Requests to admin
  adminRequestsTotal: number;
  adminRequestsPending: number;
  deletionRequestsCount: number;
  pendingDeletionRequestsCount: number;
  deviceMismatchCount: number;
  latestAdminRequestAt: string | null;
  adminRequests: UserAdminRequestItem[];
}

export interface AdminUserDetailsSummary {
  totalUsers: number;
  adminUsers: number;
  paidUsers: number;
  freeUsers: number;
  activeLast7Days: number;
  totalGoogleSearches: number;
  totalAppKeySearches: number;
  totalUserOwnKeySearches: number;
  totalGoogleApiCalls: number;
  totalAdminRequests: number;
  pendingAdminRequests: number;
}

export interface ListCompleteUserDetailsResult {
  trialDurationDays: number;
  usageTableReady: boolean;
  summary: AdminUserDetailsSummary;
  users: AdminUserDetail[];
}

async function verifyAdminToken(accessToken: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as any;

  const { data: userData, error: userErr } = await supabaseAdmin.auth.getUser(accessToken);
  if (userErr || !userData?.user) throw new Error("Unauthorized: invalid session.");

  const { data: isAdmin, error: roleErr } = await db.rpc("has_role", {
    _user_id: userData.user.id,
    _role: "admin",
  });
  if (roleErr || !isAdmin) throw new Error("Forbidden: admin access required.");

  return { supabaseAdmin, db, adminUserId: userData.user.id };
}

function emptyBreakdown(): UserApiBreakdown {
  return {
    search: 0,
    autocomplete: 0,
    nearby: 0,
    on_the_way: 0,
    place_details: 0,
    route: 0,
    tour_plan: 0,
  };
}

function isMissingRelationError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const msg = String(err.message ?? "").toLowerCase();
  return (
    err.code === "42P01" ||
    err.code === "PGRST205" ||
    msg.includes("does not exist") ||
    msg.includes("could not find the table")
  );
}

export const listCompleteUserDetails = createServerFn({ method: "GET" })
  .inputValidator((input: { accessToken: string }) => {
    if (!input || typeof input.accessToken !== "string" || !input.accessToken.trim()) {
      throw new Error("accessToken is required");
    }
    return { accessToken: input.accessToken.trim() };
  })
  .handler(async ({ data }): Promise<ListCompleteUserDetailsResult> => {
    const { supabaseAdmin, db } = await verifyAdminToken(data.accessToken);

    // 1. Fetch all auth users (paginated)
    const allAuthUsers: Array<{
      id: string;
      email?: string | null;
      created_at?: string | null;
      last_sign_in_at?: string | null;
      app_metadata?: Record<string, unknown>;
      user_metadata?: Record<string, unknown>;
    }> = [];

    let page = 1;
    const perPage = 200;
    while (true) {
      const { data: pageData, error } = await supabaseAdmin.auth.admin.listUsers({
        page,
        perPage,
      });
      if (error) throw new Error(`Failed to list users: ${error.message}`);
      const batch = pageData?.users ?? [];
      allAuthUsers.push(...batch);
      if (batch.length < perPage) break;
      page += 1;
    }

    // 2. Fetch all supporting tables in parallel
    const [
      settingsRes,
      profilesRes,
      accessRes,
      adminRolesRes,
      ordersRes,
      deletionRes,
      deviceLogsRes,
      apiUsageRes,
    ] = await Promise.all([
      db.from("subscription_settings").select("trial_duration_days").eq("id", true).maybeSingle(),
      db.from("profiles").select("user_id, display_name"),
      db.from("subscription_access").select("*"),
      db.from("user_roles").select("user_id, role").eq("role", "admin"),
      db.from("payment_orders").select("user_id, status, amount_paise, paid_at"),
      db
        .from("account_deletion_requests")
        .select("id, user_id, status, reason, created_at, reviewed_at")
        .order("created_at", { ascending: false }),
      db
        .from("device_access_logs")
        .select("id, user_id, event_type, device_label, created_at")
        .order("created_at", { ascending: false })
        .limit(5000),
      db
        .from("user_google_api_usage")
        .select("user_id, action_type, key_source, query_text, created_at")
        .order("created_at", { ascending: false })
        .limit(50000),
    ]);

    const trialDurationDays = Math.max(0, Number(settingsRes?.data?.trial_duration_days ?? 2));
    const usageTableReady = !isMissingRelationError(apiUsageRes?.error);

    const profileMap = new Map<string, string>();
    for (const p of (profilesRes?.data ?? []) as Array<{
      user_id?: string;
      display_name?: string | null;
    }>) {
      if (p.user_id && p.display_name) profileMap.set(p.user_id, p.display_name);
    }

    const accessMap = new Map<string, Record<string, any>>();
    for (const row of (accessRes?.data ?? []) as Array<Record<string, any>>) {
      if (row.user_id) accessMap.set(row.user_id, row);
    }

    const adminSet = new Set<string>(
      ((adminRolesRes?.data ?? []) as Array<{ user_id: string }>).map((r) => r.user_id),
    );

    const paidOrdersMap = new Map<string, { count: number; totalPaise: number }>();
    for (const o of (ordersRes?.data ?? []) as Array<{
      user_id?: string;
      status?: string;
      amount_paise?: number;
    }>) {
      if (!o.user_id || o.status !== "paid") continue;
      const prev = paidOrdersMap.get(o.user_id) ?? { count: 0, totalPaise: 0 };
      prev.count += 1;
      prev.totalPaise += Number(o.amount_paise) || 0;
      paidOrdersMap.set(o.user_id, prev);
    }

    // Aggregate requests to admin per user
    const requestsMap = new Map<
      string,
      {
        deletionCount: number;
        pendingDeletionCount: number;
        deviceMismatchCount: number;
        latestAt: string | null;
        items: UserAdminRequestItem[];
      }
    >();

    const ensureReqBucket = (userId: string) => {
      let bucket = requestsMap.get(userId);
      if (!bucket) {
        bucket = {
          deletionCount: 0,
          pendingDeletionCount: 0,
          deviceMismatchCount: 0,
          latestAt: null,
          items: [],
        };
        requestsMap.set(userId, bucket);
      }
      return bucket;
    };

    if (!isMissingRelationError(deletionRes?.error)) {
      for (const r of (deletionRes?.data ?? []) as Array<{
        id: string;
        user_id?: string;
        status?: string;
        reason?: string | null;
        created_at?: string;
        reviewed_at?: string | null;
      }>) {
        if (!r.user_id) continue;
        const bucket = ensureReqBucket(r.user_id);
        bucket.deletionCount += 1;
        if (r.status === "pending") bucket.pendingDeletionCount += 1;
        if (r.created_at && (!bucket.latestAt || r.created_at > bucket.latestAt)) {
          bucket.latestAt = r.created_at;
        }
        if (bucket.items.length < 15) {
          bucket.items.push({
            id: r.id,
            requestType: "account_deletion",
            status: r.status ?? "pending",
            reason: r.reason ?? null,
            createdAt: r.created_at ?? "",
            reviewedAt: r.reviewed_at ?? null,
          });
        }
      }
    }

    if (!isMissingRelationError(deviceLogsRes?.error)) {
      for (const log of (deviceLogsRes?.data ?? []) as Array<{
        id?: string;
        user_id?: string;
        event_type?: string;
        device_label?: string | null;
        created_at?: string;
      }>) {
        if (!log.user_id) continue;
        const ev = String(log.event_type ?? "").toLowerCase();
        if (!ev.includes("mismatch") && !ev.includes("block") && !ev.includes("reset")) continue;
        const bucket = ensureReqBucket(log.user_id);
        bucket.deviceMismatchCount += 1;
        if (log.created_at && (!bucket.latestAt || log.created_at > bucket.latestAt)) {
          bucket.latestAt = log.created_at;
        }
        if (bucket.items.length < 15) {
          bucket.items.push({
            id: log.id ?? `${log.user_id}-${log.created_at ?? ""}`,
            requestType: "device_mismatch",
            status: log.event_type ?? "device_mismatch",
            reason: log.device_label ? `Device: ${log.device_label}` : null,
            createdAt: log.created_at ?? "",
            reviewedAt: null,
          });
        }
      }
    }

    // Aggregate Google API usage per user
    const usageMap = new Map<
      string,
      {
        searchCount: number;
        totalCalls: number;
        appKeySearches: number;
        userOwnKeySearches: number;
        appKeyCalls: number;
        userOwnKeyCalls: number;
        lastSearchAt: string | null;
        breakdown: UserApiBreakdown;
        recent: UserRecentSearchItem[];
      }
    >();

    if (usageTableReady) {
      for (const row of (apiUsageRes?.data ?? []) as Array<{
        user_id?: string;
        action_type?: string;
        key_source?: string;
        query_text?: string | null;
        created_at?: string;
      }>) {
        if (!row.user_id) continue;
        let bucket = usageMap.get(row.user_id);
        if (!bucket) {
          bucket = {
            searchCount: 0,
            totalCalls: 0,
            appKeySearches: 0,
            userOwnKeySearches: 0,
            appKeyCalls: 0,
            userOwnKeyCalls: 0,
            lastSearchAt: null,
            breakdown: emptyBreakdown(),
            recent: [],
          };
          usageMap.set(row.user_id, bucket);
        }

        const action = (
          row.action_type && row.action_type in bucket.breakdown ? row.action_type : "search"
        ) as GoogleApiActionType;
        const source = (
          row.key_source === "user_own_key" || row.key_source === "server_key"
            ? row.key_source
            : "app_key"
        ) as GoogleApiKeySource;
        const isSearch = SEARCH_ACTION_TYPES.has(action);
        const isOwnKey = source === "user_own_key";

        bucket.totalCalls += 1;
        bucket.breakdown[action] += 1;
        if (isOwnKey) bucket.userOwnKeyCalls += 1;
        else bucket.appKeyCalls += 1;

        if (isSearch) {
          bucket.searchCount += 1;
          if (isOwnKey) bucket.userOwnKeySearches += 1;
          else bucket.appKeySearches += 1;
          if (row.created_at && (!bucket.lastSearchAt || row.created_at > bucket.lastSearchAt)) {
            bucket.lastSearchAt = row.created_at;
          }
        }

        if (bucket.recent.length < 10 && row.created_at) {
          bucket.recent.push({
            actionType: action,
            keySource: source,
            queryText: row.query_text ?? null,
            createdAt: row.created_at,
          });
        }
      }
    }

    const nowMs = Date.now();
    const msPerDay = 24 * 60 * 60 * 1000;
    const sevenDaysAgoMs = nowMs - 7 * msPerDay;

    const summary: AdminUserDetailsSummary = {
      totalUsers: 0,
      adminUsers: 0,
      paidUsers: 0,
      freeUsers: 0,
      activeLast7Days: 0,
      totalGoogleSearches: 0,
      totalAppKeySearches: 0,
      totalUserOwnKeySearches: 0,
      totalGoogleApiCalls: 0,
      totalAdminRequests: 0,
      pendingAdminRequests: 0,
    };

    const users: AdminUserDetail[] = allAuthUsers.map((u) => {
      const access = accessMap.get(u.id);
      const isAdmin = adminSet.has(u.id);
      const subEndsAt: string | null = access?.subscription_ends_at ?? null;
      const subEndsMs = subEndsAt ? Date.parse(subEndsAt) : 0;
      const isPaid = !isAdmin && Number.isFinite(subEndsMs) && subEndsMs > nowMs;

      const firstLoginAt: string | null =
        access?.first_login_at ?? access?.trial_started_at ?? u.last_sign_in_at ?? u.created_at ?? null;
      const lastLoginAt: string | null = access?.last_login_at ?? u.last_sign_in_at ?? firstLoginAt;

      const customTrialDays =
        typeof access?.custom_trial_days === "number" && Number.isFinite(access.custom_trial_days)
          ? access.custom_trial_days
          : null;
      const effectiveTrialDays = customTrialDays !== null ? customTrialDays : trialDurationDays;

      let freeTrialEndsAt: string | null = null;
      let daysRemaining = 0;
      let tier: UserAccountTier = "free_expired";

      if (isAdmin) {
        tier = "admin";
      } else if (isPaid) {
        tier = "paid";
        daysRemaining = Math.max(0, Math.ceil((subEndsMs - nowMs) / msPerDay));
      } else if (firstLoginAt) {
        const firstMs = Date.parse(firstLoginAt);
        if (Number.isFinite(firstMs)) {
          const endsMs = firstMs + effectiveTrialDays * msPerDay;
          freeTrialEndsAt = new Date(endsMs).toISOString();
          const remainingMs = endsMs - nowMs;
          daysRemaining = remainingMs > 0 ? Math.ceil(remainingMs / msPerDay) : 0;
          tier =
            remainingMs <= 0
              ? "free_expired"
              : remainingMs <= msPerDay
                ? "free_expiring"
                : "free_active";
        }
      }

      const metaName =
        typeof u.user_metadata?.full_name === "string"
          ? u.user_metadata.full_name
          : typeof u.user_metadata?.name === "string"
            ? u.user_metadata.name
            : "";

      const authProvider =
        typeof u.app_metadata?.provider === "string" ? u.app_metadata.provider : "email";

      const orders = paidOrdersMap.get(u.id);
      const usage = usageMap.get(u.id);
      const reqs = requestsMap.get(u.id);

      const adminRequestsTotal = (reqs?.deletionCount ?? 0) + (reqs?.deviceMismatchCount ?? 0);
      const adminRequestsPending = reqs?.pendingDeletionCount ?? 0;

      summary.totalUsers += 1;
      if (tier === "admin") summary.adminUsers += 1;
      else if (tier === "paid") summary.paidUsers += 1;
      else summary.freeUsers += 1;

      if (lastLoginAt && Date.parse(lastLoginAt) >= sevenDaysAgoMs) {
        summary.activeLast7Days += 1;
      }

      summary.totalGoogleSearches += usage?.searchCount ?? 0;
      summary.totalAppKeySearches += usage?.appKeySearches ?? 0;
      summary.totalUserOwnKeySearches += usage?.userOwnKeySearches ?? 0;
      summary.totalGoogleApiCalls += usage?.totalCalls ?? 0;
      summary.totalAdminRequests += adminRequestsTotal;
      summary.pendingAdminRequests += adminRequestsPending;

      return {
        userId: u.id,
        displayName: profileMap.get(u.id) || metaName || u.email?.split("@")[0] || "User",
        email: u.email || "",
        authProvider,
        tier,
        accountCreatedAt: u.created_at ?? null,
        firstLoginAt,
        lastLoginAt,
        subscriptionEndsAt: subEndsAt,
        freeTrialEndsAt,
        effectiveTrialDays,
        daysRemaining,
        paidOrdersCount: orders?.count ?? 0,
        totalPaidPaise: orders?.totalPaise ?? 0,
        registeredDeviceLabel: access?.registered_device_label ?? null,
        googleSearchCount: usage?.searchCount ?? 0,
        googleTotalApiCalls: usage?.totalCalls ?? 0,
        appKeySearchCount: usage?.appKeySearches ?? 0,
        userOwnKeySearchCount: usage?.userOwnKeySearches ?? 0,
        appKeyTotalApiCalls: usage?.appKeyCalls ?? 0,
        userOwnKeyTotalApiCalls: usage?.userOwnKeyCalls ?? 0,
        lastSearchAt: usage?.lastSearchAt ?? null,
        apiBreakdown: usage?.breakdown ?? emptyBreakdown(),
        recentSearches: usage?.recent ?? [],
        adminRequestsTotal,
        adminRequestsPending,
        deletionRequestsCount: reqs?.deletionCount ?? 0,
        pendingDeletionRequestsCount: reqs?.pendingDeletionCount ?? 0,
        deviceMismatchCount: reqs?.deviceMismatchCount ?? 0,
        latestAdminRequestAt: reqs?.latestAt ?? null,
        adminRequests: reqs?.items ?? [],
      };
    });

    // Default sort: most recent last login first
    users.sort((a, b) => {
      const ta = a.lastLoginAt ? Date.parse(a.lastLoginAt) : 0;
      const tb = b.lastLoginAt ? Date.parse(b.lastLoginAt) : 0;
      return tb - ta;
    });

    return {
      trialDurationDays,
      usageTableReady,
      summary,
      users,
    };
  });
