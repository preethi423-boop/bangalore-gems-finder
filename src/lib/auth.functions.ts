import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export const resolveLoginEmail = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({ identifier: z.string().trim().min(1).max(200) }).parse(input)
  )
  .handler(async ({ data }) => {
    const raw = data.identifier.trim();
    if (raw.includes("@")) {
      return { email: raw.toLowerCase() };
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const target = raw.toLowerCase();

    // 1. Check profiles.display_name (case-insensitive)
    const { data: profile } = await (supabaseAdmin as any)
      .from("profiles")
      .select("user_id")
      .ilike("display_name", raw)
      .limit(1)
      .maybeSingle();

    if (profile?.user_id) {
      const { data: userRes } = await supabaseAdmin.auth.admin.getUserById(profile.user_id);
      if (userRes?.user?.email) {
        return { email: userRes.user.email.toLowerCase() };
      }
    }

    // 2. Check auth.users by email prefix or user_metadata username/name
    const { data: listRes, error } = await supabaseAdmin.auth.admin.listUsers({ perPage: 1000 });
    if (error) throw new Error("Could not look up username right now. Try signing in with your email.");

    const matched = (listRes?.users ?? []).find((u) => {
      const email = u.email?.toLowerCase() ?? "";
      const prefix = email.split("@")[0] ?? "";
      const meta = (u.user_metadata ?? {}) as Record<string, unknown>;
      const metaUser = typeof meta.username === "string" ? meta.username.trim().toLowerCase() : "";
      const metaName = typeof meta.full_name === "string" ? meta.full_name.trim().toLowerCase() : "";
      const metaShort = typeof meta.name === "string" ? meta.name.trim().toLowerCase() : "";
      return prefix === target || metaUser === target || metaName === target || metaShort === target;
    });

    if (!matched?.email) {
      throw new Error("No account found for that username. Try entering your full email address.");
    }
    return { email: matched.email.toLowerCase() };
  });
