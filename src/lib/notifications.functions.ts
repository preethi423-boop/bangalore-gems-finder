import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { encodePushPopupTitle, parsePushPopupTitle } from "./push-notification";

export const NOTIFICATION_CATEGORIES = [
  "version_update",
  "general",
  "announcement",
  "maintenance",
  "promotion",
] as const;

export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];
export type NotificationTargetType = "all" | "specific";

export interface NotificationRecipientOption {
  userId: string;
  email: string;
  displayName: string;
}

export interface AdminNotificationRow {
  id: string;
  title: string;
  message: string;
  category: NotificationCategory;
  target_type: NotificationTargetType;
  target_user_id: string | null;
  target_user_email: string | null;
  target_user_name: string | null;
  app_version: string | null;
  action_url: string | null;
  action_label: string | null;
  is_active: boolean;
  expires_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  readCount: number;
  isPushPopup?: boolean;
}

export interface UserNotificationItem {
  id: string;
  title: string;
  message: string;
  category: NotificationCategory;
  target_type: NotificationTargetType;
  app_version: string | null;
  action_url: string | null;
  action_label: string | null;
  expires_at: string | null;
  created_at: string;
  isRead: boolean;
  isDismissed: boolean;
  isPushPopup?: boolean;
}

function toErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message;
  if (err && typeof err === "object" && "message" in err && typeof (err as any).message === "string") {
    return (err as any).message;
  }
  return fallback;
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
  if (roleErr) {
    throw new Error(toErrorMessage(roleErr, "Failed to verify admin role."));
  }
  if (isAdmin !== true) {
    throw new Error("Forbidden: admin access required.");
  }
  return ctx;
}

function normalizeOptionalUrl(value?: string | null): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/")) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    throw new Error("Action URL must start with https://, http://, or /.");
  }
  throw new Error("Action URL must start with https://, http://, or /.");
}

export const adminListNotificationRecipients = createServerFn({ method: "POST" })
  .inputValidator((input?: { accessToken?: string }) => ({
    accessToken: typeof input?.accessToken === "string" ? input.accessToken : undefined,
  }))
  .handler(async ({ data }): Promise<NotificationRecipientOption[]> => {
    const { supabaseAdmin, db } = await resolveAdminSession(data?.accessToken);

    const allAuthUsers: Array<{
      id: string;
      email?: string | null;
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

    const { data: profiles } = await db.from("profiles").select("user_id, display_name");
    const profileMap = new Map<string, string>();
    for (const p of profiles ?? []) {
      if (p.user_id && p.display_name) profileMap.set(p.user_id, p.display_name);
    }

    const recipients: NotificationRecipientOption[] = allAuthUsers.map((u) => {
      const metaName =
        typeof u.user_metadata?.full_name === "string"
          ? u.user_metadata.full_name.trim()
          : typeof u.user_metadata?.name === "string"
            ? u.user_metadata.name.trim()
            : "";
      return {
        userId: u.id,
        email: u.email ?? "",
        displayName: profileMap.get(u.id) || metaName || u.email?.split("@")[0] || "User",
      };
    });

    recipients.sort((a, b) => a.displayName.localeCompare(b.displayName));
    return recipients;
  });

export const adminListNotifications = createServerFn({ method: "POST" })
  .inputValidator((input?: { accessToken?: string }) => ({
    accessToken: typeof input?.accessToken === "string" ? input.accessToken : undefined,
  }))
  .handler(async ({ data }): Promise<AdminNotificationRow[]> => {
    const { db } = await resolveAdminSession(data?.accessToken);

    const { data: rows, error } = await db
      .from("user_notifications")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200);

    if (error) {
      throw new Error(toErrorMessage(error, "Could not load user_notifications table."));
    }

    const readCounts = new Map<string, number>();
    const { data: reads, error: readsErr } = await db
      .from("user_notification_reads")
      .select("notification_id");
    if (!readsErr && Array.isArray(reads)) {
      for (const r of reads) {
        if (r.notification_id) {
          readCounts.set(r.notification_id, (readCounts.get(r.notification_id) ?? 0) + 1);
        }
      }
    }

    return (rows ?? []).map((row: any) => {
      const parsed = parsePushPopupTitle(row.title);
      return {
        ...row,
        title: parsed.title,
        isPushPopup: parsed.isPushPopup,
        readCount: readCounts.get(row.id) ?? 0,
      };
    }) as AdminNotificationRow[];
  });

export const adminCreateNotification = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z
      .object({
        accessToken: z.string().optional(),
        title: z.string().trim().min(2, "Enter a notification title.").max(140),
        message: z.string().trim().min(3, "Enter a notification message.").max(2000),
        category: z.enum(NOTIFICATION_CATEGORIES).default("general"),
        targetType: z.enum(["all", "specific"]).default("all"),
        targetUserId: z.string().uuid().nullable().optional(),
        appVersion: z.string().trim().max(40).nullable().optional(),
        actionUrl: z.string().trim().max(500).nullable().optional(),
        actionLabel: z.string().trim().max(60).nullable().optional(),
        expiresAt: z.string().trim().nullable().optional(),
        isPushPopup: z.boolean().optional().default(false),
      })
      .superRefine((val, ctx) => {
        if (val.targetType === "specific" && !val.targetUserId) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["targetUserId"],
            message: "Please select a target user.",
          });
        }
      })
      .parse(input),
  )
  .handler(async ({ data }): Promise<AdminNotificationRow> => {
    const { supabaseAdmin, db, userId } = await resolveAdminSession(data.accessToken);

    const normalizedUrl = normalizeOptionalUrl(data.actionUrl);
    const normalizedLabel = normalizedUrl
      ? data.actionLabel?.trim() || (data.category === "version_update" ? "Update now" : "Open link")
      : null;

    let expiresAtIso: string | null = null;
    if (data.expiresAt) {
      const parsed = new Date(data.expiresAt);
      if (Number.isNaN(parsed.getTime())) {
        throw new Error("Invalid expiration date.");
      }
      expiresAtIso = parsed.toISOString();
    }

    let targetUserId: string | null = null;
    let targetUserEmail: string | null = null;
    let targetUserName: string | null = null;

    if (data.targetType === "specific" && data.targetUserId) {
      targetUserId = data.targetUserId;
      const { data: userRes, error: userErr } = await supabaseAdmin.auth.admin.getUserById(
        data.targetUserId,
      );
      if (userErr || !userRes?.user) {
        throw new Error("Selected user was not found.");
      }
      targetUserEmail = userRes.user.email ?? null;
      const meta = userRes.user.user_metadata as Record<string, unknown> | undefined;
      const metaName =
        typeof meta?.full_name === "string" && meta.full_name.trim()
          ? meta.full_name.trim()
          : typeof meta?.name === "string" && meta.name.trim()
            ? meta.name.trim()
            : null;
      const { data: profileRow } = await db
        .from("profiles")
        .select("display_name")
        .eq("user_id", data.targetUserId)
        .maybeSingle();
      targetUserName =
        profileRow?.display_name || metaName || targetUserEmail?.split("@")[0] || "User";
    }

    const { data: inserted, error } = await db
      .from("user_notifications")
      .insert({
        title: encodePushPopupTitle(data.title, Boolean(data.isPushPopup)),
        message: data.message,
        category: data.category,
        target_type: data.targetType,
        target_user_id: targetUserId,
        target_user_email: targetUserEmail,
        target_user_name: targetUserName,
        app_version: data.appVersion?.trim() || null,
        action_url: normalizedUrl,
        action_label: normalizedLabel,
        is_active: true,
        expires_at: expiresAtIso,
        created_by: userId,
      })
      .select("*")
      .single();

    if (error) {
      throw new Error(toErrorMessage(error, "Could not save notification."));
    }
    const parsedInserted = parsePushPopupTitle((inserted as any).title);
    return {
      ...(inserted as any),
      title: parsedInserted.title,
      isPushPopup: parsedInserted.isPushPopup,
      readCount: 0,
    } as AdminNotificationRow;
  });

export const adminToggleNotification = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z
      .object({
        accessToken: z.string().optional(),
        id: z.string().uuid(),
        isActive: z.boolean(),
      })
      .parse(input),
  )
  .handler(async ({ data }): Promise<{ id: string; is_active: boolean }> => {
    const { db } = await resolveAdminSession(data.accessToken);

    const { error } = await db
      .from("user_notifications")
      .update({ is_active: data.isActive, updated_at: new Date().toISOString() })
      .eq("id", data.id);

    if (error) {
      throw new Error(toErrorMessage(error, "Could not update notification."));
    }
    return { id: data.id, is_active: data.isActive };
  });

export const adminDeleteNotification = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z
      .object({
        accessToken: z.string().optional(),
        id: z.string().uuid(),
      })
      .parse(input),
  )
  .handler(async ({ data }): Promise<{ deleted: true }> => {
    const { db } = await resolveAdminSession(data.accessToken);

    const { error } = await db.from("user_notifications").delete().eq("id", data.id);
    if (error) {
      throw new Error(toErrorMessage(error, "Could not delete notification."));
    }
    return { deleted: true };
  });

export const getMyNotifications = createServerFn({ method: "POST" })
  .inputValidator((input?: { accessToken?: string }) => ({
    accessToken: typeof input?.accessToken === "string" ? input.accessToken : undefined,
  }))
  .handler(async ({ data }): Promise<UserNotificationItem[]> => {
    const { db, userId } = await resolveSessionUser(data?.accessToken);
    const nowIso = new Date().toISOString();

    const [{ data: rows, error }, { data: reads }] = await Promise.all([
      db
        .from("user_notifications")
        .select(
          "id,title,message,category,target_type,app_version,action_url,action_label,expires_at,created_at",
        )
        .eq("is_active", true)
        .or(`target_type.eq.all,target_user_id.eq.${userId}`)
        .order("created_at", { ascending: false })
        .limit(50),
      db
        .from("user_notification_reads")
        .select("notification_id,read_at,dismissed_at")
        .eq("user_id", userId),
    ]);

    if (error) {
      throw new Error(toErrorMessage(error, "Could not load notifications."));
    }

    const readMap = new Map<string, { read_at: string | null; dismissed_at: string | null }>();
    for (const r of reads ?? []) {
      if (r.notification_id) {
        readMap.set(r.notification_id, {
          read_at: r.read_at ?? null,
          dismissed_at: r.dismissed_at ?? null,
        });
      }
    }

    return (rows ?? [])
      .filter((row: any) => !row.expires_at || row.expires_at > nowIso)
      .map((row: any) => {
        const receipt = readMap.get(row.id);
        const parsed = parsePushPopupTitle(row.title);
        return {
          id: row.id,
          title: parsed.title,
          message: row.message,
          category: row.category,
          target_type: row.target_type,
          app_version: row.app_version ?? null,
          action_url: row.action_url ?? null,
          action_label: row.action_label ?? null,
          expires_at: row.expires_at ?? null,
          created_at: row.created_at,
          isRead: Boolean(receipt?.read_at),
          isDismissed: Boolean(receipt?.dismissed_at),
          isPushPopup: parsed.isPushPopup,
        } as UserNotificationItem;
      });
  });

export const markNotificationRead = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z
      .object({
        accessToken: z.string().optional(),
        notificationId: z.string().uuid(),
        dismiss: z.boolean().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const { db, userId } = await resolveSessionUser(data.accessToken);
    const nowIso = new Date().toISOString();

    const payload: Record<string, unknown> = {
      notification_id: data.notificationId,
      user_id: userId,
      read_at: nowIso,
    };
    if (data.dismiss) {
      payload.dismissed_at = nowIso;
    }

    const { error } = await db
      .from("user_notification_reads")
      .upsert(payload, { onConflict: "notification_id,user_id" });

    if (error) {
      throw new Error(toErrorMessage(error, "Could not mark notification as read."));
    }
    return { ok: true };
  });

export const markAllNotificationsRead = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z
      .object({
        accessToken: z.string().optional(),
        notificationIds: z.array(z.string().uuid()).max(100),
      })
      .parse(input),
  )
  .handler(async ({ data }): Promise<{ ok: true }> => {
    if (data.notificationIds.length === 0) return { ok: true };
    const { db, userId } = await resolveSessionUser(data.accessToken);
    const nowIso = new Date().toISOString();

    const rows = data.notificationIds.map((id) => ({
      notification_id: id,
      user_id: userId,
      read_at: nowIso,
      dismissed_at: nowIso,
    }));

    const { error } = await db
      .from("user_notification_reads")
      .upsert(rows, { onConflict: "notification_id,user_id" });

    if (error) {
      throw new Error(toErrorMessage(error, "Could not mark notifications as read."));
    }
    return { ok: true };
  });

export const getPublicPushNotifications = createServerFn({ method: "GET" }).handler(
  async (): Promise<UserNotificationItem[]> => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const db = supabaseAdmin as any;
      const nowIso = new Date().toISOString();
      const { data: rows, error } = await db
        .from("user_notifications")
        .select(
          "id,title,message,category,target_type,app_version,action_url,action_label,expires_at,created_at",
        )
        .eq("is_active", true)
        .eq("target_type", "all")
        .order("created_at", { ascending: false })
        .limit(25);
      if (error || !Array.isArray(rows)) return [];

      return rows
        .filter((row: any) => !row.expires_at || row.expires_at > nowIso)
        .map((row: any) => {
          const parsed = parsePushPopupTitle(row.title);
          return {
            id: row.id,
            title: parsed.title,
            message: row.message,
            category: row.category,
            target_type: row.target_type,
            app_version: row.app_version ?? null,
            action_url: row.action_url ?? null,
            action_label: row.action_label ?? null,
            expires_at: row.expires_at ?? null,
            created_at: row.created_at,
            isRead: false,
            isDismissed: false,
            isPushPopup: parsed.isPushPopup,
          } as UserNotificationItem;
        })
        .filter((item) => item.isPushPopup);
    } catch {
      return [];
    }
  },
);
