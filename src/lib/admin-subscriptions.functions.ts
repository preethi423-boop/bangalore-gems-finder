import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { tierSchema } from "./payment-rules";

async function assertAdmin(supabase: any, userId: string) {
  const { data, error } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (error) throw error;
  if (data !== true) throw new Error("Admin access required.");
}

export type PaidSubscriberRow = {
  userId: string;
  displayName: string;
  email: string | null;
  latestTier: "monthly" | "yearly" | null;
  latestAmountPaise: number;
  latestPromoCode: string | null;
  latestPaidAt: string | null;
  totalOrders: number;
  subscriptionEndsAt: string | null;
};

export type PromoCodeRow = {
  id: string;
  code: string;
  discount_type: "percent" | "flat";
  discount_value: number;
  applicable_tier: "monthly" | "yearly" | "both";
  valid_until: string | null;
  max_uses: number | null;
  used_count: number;
  active: boolean;
  description: string | null;
  created_at: string;
};

export const listPaidSubscribers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;

    const [{ data: orders, error: ordersErr }, { data: accessRows, error: accessErr }, { data: profiles }] =
      await Promise.all([
        db.from("payment_orders").select("*").eq("status", "paid").order("paid_at", { ascending: false }),
        db.from("subscription_access").select("*").not("subscription_ends_at", "is", null),
        db.from("profiles").select("user_id, display_name"),
      ]);

    if (ordersErr) throw ordersErr;
    if (accessErr) throw accessErr;

    const profileMap = new Map<string, string>();
    for (const p of (profiles ?? []) as Array<{ user_id: string; display_name?: string | null }>) {
      if (p.display_name) profileMap.set(p.user_id, p.display_name);
    }

    const emailMap = new Map<string, string>();
    try {
      const { data: userList } = await supabaseAdmin.auth.admin.listUsers({ perPage: 1000 });
      for (const u of userList?.users ?? []) {
        if (u.email) emailMap.set(u.id, u.email);
      }
    } catch {
      // Fallback to profiles display_name if auth admin listing is unavailable.
    }

    const accessMap = new Map<string, string | null>();
    for (const row of (accessRows ?? []) as Array<{ user_id: string; subscription_ends_at: string | null }>) {
      accessMap.set(row.user_id, row.subscription_ends_at);
    }

    const byUser = new Map<string, PaidSubscriberRow>();
    for (const o of (orders ?? []) as Array<any>) {
      const existing = byUser.get(o.user_id);
      if (!existing) {
        const email = emailMap.get(o.user_id) ?? null;
        const displayName = profileMap.get(o.user_id) ?? email ?? o.user_id.slice(0, 8);
        byUser.set(o.user_id, {
          userId: o.user_id,
          displayName,
          email,
          latestTier: o.tier === "yearly" ? "yearly" : "monthly",
          latestAmountPaise: Number(o.amount_paise) || 0,
          latestPromoCode: o.promo_code ?? null,
          latestPaidAt: o.paid_at ?? o.created_at ?? null,
          totalOrders: 1,
          subscriptionEndsAt: accessMap.get(o.user_id) ?? o.access_until ?? null,
        });
      } else {
        existing.totalOrders += 1;
      }
    }

    for (const [uid, endsAt] of accessMap.entries()) {
      if (!byUser.has(uid) && endsAt) {
        const email = emailMap.get(uid) ?? null;
        const displayName = profileMap.get(uid) ?? email ?? uid.slice(0, 8);
        byUser.set(uid, {
          userId: uid,
          displayName,
          email,
          latestTier: null,
          latestAmountPaise: 0,
          latestPromoCode: null,
          latestPaidAt: null,
          totalOrders: 0,
          subscriptionEndsAt: endsAt,
        });
      }
    }

    return Array.from(byUser.values()).sort((a, b) => {
      const aTime = a.subscriptionEndsAt ? Date.parse(a.subscriptionEndsAt) : 0;
      const bTime = b.subscriptionEndsAt ? Date.parse(b.subscriptionEndsAt) : 0;
      return bTime - aTime;
    });
  });

export const updateSubscriberValidity = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({
      userId: z.string().uuid(),
      subscriptionEndsAt: z.string().datetime().nullable(),
    }).parse(input)
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;

    const { data: existing, error: fetchErr } = await db
      .from("subscription_access")
      .select("user_id")
      .eq("user_id", data.userId)
      .maybeSingle();
    if (fetchErr) throw fetchErr;

    if (existing) {
      const { error } = await db
        .from("subscription_access")
        .update({ subscription_ends_at: data.subscriptionEndsAt })
        .eq("user_id", data.userId);
      if (error) throw error;
    } else {
      const now = Date.now();
      const { error } = await db.from("subscription_access").insert({
        user_id: data.userId,
        trial_started_at: new Date(now - 2000).toISOString(),
        trial_ends_at: new Date(now - 1000).toISOString(),
        trial_started_explicitly: false,
        subscription_ends_at: data.subscriptionEndsAt,
      });
      if (error) throw error;
    }

    return { ok: true, userId: data.userId, subscriptionEndsAt: data.subscriptionEndsAt };
  });

export const listPromoCodes = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await (supabaseAdmin as any)
      .from("promo_codes")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) throw error;
    return (data ?? []) as PromoCodeRow[];
  });

export const createPromoCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({
      code: z.string().trim().min(3).max(32),
      discountType: z.enum(["percent", "flat"]),
      discountValue: z.number().positive(),
      applicableTier: z.enum(["monthly", "yearly", "both"]),
      validUntil: z.string().datetime().nullable().optional(),
      maxUses: z.number().int().positive().nullable().optional(),
      description: z.string().trim().max(120).nullable().optional(),
    }).parse(input)
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const normalized = data.code.toUpperCase().replace(/\s+/g, "");
    if (data.discountType === "percent" && data.discountValue > 99) {
      throw new Error("Percentage discount must be between 1% and 99%.");
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: created, error } = await (supabaseAdmin as any)
      .from("promo_codes")
      .insert({
        code: normalized,
        discount_type: data.discountType,
        discount_value: data.discountValue,
        applicable_tier: data.applicableTier,
        valid_until: data.validUntil ?? null,
        max_uses: data.maxUses ?? null,
        description: data.description || null,
        created_by: context.userId,
        active: true,
      })
      .select("*")
      .single();
    if (error) {
      if (error.code === "23505") throw new Error(`Promo code "${normalized}" already exists.`);
      throw error;
    }
    return created as PromoCodeRow;
  });

export const togglePromoCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid(), active: z.boolean() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await (supabaseAdmin as any)
      .from("promo_codes")
      .update({ active: data.active })
      .eq("id", data.id);
    if (error) throw error;
    return { ok: true };
  });

export const deletePromoCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await (supabaseAdmin as any)
      .from("promo_codes")
      .delete()
      .eq("id", data.id);
    if (error) throw error;
    return { ok: true };
  });

export const validatePromoCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({
      code: z.string().trim().min(1).max(32),
      tier: tierSchema.optional(),
    }).parse(input)
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const normalized = data.code.trim().toUpperCase();

    const [{ data: promo, error: promoErr }, { data: settings, error: settingsErr }] = await Promise.all([
      db.from("promo_codes").select("*").eq("code", normalized).maybeSingle(),
      db.from("subscription_settings").select("monthly_price, yearly_price").eq("id", true).maybeSingle(),
    ]);
    if (promoErr) throw promoErr;
    if (settingsErr) throw settingsErr;

    if (!promo) throw new Error(`Promo code "${normalized}" is not valid.`);
    if (!promo.active) throw new Error(`Promo code "${normalized}" is currently inactive.`);
    if (promo.valid_until && Date.parse(promo.valid_until) <= Date.now()) {
      throw new Error(`Promo code "${normalized}" has expired.`);
    }
    if (promo.max_uses != null && promo.used_count >= promo.max_uses) {
      throw new Error(`Promo code "${normalized}" has reached its usage limit.`);
    }
    if (data.tier && promo.applicable_tier !== "both" && promo.applicable_tier !== data.tier) {
      const target = promo.applicable_tier === "yearly" ? "Yearly" : "Monthly";
      throw new Error(`"${normalized}" only applies to the ${target} plan.`);
    }

    const computePrice = (base: number | null | undefined, tier: "monthly" | "yearly") => {
      if (base == null || base <= 0) return null;
      if (promo.applicable_tier !== "both" && promo.applicable_tier !== tier) {
        return { base, discount: 0, final: base, applies: false };
      }
      const basePaise = Math.round(base * 100);
      const rawDiscountPaise =
        promo.discount_type === "percent"
          ? Math.round((basePaise * Number(promo.discount_value)) / 100)
          : Math.round(Number(promo.discount_value) * 100);
      const maxDiscountPaise = Math.max(0, basePaise - 100);
      const discountPaise = Math.min(rawDiscountPaise, maxDiscountPaise);
      return {
        base,
        discount: discountPaise / 100,
        final: (basePaise - discountPaise) / 100,
        applies: true,
      };
    };

    return {
      code: promo.code as string,
      discountType: promo.discount_type as "percent" | "flat",
      discountValue: Number(promo.discount_value),
      applicableTier: promo.applicable_tier as "monthly" | "yearly" | "both",
      description: (promo.description ?? null) as string | null,
      monthly: computePrice(settings?.monthly_price, "monthly"),
      yearly: computePrice(settings?.yearly_price, "yearly"),
    };
  });

export type FeaturedPromoSummary = {
  code: string;
  discountType: "percent" | "flat";
  discountValue: number;
  applicableTier: "monthly" | "yearly" | "both";
  description: string | null;
};

export const getFeaturedPromoCode = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const { data, error } = await db
      .from("promo_codes")
      .select("code, discount_type, discount_value, applicable_tier, valid_until, max_uses, used_count, active, description, created_at")
      .eq("active", true)
      .order("created_at", { ascending: false })
      .limit(10);
    if (error || !data?.length) return null;

    const now = Date.now();
    const valid = (data as Array<any>).find((promo) => {
      if (promo.valid_until && Date.parse(promo.valid_until) <= now) return false;
      if (promo.max_uses != null && promo.used_count >= promo.max_uses) return false;
      return true;
    });
    if (!valid) return null;

    return {
      code: String(valid.code),
      discountType: valid.discount_type === "flat" ? "flat" : "percent",
      discountValue: Number(valid.discount_value),
      applicableTier:
        valid.applicable_tier === "monthly" || valid.applicable_tier === "yearly"
          ? valid.applicable_tier
          : "both",
      description: valid.description ? String(valid.description) : null,
    } satisfies FeaturedPromoSummary;
  } catch {
    return null;
  }
});
