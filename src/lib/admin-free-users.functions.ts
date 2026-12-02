import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";

export type FreeUserStatus = "active" | "expiring" | "expired";

export interface AdminFreeUser {
  userId: string;
  displayName: string;
  email: string;
  firstLoginAt: string | null;
  lastLoginAt: string | null;
  accountCreatedAt: string | null;
  freeTrialEndsAt: string | null;
  trialDurationDays: number;
  daysUsed: number;
  daysRemaining: number;
  status: FreeUserStatus;
}

export interface ListFreeUsersResult {
  trialDurationDays: number;
  users: AdminFreeUser[];
}

function getSupabaseAdmin() {
  const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY on server.");
  }
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function assertAdminCaller(accessToken: string): Promise<void> {
  if (!accessToken) throw new Error("Unauthorized: missing access token.");
  const supabaseAdmin = getSupabaseAdmin();
  const { data: userData, error: userErr } = await supabaseAdmin.auth.getUser(accessToken);
  if (userErr || !userData?.user) throw new Error("Unauthorized: invalid session.");
  const { data: isAdmin, error: roleErr } = await supabaseAdmin.rpc("has_role", {
    _user_id: userData.user.id,
    _role: "admin",
  });
  if (roleErr || !isAdmin) throw new Error("Forbidden: admin access required.");
}

export const listFreeUsers = createServerFn({ method: "GET" })
  .inputValidator((input: { accessToken: string }) => {
    if (!input || typeof input.accessToken !== "string" || !input.accessToken.trim()) {
      throw new Error("accessToken is required");
    }
    return { accessToken: input.accessToken.trim() };
  })
  .handler(async ({ data }): Promise<ListFreeUsersResult> => {
    await assertAdminCaller(data.accessToken);
    const supabaseAdmin = getSupabaseAdmin();

    const { data: settingsRow } = await supabaseAdmin
      .from("subscription_settings")
      .select("trial_duration_days")
      .eq("id", true)
      .maybeSingle();

    const trialDurationDays = Math.max(0, Number(settingsRow?.trial_duration_days ?? 2));

    const allAuthUsers: Array<{
      id: string;
      email?: string | null;
      created_at?: string | null;
      last_sign_in_at?: string | null;
      user_metadata?: Record<string, unknown>;
    }> = [];

    let page = 1;
    const perPage = 200;
    while (true) {
      const { data: pageData, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage });
      if (error) throw new Error(`Failed to list users: ${error.message}`);
      const batch = pageData?.users ?? [];
      allAuthUsers.push(...batch);
      if (batch.length < perPage) break;
      page += 1;
    }

    const [{ data: profiles }, { data: accessRows }, { data: adminRoles }] = await Promise.all([
      supabaseAdmin.from("profiles").select("user_id, display_name"),
      supabaseAdmin
        .from("subscription_access")
        .select("user_id, first_login_at, last_login_at, subscription_ends_at, trial_ends_at"),
      supabaseAdmin.from("user_roles").select("user_id, role").eq("role", "admin"),
    ]);

    const profileMap = new Map<string, string>();
    for (const p of profiles ?? []) {
      if (p.user_id && p.display_name) profileMap.set(p.user_id, p.display_name);
    }

    const accessMap = new Map<
      string,
      {
        first_login_at: string | null;
        last_login_at: string | null;
        subscription_ends_at: string | null;
        trial_ends_at: string | null;
      }
    >();
    for (const row of accessRows ?? []) {
      if (row.user_id) {
        accessMap.set(row.user_id, {
          first_login_at: row.first_login_at ?? null,
          last_login_at: row.last_login_at ?? null,
          subscription_ends_at: row.subscription_ends_at ?? null,
          trial_ends_at: row.trial_ends_at ?? null,
        });
      }
    }

    const adminSet = new Set<string>((adminRoles ?? []).map((r) => r.user_id));
    const nowMs = Date.now();
    const msPerDay = 24 * 60 * 60 * 1000;
    const freeUsers: AdminFreeUser[] = [];

    for (const u of allAuthUsers) {
      if (adminSet.has(u.id)) continue;
      const access = accessMap.get(u.id);
      const subEndsMs = access?.subscription_ends_at
        ? new Date(access.subscription_ends_at).getTime()
        : 0;
      if (subEndsMs > nowMs) continue;

      const firstLoginAt = access?.first_login_at ?? u.created_at ?? null;
      const lastLoginAt = access?.last_login_at ?? u.last_sign_in_at ?? firstLoginAt;

      let freeTrialEndsAt: string | null = null;
      let daysUsed = 0;
      let daysRemaining = 0;
      let status: FreeUserStatus = "expired";

      if (firstLoginAt) {
        const firstMs = new Date(firstLoginAt).getTime();
        const endsMs = firstMs + trialDurationDays * msPerDay;
        freeTrialEndsAt = new Date(endsMs).toISOString();
        daysUsed = Math.max(0, Math.floor((nowMs - firstMs) / msPerDay));
        const remainingMs = endsMs - nowMs;
        daysRemaining = remainingMs > 0 ? Math.ceil(remainingMs / msPerDay) : 0;
        status = remainingMs <= 0 ? "expired" : remainingMs <= msPerDay ? "expiring" : "active";
      }

      const metaName =
        typeof u.user_metadata?.full_name === "string"
          ? u.user_metadata.full_name
          : typeof u.user_metadata?.name === "string"
            ? u.user_metadata.name
            : "";

      freeUsers.push({
        userId: u.id,
        displayName: profileMap.get(u.id) || metaName || u.email?.split("@")[0] || "User",
        email: u.email || "",
        firstLoginAt,
        lastLoginAt,
        accountCreatedAt: u.created_at ?? null,
        freeTrialEndsAt,
        trialDurationDays,
        daysUsed,
        daysRemaining,
        status,
      });
    }

    freeUsers.sort((a, b) => {
      const ta = a.firstLoginAt ? new Date(a.firstLoginAt).getTime() : 0;
      const tb = b.firstLoginAt ? new Date(b.firstLoginAt).getTime() : 0;
      return tb - ta;
    });

    return { trialDurationDays, users: freeUsers };
  });
