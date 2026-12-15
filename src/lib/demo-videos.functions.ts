import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";

export interface DemoVideoRow {
  id: string;
  title: string;
  youtube_url: string;
  description: string;
  is_confirmed: boolean;
  sort_order: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface PublicDemoVideo {
  id: string;
  title: string;
  youtube_url: string;
  description: string;
  sort_order: number;
  created_at: string;
}

function toErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message;
  if (err && typeof err === "object" && "message" in err && typeof (err as any).message === "string") {
    return (err as any).message;
  }
  return fallback;
}

export function extractYouTubeVideoId(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.replace(/^www\./, "").toLowerCase();

    if (host === "youtu.be") {
      const id = parsed.pathname.split("/").filter(Boolean)[0];
      return id && /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }

    if (host === "youtube.com" || host === "m.youtube.com" || host === "youtube-nocookie.com") {
      const vParam = parsed.searchParams.get("v");
      if (vParam && /^[a-zA-Z0-9_-]{11}$/.test(vParam)) return vParam;

      const segments = parsed.pathname.split("/").filter(Boolean);
      if (
        segments.length >= 2 &&
        (segments[0] === "shorts" || segments[0] === "embed" || segments[0] === "live") &&
        /^[a-zA-Z0-9_-]{11}$/.test(segments[1])
      ) {
        return segments[1];
      }
    }
    return null;
  } catch {
    return null;
  }
}

export function normalizeYouTubeUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error("Please enter a YouTube video link.");
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Please enter a valid URL starting with https://");
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("YouTube link must start with https:// or http://");
  }

  const host = parsed.hostname.replace(/^www\./, "").toLowerCase();
  const allowedHosts = new Set(["youtube.com", "m.youtube.com", "youtu.be", "youtube-nocookie.com"]);
  if (!allowedHosts.has(host)) {
    throw new Error("Please enter a valid YouTube link (youtube.com or youtu.be).");
  }

  return parsed.toString();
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

export const listPublicDemoVideos = createServerFn({ method: "GET" }).handler(async () => {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as any;

  const { data, error } = await db
    .from("demo_videos")
    .select("id,title,youtube_url,description,sort_order,created_at")
    .eq("is_confirmed", true)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(toErrorMessage(error, "Could not load demo videos."));
  }

  return (data ?? []) as PublicDemoVideo[];
});

export const adminListDemoVideos = createServerFn({ method: "POST" })
  .inputValidator(
    z.object({
      accessToken: z.string().min(1).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const { db } = await resolveAdminSession(data.accessToken);

    const { data: rows, error } = await db
      .from("demo_videos")
      .select("id,title,youtube_url,description,is_confirmed,sort_order,created_by,created_at,updated_at")
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: false });

    if (error) {
      throw new Error(toErrorMessage(error, "Could not load demo videos."));
    }

    return (rows ?? []) as DemoVideoRow[];
  });

export const adminCreateDemoVideo = createServerFn({ method: "POST" })
  .inputValidator(
    z.object({
      accessToken: z.string().min(1).optional(),
      title: z.string().max(140).optional(),
      youtube_url: z.string().min(1, "YouTube video link is required"),
      description: z.string().min(1, "Video description is required").max(2000),
      is_confirmed: z.boolean().default(true),
      sort_order: z.number().int().min(0).max(9999).default(0),
    }),
  )
  .handler(async ({ data }) => {
    const { db, userId } = await resolveAdminSession(data.accessToken);
    const normalizedUrl = normalizeYouTubeUrl(data.youtube_url);

    const { data: created, error } = await db
      .from("demo_videos")
      .insert({
        title: (data.title ?? "").trim(),
        youtube_url: normalizedUrl,
        description: data.description.trim(),
        is_confirmed: data.is_confirmed,
        sort_order: data.sort_order,
        created_by: userId,
      })
      .select("id,title,youtube_url,description,is_confirmed,sort_order,created_by,created_at,updated_at")
      .single();

    if (error) {
      throw new Error(toErrorMessage(error, "Could not save demo video."));
    }

    return created as DemoVideoRow;
  });

export const adminUpdateDemoVideo = createServerFn({ method: "POST" })
  .inputValidator(
    z.object({
      accessToken: z.string().min(1).optional(),
      id: z.string().uuid(),
      title: z.string().max(140).optional(),
      youtube_url: z.string().min(1, "YouTube video link is required"),
      description: z.string().min(1, "Video description is required").max(2000),
      is_confirmed: z.boolean(),
      sort_order: z.number().int().min(0).max(9999).default(0),
    }),
  )
  .handler(async ({ data }) => {
    const { db } = await resolveAdminSession(data.accessToken);
    const normalizedUrl = normalizeYouTubeUrl(data.youtube_url);

    const { data: updated, error } = await db
      .from("demo_videos")
      .update({
        title: (data.title ?? "").trim(),
        youtube_url: normalizedUrl,
        description: data.description.trim(),
        is_confirmed: data.is_confirmed,
        sort_order: data.sort_order,
      })
      .eq("id", data.id)
      .select("id,title,youtube_url,description,is_confirmed,sort_order,created_by,created_at,updated_at")
      .single();

    if (error) {
      throw new Error(toErrorMessage(error, "Could not update demo video."));
    }

    return updated as DemoVideoRow;
  });

export const adminToggleDemoVideo = createServerFn({ method: "POST" })
  .inputValidator(
    z.object({
      accessToken: z.string().min(1).optional(),
      id: z.string().uuid(),
      is_confirmed: z.boolean(),
    }),
  )
  .handler(async ({ data }) => {
    const { db } = await resolveAdminSession(data.accessToken);

    const { error } = await db
      .from("demo_videos")
      .update({ is_confirmed: data.is_confirmed })
      .eq("id", data.id);

    if (error) {
      throw new Error(toErrorMessage(error, "Could not update video confirmation status."));
    }

    return { ok: true };
  });

export const adminDeleteDemoVideo = createServerFn({ method: "POST" })
  .inputValidator(
    z.object({
      accessToken: z.string().min(1).optional(),
      id: z.string().uuid(),
    }),
  )
  .handler(async ({ data }) => {
    const { db } = await resolveAdminSession(data.accessToken);

    const { error } = await db.from("demo_videos").delete().eq("id", data.id);

    if (error) {
      throw new Error(toErrorMessage(error, "Could not delete demo video."));
    }

    return { ok: true };
  });
