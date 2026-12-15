import { createServerFn } from "@tanstack/react-start";
import { MAX_FREE_TRIAL_DAYS, MIN_FREE_TRIAL_DAYS } from "@/lib/subscription";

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
  customTrialDays: number | null;
  effectiveTrialDays: number;
  daysUsed: number;
  daysRemaining: number;
  status: FreeUserStatus;
}

export interface ListFreeUsersResult {
  trialDurationDays: number;
  users: AdminFreeUser[];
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

export const listFreeUsers = createServerFn({ method: "GET" })
  .inputValidator((input: { accessToken: string }) => {
    if (!input || typeof input.accessToken !== "string" || !input.accessToken.trim()) {
      throw new Error("accessToken is required");
    }
    return { accessToken: input.accessToken.trim() };
  })
  .handler(async ({ data }): Promise<ListFreeUsersResult> => {
    const { supabaseAdmin, db } = await verifyAdminToken(data.accessToken);

    const { data: settingsRow } = await db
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
      db.from("profiles").select("user_id, display_name"),
      db.from("subscription_access").select("*"),
      db.from("user_roles").select("user_id, role").eq("role", "admin"),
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
        trial_started_at: string | null;
        subscription_ends_at: string | null;
        trial_ends_at: string | null;
        custom_trial_days: number | null;
      }
    >();
    for (const row of accessRows ?? []) {
      if (row.user_id) {
        accessMap.set(row.user_id, {
          first_login_at: row.first_login_at ?? null,
          last_login_at: row.last_login_at ?? null,
          trial_started_at: row.trial_started_at ?? null,
          subscription_ends_at: row.subscription_ends_at ?? null,
          trial_ends_at: row.trial_ends_at ?? null,
          custom_trial_days:
            typeof row.custom_trial_days === "number" && Number.isFinite(row.custom_trial_days)
              ? row.custom_trial_days
              : null,
        });
      }
    }

    const adminSet = new Set<string>((adminRoles ?? []).map((r: { user_id: string }) => r.user_id));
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

      const firstLoginAt =
        access?.first_login_at ?? access?.trial_started_at ?? u.last_sign_in_at ?? u.created_at ?? null;
      const lastLoginAt = access?.last_login_at ?? u.last_sign_in_at ?? firstLoginAt;
      const customTrialDays = access?.custom_trial_days ?? null;
      const effectiveTrialDays = customTrialDays !== null ? customTrialDays : trialDurationDays;

      let freeTrialEndsAt: string | null = null;
      let daysUsed = 0;
      let daysRemaining = 0;
      let status: FreeUserStatus = "expired";

      if (firstLoginAt) {
        const firstMs = new Date(firstLoginAt).getTime();
        const endsMs = firstMs + effectiveTrialDays * msPerDay;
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
        customTrialDays,
        effectiveTrialDays,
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

export const updateGlobalFreeTrialDays = createServerFn({ method: "POST" })
  .inputValidator((input: { accessToken: string; trialDurationDays: number }) => {
    if (!input || typeof input.accessToken !== "string" || !input.accessToken.trim()) {
      throw new Error("accessToken is required");
    }
    const days = Number(input.trialDurationDays);
    if (!Number.isInteger(days) || days < MIN_FREE_TRIAL_DAYS || days > MAX_FREE_TRIAL_DAYS) {
      throw new Error(
        `Free days must be a whole number between ${MIN_FREE_TRIAL_DAYS} and ${MAX_FREE_TRIAL_DAYS}.`,
      );
    }
    return { accessToken: input.accessToken.trim(), trialDurationDays: days };
  })
  .handler(async ({ data }): Promise<{ trialDurationDays: number }> => {
    const { db } = await verifyAdminToken(data.accessToken);

    const { error } = await db
      .from("subscription_settings")
      .update({
        trial_duration_days: data.trialDurationDays,
        updated_at: new Date().toISOString(),
      })
      .eq("id", true);

    if (error) throw new Error(error.message || "Could not update free days.");
    return { trialDurationDays: data.trialDurationDays };
  });

export const updateUserFreeTrialDays = createServerFn({ method: "POST" })
  .inputValidator(
    (input: { accessToken: string; targetUserId: string; customTrialDays: number | null }) => {
      if (!input || typeof input.accessToken !== "string" || !input.accessToken.trim()) {
        throw new Error("accessToken is required");
      }
      if (!input.targetUserId || typeof input.targetUserId !== "string") {
        throw new Error("targetUserId is required");
      }
      if (input.customTrialDays !== null) {
        const days = Number(input.customTrialDays);
        if (!Number.isInteger(days) || days < 0 || days > MAX_FREE_TRIAL_DAYS) {
          throw new Error(`Custom free days must be between 0 and ${MAX_FREE_TRIAL_DAYS}.`);
        }
        return {
          accessToken: input.accessToken.trim(),
          targetUserId: input.targetUserId.trim(),
          customTrialDays: days,
        };
      }
      return {
        accessToken: input.accessToken.trim(),
        targetUserId: input.targetUserId.trim(),
        customTrialDays: null,
      };
    },
  )
  .handler(async ({ data }): Promise<{ userId: string; customTrialDays: number | null }> => {
    const { supabaseAdmin, db } = await verifyAdminToken(data.accessToken);

    const [{ data: settingsRow }, { data: existingAccess }] = await Promise.all([
      db.from("subscription_settings").select("trial_duration_days").eq("id", true).maybeSingle(),
      db.from("subscription_access").select("*").eq("user_id", data.targetUserId).maybeSingle(),
    ]);

    const globalDays = Math.max(0, Number(settingsRow?.trial_duration_days ?? 2));
    const effectiveDays = data.customTrialDays !== null ? data.customTrialDays : globalDays;

    let firstLoginIso: string =
      existingAccess?.first_login_at ?? existingAccess?.trial_started_at ?? "";

    if (!firstLoginIso) {
      const { data: userRes } = await supabaseAdmin.auth.admin.getUserById(data.targetUserId);
      firstLoginIso =
        userRes?.user?.last_sign_in_at ?? userRes?.user?.created_at ?? new Date().toISOString();
    }

    const firstMs = Date.parse(firstLoginIso);
    const endsIso = new Date(
      (Number.isFinite(firstMs) ? firstMs : Date.now()) + effectiveDays * 24 * 60 * 60 * 1000,
    ).toISOString();

    const { error } = await db.from("subscription_access").upsert(
      {
        user_id: data.targetUserId,
        trial_started_at: existingAccess?.trial_started_at ?? firstLoginIso,
        first_login_at: firstLoginIso,
        last_login_at: existingAccess?.last_login_at ?? firstLoginIso,
        trial_ends_at: endsIso,
        custom_trial_days: data.customTrialDays,
      },
      { onConflict: "user_id" },
    );

    if (error) throw new Error(error.message || "Could not update user's free days.");
    return { userId: data.targetUserId, customTrialDays: data.customTrialDays };
  });
