import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { tierSchema } from "./payment-rules";

export const startPayment = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({
      tier: tierSchema,
      promoCode: z.string().trim().max(32).optional(),
    }).parse(input)
  )
  .handler(async ({ data, context }) => {
    const { razorpayConfig } = await import("./razorpay.server");
    if (!razorpayConfig().live) throw new Error("Live payments are not available yet.");

    const normalizedCode = data.promoCode?.trim().toUpperCase() || "";
    let order: any;

    if (normalizedCode) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const db = supabaseAdmin as any;
      const [{ data: promo, error: promoErr }, { data: settings, error: settingsErr }] = await Promise.all([
        db.from("promo_codes").select("*").eq("code", normalizedCode).maybeSingle(),
        db.from("subscription_settings").select("monthly_price, yearly_price").eq("id", true).maybeSingle(),
      ]);
      if (promoErr) throw promoErr;
      if (settingsErr) throw settingsErr;
      if (!promo || !promo.active) throw new Error(`Promo code "${normalizedCode}" is not active.`);
      if (promo.valid_until && Date.parse(promo.valid_until) <= Date.now()) {
        throw new Error(`Promo code "${normalizedCode}" has expired.`);
      }
      if (promo.max_uses != null && promo.used_count >= promo.max_uses) {
        throw new Error(`Promo code "${normalizedCode}" has reached its usage limit.`);
      }
      if (promo.applicable_tier !== "both" && promo.applicable_tier !== data.tier) {
        throw new Error(`Promo code "${normalizedCode}" does not apply to the ${data.tier} plan.`);
      }
      const price = data.tier === "monthly" ? settings?.monthly_price : settings?.yearly_price;
      if (price == null || Math.round(price * 100) < 100) {
        throw new Error("This plan price is not available for payment.");
      }
      const basePaise = Math.round(Number(price) * 100);
      const rawDiscount =
        promo.discount_type === "percent"
          ? Math.round((basePaise * Number(promo.discount_value)) / 100)
          : Math.round(Number(promo.discount_value) * 100);
      const discountPaise = Math.min(rawDiscount, Math.max(0, basePaise - 100));
      const finalPaise = Math.max(100, basePaise - discountPaise);

      const { data: existingPending, error: findErr } = await db
        .from("payment_orders")
        .select("*")
        .eq("user_id", context.userId)
        .eq("tier", data.tier)
        .eq("mode", "live")
        .eq("amount_paise", finalPaise)
        .eq("status", "pending")
        .maybeSingle();
      if (findErr) throw findErr;

      if (existingPending) {
        const { data: updated, error: updErr } = await db
          .from("payment_orders")
          .update({ promo_code: promo.code, discount_paise: discountPaise })
          .eq("id", existingPending.id)
          .select("*")
          .single();
        if (updErr) throw updErr;
        order = updated;
      } else {
        const { data: inserted, error: insErr } = await db
          .from("payment_orders")
          .insert({
            user_id: context.userId,
            tier: data.tier,
            mode: "live",
            amount_paise: finalPaise,
            promo_code: promo.code,
            discount_paise: discountPaise,
          })
          .select("*")
          .single();
        if (insErr) throw insErr;
        order = inserted;
      }
    } else {
      const { data: rpcOrder, error } = await context.supabase.rpc("reserve_payment_order", {
        _tier: data.tier,
        _mode: "live",
      });
      if (error) throw error;
      order = rpcOrder;
    }

    if (!order || order.user_id !== context.userId) throw new Error("Could not prepare your payment.");
    const { preparePayment } = await import("./payments.server");
    return preparePayment(order);
  });

export const checkPayment = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: order, error } = await context.supabase.from("payment_orders").select("*").eq("id", data.id).eq("user_id", context.userId).maybeSingle();
    if (error) throw error;
    if (!order) throw new Error("Payment not found for your account.");
    const { confirmPayment, preparePayment } = await import("./payments.server");
    if (!order.razorpay_order_id) {
      await preparePayment(order);
      const { data: refreshed, error: refreshError } = await context.supabase.from("payment_orders").select("*").eq("id", data.id).single();
      if (refreshError) throw refreshError;
      return confirmPayment(refreshed);
    }
    return confirmPayment(order);
  });

export const closePendingPayment = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: order, error } = await context.supabase
      .from("payment_orders")
      .select("*")
      .eq("id", data.id)
      .eq("user_id", context.userId)
      .maybeSingle();
    if (error) throw error;
    if (!order) throw new Error("Payment not found for your account.");
    const { closePendingPaymentOrder } = await import("./payments.server");
    return closePendingPaymentOrder(order);
  });

export const paymentAvailability = createServerFn({ method: "GET" }).handler(async () => {
  const key = process.env['RAZORPAY_KEY_ID'];
  return { live: Boolean(process.env['RAZORPAY_KEY_SECRET'] && key?.startsWith("rzp_live_")) };
});
export const getActiveSubscription = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data: row, error } = await context.supabase.from("payment_orders").select("*").eq("user_id", context.userId).eq("status", "paid").like("razorpay_order_id", "sub_%").order("paid_at", { ascending: false }).limit(1).maybeSingle();
  if (error) throw error;
  if (!row?.razorpay_order_id) return null;
  const { getSubscriptionStatus } = await import("./payments.server");
  const status = await getSubscriptionStatus(row.razorpay_order_id);
  return { ...status, tier: row.tier };
});
export const cancelSubscription = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => z.object({ subscriptionId: z.string().regex(/^sub_[A-Za-z0-9]+$/) }).parse(input)).handler(async ({ data, context }) => {
  const { data: row, error } = await context.supabase.from("payment_orders").select("*").eq("user_id", context.userId).eq("razorpay_order_id", data.subscriptionId).maybeSingle();
  if (error) throw error;
  if (!row) throw new Error("Subscription not found for your account.");
  const { cancelRazorpaySubscription } = await import("./payments.server");
  return cancelRazorpaySubscription(data.subscriptionId);
});
