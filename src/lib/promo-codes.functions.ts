import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { tierSchema } from "./payment-rules";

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
      .select(
        "code, discount_type, discount_value, applicable_tier, valid_until, max_uses, used_count, active, description, created_at",
      )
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

export const validatePromoCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        code: z.string().trim().min(1).max(32),
        tier: tierSchema.optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const normalized = data.code.trim().toUpperCase();

    const [{ data: promo, error: promoErr }, { data: settings, error: settingsErr }] =
      await Promise.all([
        db.from("promo_codes").select("*").eq("code", normalized).maybeSingle(),
        db
          .from("subscription_settings")
          .select("monthly_price, yearly_price")
          .eq("id", true)
          .maybeSingle(),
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
