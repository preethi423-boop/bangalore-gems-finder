import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw, CreditCard, Tag, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { getActiveSubscription, cancelSubscription } from "@/lib/payments.functions";
import { startPayment, checkPayment, paymentAvailability } from "@/lib/payments.functions";
import { validatePromoCode } from "@/lib/admin-subscriptions.functions";
import { openRazorpay } from "@/lib/razorpay-checkout";
import type { PaymentTier } from "@/lib/payment-rules";
import { SubscriptionPlans } from "./SubscriptionPlans";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

type AppliedPromo = {
  code: string;
  discountType: "percent" | "flat";
  discountValue: number;
  applicableTier: "monthly" | "yearly" | "both";
  description: string | null;
  monthly: { base: number; discount: number; final: number; applies: boolean } | null;
  yearly: { base: number; discount: number; final: number; applies: boolean } | null;
};

export function SubscriptionPayments({ userId, monthly, yearly }: { userId?: string; monthly?: number | null; yearly?: number | null }) {
  const create = useServerFn(startPayment);
  const verify = useServerFn(checkPayment);
  const fetchActiveSub = useServerFn(getActiveSubscription);
  const cancelSubFn = useServerFn(cancelSubscription);
  const availability = useServerFn(paymentAvailability);
  const validatePromoFn = useServerFn(validatePromoCode);
  const client = useQueryClient();
  const navigate = useNavigate();
  const [message, setMessage] = useState("");
  const [failure, setFailure] = useState("");
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [promoInput, setPromoInput] = useState("");
  const [appliedPromo, setAppliedPromo] = useState<AppliedPromo | null>(null);
  const [promoError, setPromoError] = useState("");

  const activeSub = useQuery({ queryKey: ["active-subscription", userId], enabled: Boolean(userId), queryFn: () => fetchActiveSub() });
  const cancel = useMutation({
    mutationFn: (subscriptionId: string) => cancelSubFn({ data: { subscriptionId } }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["active-subscription"] });
      await client.invalidateQueries({ queryKey: ["subscription-access"] });
      setMessage("Auto-renewal has been cancelled. You will not be charged again.");
    },
    onError: error => setFailure(error.message),
  });
  const live = useQuery({ queryKey: ["payment-availability"], queryFn: () => availability() });
  const history = useQuery({
    queryKey: ["payment-orders", userId], enabled: Boolean(userId), refetchOnWindowFocus: true,
    queryFn: async () => {
      if (!userId) return [];
      const { data, error } = await supabase.from("payment_orders").select("*").eq("user_id", userId).order("created_at", { ascending: false }).limit(10);
      if (error) throw error;
      for (const order of data.filter(item => item.status === "pending" && item.razorpay_order_id)) {
        try {
          const result = await verify({ data: { id: order.id } });
          if (result.paid) await client.invalidateQueries({ queryKey: ["subscription-access"] });
        } catch { /* The pending row and Check payment action remain visible. */ }
      }
      const refreshed = await supabase.from("payment_orders").select("*").eq("user_id", userId).order("created_at", { ascending: false }).limit(10);
      if (refreshed.error) throw refreshed.error;
      return refreshed.data;
    },
  });
  const applyPromo = useMutation({
    mutationFn: async () => {
      const code = promoInput.trim().toUpperCase();
      if (!code) throw new Error("Enter a promo code first.");
      return validatePromoFn({ data: { code } });
    },
    onSuccess: (result) => {
      setPromoError("");
      setAppliedPromo(result);
      setPromoInput(result.code);
    },
    onError: (error) => {
      setAppliedPromo(null);
      setPromoError(error.message);
    },
  });
  const confirm = useMutation({
    mutationFn: (id: string) => verify({ data: { id } }),
    onSuccess: async result => {
      await client.invalidateQueries({ queryKey: ["payment-orders"] });
      await client.invalidateQueries({ queryKey: ["subscription-access"] });
      if (result.paid) {
        setMessage(`Payment verified. Access expires ${result.expiresAt ? new Date(result.expiresAt).toLocaleString("en-IN") : "on your account's updated expiry date"}.`);
        await navigate({ to: "/" });
      } else setMessage("Payment has not been confirmed yet. Your access has not changed; check again after paying in Razorpay.");
    },
    onError: error => setFailure(error.message),
  });
  const purchase = useMutation({
    mutationFn: async (tier: PaymentTier) => {
      setFailure(""); setMessage("");
      const promoCode =
        appliedPromo && (appliedPromo.applicableTier === "both" || appliedPromo.applicableTier === tier)
          ? appliedPromo.code
          : undefined;
      const order = await create({ data: { tier, ...(promoCode ? { promoCode } : {}) } });
      if (!order.rzpOrderId && !order.rzpSubscriptionId) throw new Error("Could not prepare your payment.");
      await client.invalidateQueries({ queryKey: ["payment-orders"] });
      setCheckoutOpen(true);
      const finish = () => { setCheckoutOpen(false); confirm.mutate(order.orderId); };
      try {
        const options = order.rzpSubscriptionId?.startsWith("sub_")
          ? { key: order.keyId, subscription_id: order.rzpSubscriptionId, name: "Namma Spot", description: `${tier === "monthly" ? "Monthly" : "Yearly"} auto-renewing subscription · cancel anytime`, handler: finish, modal: { ondismiss: finish } }
          : { key: order.keyId, order_id: order.rzpOrderId, amount: order.amount, currency: order.currency, name: "Namma Spot", description: `${tier === "monthly" ? "One month" : "One year"} of access · no auto-renewal`, handler: finish, modal: { ondismiss: finish } };
        await openRazorpay(options, setFailure);
      } catch (error) { setCheckoutOpen(false); throw error; }
    },
    onError: error => { setFailure(error.message); void client.invalidateQueries({ queryKey: ["payment-orders"] }); },
  });

  const promoLabel = appliedPromo
    ? appliedPromo.discountType === "percent"
      ? `${appliedPromo.code} · ${appliedPromo.discountValue}% OFF`
      : `${appliedPromo.code} · ₹${appliedPromo.discountValue} OFF`
    : null;

  return (
    <section aria-label="Subscription payments" className="space-y-4">
      {userId ? (
        <div className="rounded-lg border border-border bg-card p-4 space-y-2.5">
          <div className="flex items-center gap-1.5 text-sm font-medium">
            <Tag className="size-4 text-primary" />
            <span>Have a promo code?</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <Input
              value={promoInput}
              onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
              placeholder="Enter promo code"
              maxLength={32}
              className="flex-1 min-w-[160px] font-mono uppercase"
              disabled={applyPromo.isPending}
            />
            <Button
              type="button"
              variant="secondary"
              disabled={applyPromo.isPending || !promoInput.trim()}
              onClick={() => applyPromo.mutate()}
            >
              {applyPromo.isPending ? "Checking..." : "Apply"}
            </Button>
            {appliedPromo ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Remove promo code"
                onClick={() => {
                  setAppliedPromo(null);
                  setPromoInput("");
                  setPromoError("");
                }}
              >
                <X className="size-4" />
              </Button>
            ) : null}
          </div>
          {promoError ? <p role="alert" className="text-xs text-destructive">{promoError}</p> : null}
          {appliedPromo ? (
            <p role="status" className="text-xs text-primary">
              Promo <span className="font-mono font-semibold">{appliedPromo.code}</span> applied (
              {appliedPromo.discountType === "percent"
                ? `${appliedPromo.discountValue}% off`
                : `₹${appliedPromo.discountValue} off`}
              {" · "}
              {appliedPromo.applicableTier === "both"
                ? "Monthly & Yearly"
                : appliedPromo.applicableTier === "yearly"
                  ? "Yearly only"
                  : "Monthly only"}
              ).
            </p>
          ) : null}
        </div>
      ) : null}

      <SubscriptionPlans
        monthly={monthly}
        yearly={yearly}
        discountedMonthly={appliedPromo?.monthly?.applies ? appliedPromo.monthly.final : null}
        discountedYearly={appliedPromo?.yearly?.applies ? appliedPromo.yearly.final : null}
        promoLabel={promoLabel}
        busy={purchase.isPending || checkoutOpen || confirm.isPending || live.isPending}
        unavailable={live.isError || live.data?.live === false}
        onPurchase={tier => userId ? purchase.mutate(tier) : void navigate({ to: "/auth", search: { returnTo: "/subscription" } })}
      />
      {!userId ? <Button asChild variant="outline"><Link to="/auth" search={{ returnTo: "/subscription" }}>Sign in to pay</Link></Button> : null}
      <p className="text-xs text-muted-foreground">Subscriptions auto-renew monthly or yearly via Razorpay. You can cancel auto-renewal anytime from this page.</p>
      {activeSub.data ? (activeSub.data.status === "active" || activeSub.data.status === "authenticated") && !activeSub.data.endedAt ? (
        <div className="rounded-lg border border-border bg-card p-4 text-sm flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <p className="font-medium text-foreground">Active {activeSub.data.tier === "yearly" ? "Yearly" : "Monthly"} plan</p>
            {activeSub.data.currentEnd ? <p className="text-xs text-muted-foreground">Next renewal: {new Date(activeSub.data.currentEnd).toLocaleDateString("en-IN")}</p> : null}
          </div>
          <Button variant="outline" size="sm" disabled={cancel.isPending} onClick={() => { setFailure(""); cancel.mutate(activeSub.data!.subscriptionId); }}>Cancel auto-renewal</Button>
        </div>
      ) : activeSub.data.status === "cancelled" || activeSub.data.endedAt ? (
        <div className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">Auto-renewal cancelled — you will not be charged again.</div>
      ) : null : null}
      {failure ? <p role="alert" className="text-sm text-destructive">{failure}</p> : null}
      {message ? <p role="status" className="text-sm text-muted-foreground">{message}</p> : null}
      {history.isError ? <p role="alert" className="text-sm text-destructive">Could not load your payments. <Button variant="link" onClick={() => history.refetch()}>Retry</Button></p> : null}
      {history.data?.length ? <div className="border-t border-border pt-5"><h2 className="flex items-center gap-2 text-sm font-semibold"><CreditCard className="size-4" /> Your payments</h2><ul className="mt-3 divide-y divide-border">{history.data.map(order => <li key={order.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"><div><p className="font-medium">{order.tier === "monthly" ? "Monthly" : "Yearly"} · ₹{(order.amount_paise / 100).toFixed(2)}</p><p className="mt-1 text-xs text-muted-foreground">{order.status === "paid" ? `Verified · expires ${order.access_until ? new Date(order.access_until).toLocaleString("en-IN") : "-"}` : "Awaiting payment confirmation"}</p></div>{order.status === "pending" ? <Button variant="outline" size="sm" disabled={confirm.isPending || checkoutOpen} onClick={() => { setFailure(""); confirm.mutate(order.id); }}><RefreshCw className="size-4" /> Check payment</Button> : null}</li>)}</ul></div> : null}
    </section>
  );
}
