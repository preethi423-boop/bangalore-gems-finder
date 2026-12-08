import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const ACCOUNT_DELETION_REASONS = [
  "No longer using Namma Spot",
  "Privacy or data concerns",
  "Subscription or pricing issue",
  "Found a better alternative",
  "Technical issues or bugs",
  "Other",
] as const;

export type DeletionRequestStatus = "pending" | "deleted" | "rejected" | "cancelled";

export interface AccountDeletionRequestRow {
  id: string;
  user_id: string;
  user_email: string | null;
  user_name: string | null;
  reason: string;
  details: string;
  status: DeletionRequestStatus;
  admin_notes: string | null;
  created_at: string;
  updated_at: string;
  processed_at: string | null;
  processed_by: string | null;
}

export interface AdminDeletionRequestRow extends AccountDeletionRequestRow {
  accountStillExists: boolean;
  isPaidSubscriber: boolean;
  subscriptionEndsAt: string | null;
}

async function assertAdmin(supabase: any, userId: string) {
  const { data, error } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (error) throw error;
  if (data !== true) throw new Error("Admin access required.");
}

export const getMyDeletionRequest = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AccountDeletionRequestRow | null> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;

    const { data, error } = await db
      .from("account_deletion_requests")
      .select("*")
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) throw error;
    return (data ?? null) as AccountDeletionRequestRow | null;
  });

export const submitAccountDeletionRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        reason: z.string().trim().min(2, "Please select a reason.").max(120),
        details: z
          .string()
          .trim()
          .min(5, "Please provide a brief explanation (at least 5 characters).")
          .max(1500, "Details must be 1,500 characters or fewer."),
        confirmDelete: z
          .boolean()
          .refine((v) => v === true, "Please confirm that you understand account deletion is permanent."),
      })
      .parse(input),
  )
  .handler(async ({ data, context }): Promise<AccountDeletionRequestRow> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;

    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (isAdmin === true) {
      throw new Error("Admin accounts cannot be deleted via self-service request.");
    }

    const { data: existingPending, error: pendingErr } = await db
      .from("account_deletion_requests")
      .select("id")
      .eq("user_id", context.userId)
      .eq("status", "pending")
      .maybeSingle();

    if (pendingErr) throw pendingErr;
    if (existingPending) {
      throw new Error("You already have a pending account deletion request.");
    }

    let userEmail: string | null = null;
    let userName: string | null = null;

    try {
      const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(context.userId);
      userEmail = authUser?.user?.email ?? null;
      const meta = authUser?.user?.user_metadata as Record<string, unknown> | undefined;
      if (typeof meta?.full_name === "string" && meta.full_name.trim()) {
        userName = meta.full_name.trim();
      } else if (typeof meta?.name === "string" && meta.name.trim()) {
        userName = meta.name.trim();
      }
    } catch {
      // Fallback to profile lookup below.
    }

    if (!userName) {
      const { data: profileByUserId } = await db
        .from("profiles")
        .select("display_name")
        .eq("user_id", context.userId)
        .maybeSingle();
      if (profileByUserId?.display_name) {
        userName = profileByUserId.display_name;
      } else {
        const { data: profileById } = await db
          .from("profiles")
          .select("display_name")
          .eq("id", context.userId)
          .maybeSingle();
        if (profileById?.display_name) {
          userName = profileById.display_name;
        }
      }
    }

    if (!userName && userEmail) {
      userName = userEmail.split("@")[0] ?? null;
    }

    const { data: created, error } = await db
      .from("account_deletion_requests")
      .insert({
        user_id: context.userId,
        user_email: userEmail,
        user_name: userName,
        reason: data.reason,
        details: data.details,
        status: "pending",
      })
      .select("*")
      .single();

    if (error) {
      if (error.code === "23505") {
        throw new Error("You already have a pending account deletion request.");
      }
      throw error;
    }

    return created as AccountDeletionRequestRow;
  });

export const cancelMyDeletionRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ requestId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;

    const { data: updated, error } = await db
      .from("account_deletion_requests")
      .update({
        status: "cancelled",
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.requestId)
      .eq("user_id", context.userId)
      .eq("status", "pending")
      .select("*")
      .maybeSingle();

    if (error) throw error;
    if (!updated) {
      throw new Error("No pending deletion request was found to cancel.");
    }

    return updated as AccountDeletionRequestRow;
  });

export const listAccountDeletionRequests = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AdminDeletionRequestRow[]> => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;

    const [{ data: requests, error: reqErr }, { data: accessRows }] = await Promise.all([
      db
        .from("account_deletion_requests")
        .select("*")
        .order("created_at", { ascending: false }),
      db.from("subscription_access").select("user_id, subscription_ends_at"),
    ]);

    if (reqErr) throw reqErr;

    const existingAuthIds = new Set<string>();
    const emailById = new Map<string, string>();
    try {
      let page = 1;
      const perPage = 200;
      while (true) {
        const { data: pageData, error } = await supabaseAdmin.auth.admin.listUsers({
          page,
          perPage,
        });
        if (error) break;
        const batch = pageData?.users ?? [];
        for (const u of batch) {
          existingAuthIds.add(u.id);
          if (u.email) emailById.set(u.id, u.email);
        }
        if (batch.length < perPage) break;
        page += 1;
      }
    } catch {
      // Fall back to stored snapshots if listing auth users fails.
    }

    const accessMap = new Map<string, string | null>();
    for (const row of (accessRows ?? []) as Array<{
      user_id: string;
      subscription_ends_at: string | null;
    }>) {
      accessMap.set(row.user_id, row.subscription_ends_at);
    }

    const nowMs = Date.now();
    const rows: AdminDeletionRequestRow[] = (
      (requests ?? []) as AccountDeletionRequestRow[]
    ).map((r) => {
      const subEndsAt = accessMap.get(r.user_id) ?? null;
      const isPaidSubscriber = Boolean(subEndsAt && Date.parse(subEndsAt) > nowMs);
      return {
        ...r,
        user_email: r.user_email ?? emailById.get(r.user_id) ?? null,
        accountStillExists: existingAuthIds.has(r.user_id),
        isPaidSubscriber,
        subscriptionEndsAt: subEndsAt,
      };
    });

    const statusOrder: Record<DeletionRequestStatus, number> = {
      pending: 0,
      rejected: 1,
      cancelled: 2,
      deleted: 3,
    };

    rows.sort((a, b) => {
      const diff = statusOrder[a.status] - statusOrder[b.status];
      if (diff !== 0) return diff;
      return Date.parse(b.created_at) - Date.parse(a.created_at);
    });

    return rows;
  });

export const adminDeleteUserAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        requestId: z.string().uuid(),
        adminNotes: z.string().trim().max(500).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;

    const { data: reqRow, error: fetchErr } = await db
      .from("account_deletion_requests")
      .select("*")
      .eq("id", data.requestId)
      .maybeSingle();

    if (fetchErr) throw fetchErr;
    if (!reqRow) throw new Error("Deletion request not found.");
    if (reqRow.status === "deleted") {
      throw new Error("This account has already been deleted.");
    }

    const targetUserId = reqRow.user_id as string;

    if (targetUserId === context.userId) {
      throw new Error("You cannot delete your own admin account from this panel.");
    }

    const { data: targetIsAdmin } = await db.rpc("has_role", {
      _user_id: targetUserId,
      _role: "admin",
    });
    if (targetIsAdmin === true) {
      throw new Error("Admin accounts cannot be deleted from this panel.");
    }

    // Clean up user records across public tables before deleting the Auth user.
    const cleanupTables: Array<{ table: string; column: string }> = [
      { table: "device_access_logs", column: "user_id" },
      { table: "subscription_access", column: "user_id" },
      { table: "payment_orders", column: "user_id" },
      { table: "user_roles", column: "user_id" },
      { table: "profiles", column: "user_id" },
      { table: "profiles", column: "id" },
    ];

    for (const { table, column } of cleanupTables) {
      const { error: delErr } = await db.from(table).delete().eq(column, targetUserId);
      if (delErr && delErr.code !== "42P01" && delErr.code !== "42703") {
        throw new Error(`Failed cleaning up ${table}: ${delErr.message}`);
      }
    }

    const { error: authDelErr } = await supabaseAdmin.auth.admin.deleteUser(targetUserId);
    if (authDelErr) {
      const msg = authDelErr.message?.toLowerCase() ?? "";
      const alreadyMissing = msg.includes("user not found") || authDelErr.status === 404;
      if (!alreadyMissing) {
        throw new Error(`Failed to delete user from Auth: ${authDelErr.message}`);
      }
    }

    const nowIso = new Date().toISOString();
    const { error: updateErr } = await db
      .from("account_deletion_requests")
      .update({
        status: "deleted",
        admin_notes: data.adminNotes?.trim() || null,
        processed_at: nowIso,
        processed_by: context.userId,
        updated_at: nowIso,
      })
      .eq("id", data.requestId);

    if (updateErr) throw updateErr;

    return { ok: true, requestId: data.requestId, deletedUserId: targetUserId };
  });

export const adminRejectDeletionRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        requestId: z.string().uuid(),
        adminNotes: z.string().trim().max(500).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;

    const nowIso = new Date().toISOString();
    const { data: updated, error } = await db
      .from("account_deletion_requests")
      .update({
        status: "rejected",
        admin_notes: data.adminNotes?.trim() || null,
        processed_at: nowIso,
        processed_by: context.userId,
        updated_at: nowIso,
      })
      .eq("id", data.requestId)
      .eq("status", "pending")
      .select("id")
      .maybeSingle();

    if (error) throw error;
    if (!updated) throw new Error("Only pending deletion requests can be rejected.");

    return { ok: true, requestId: data.requestId };
  });
