import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  ChevronRight,
  CreditCard,
  Gift,
  Headphones,
  Info,
  Lock,
  RefreshCw,
  ShieldCheck,
  Tag,
  X,
  XCircle,
  Zap,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  cancelSubscription,
  checkPayment,
  closePendingPayment,
  getActiveSubscription,
  paymentAvailability,
  startPayment,
} from "@/lib/payments.functions";
import { getFeaturedPromoCode, validatePromoCode } from "@/lib/promo-codes.functions";
import { openRazorpay } from "@/lib/razorpay-checkout";
import { canClosePendingPayment, type PaymentTier } from "@/lib/payment-rules";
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

export function SubscriptionPayments({
  userId,
  monthly,
  yearly,
}: {
  userId?: string;
  monthly?: number | null;
  yearly?: number | null;
}) {
  const create = useServerFn(startPayment);
  const verify = useServerFn(checkPayment);
  const closePendingFn = useServerFn(closePendingPayment);
  const fetchActiveSub = useServerFn(getActiveSubscription);
  const cancelSubFn = useServerFn(cancelSubscription);
  const availability = useServerFn(paymentAvailability);
  const validatePromoFn = useServerFn(validatePromoCode);
  const fetchFeaturedPromo = useServerFn(getFeaturedPromoCode);
  const client = useQueryClient();
  const navigate = useNavigate();

  const [selectedTier, setSelectedTier] = useState<PaymentTier>("monthly");
  const [message, setMessage] = useState("");
  const [failure, setFailure] = useState("");
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [promoInput, setPromoInput] = useState("");
  const [appliedPromo, setAppliedPromo] = useState<AppliedPromo | null>(null);
  const [promoError, setPromoError] = useState("");
  const [showManualPromo, setShowManualPromo] = useState(false);
  const [confirmCloseId, setConfirmCloseId] = useState<string | null>(null);

  const featuredPromo = useQuery({
    queryKey: ["featured-promo-code"],
    queryFn: () => fetchFeaturedPromo(),
    staleTime: 60_000,
  });

  const activeSub = useQuery({
    queryKey: ["active-subscription", userId],
    enabled: Boolean(userId),
    queryFn: () => fetchActiveSub(),
  });

  const cancel = useMutation({
    mutationFn: (subscriptionId: string) => cancelSubFn({ data: { subscriptionId } }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["active-subscription"] });
      await client.invalidateQueries({ queryKey: ["subscription-access"] });
      setMessage("Auto-renewal has been cancelled. You will not be charged again.");
    },
    onError: (error) => setFailure(error.message),
  });

  const live = useQuery({ queryKey: ["payment-availability"], queryFn: () => availability() });

  const history = useQuery({
    queryKey: ["payment-orders", userId],
    enabled: Boolean(userId),
    refetchOnWindowFocus: true,
    queryFn: async () => {
      if (!userId) return [];
      const { data, error } = await supabase
        .from("payment_orders")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(10);
      if (error) throw error;
      for (const order of data.filter((item) => item.status === "pending" && item.razorpay_order_id)) {
        try {
          const result = await verify({ data: { id: order.id } });
          if (result.paid) await client.invalidateQueries({ queryKey: ["subscription-access"] });
        } catch {
          /* The pending row and Check payment action remain visible. */
        }
      }
      const refreshed = await supabase
        .from("payment_orders")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(10);
      if (refreshed.error) throw refreshed.error;
      return refreshed.data;
    },
  });

  const applyPromo = useMutation({
    mutationFn: async (overrideCode?: string) => {
      const code = (overrideCode ?? promoInput).trim().toUpperCase();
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
    onSuccess: async (result) => {
      await client.invalidateQueries({ queryKey: ["payment-orders"] });
      await client.invalidateQueries({ queryKey: ["subscription-access"] });
      if (result.paid) {
        setMessage(
          `Payment verified. Access expires ${
            result.expiresAt
              ? new Date(result.expiresAt).toLocaleString("en-IN")
              : "on your account's updated expiry date"
          }.`,
        );
        await navigate({ to: "/" });
      } else {
        setMessage(
          "Payment has not been confirmed yet. Your access has not changed; check again after paying in Razorpay.",
        );
      }
    },
    onError: (error) => setFailure(error.message),
  });

  const closePending = useMutation({
    mutationFn: (id: string) => closePendingFn({ data: { id } }),
    onSuccess: async (result) => {
      setConfirmCloseId(null);
      await client.invalidateQueries({ queryKey: ["payment-orders"] });
      await client.invalidateQueries({ queryKey: ["subscription-access"] });
      setFailure("");
      if (result.paid) {
        setMessage(
          `Payment verified. Access expires ${
            result.expiresAt
              ? new Date(result.expiresAt).toLocaleString("en-IN")
              : "on your account's updated expiry date"
          }.`,
        );
        await navigate({ to: "/" });
      } else {
        setMessage("Pending payment has been closed.");
      }
    },
    onError: (error) => {
      setConfirmCloseId(null);
      setFailure(error.message);
    },
  });

  const purchase = useMutation({
    mutationFn: async (tier: PaymentTier) => {
      setFailure("");
      setMessage("");
      const promoCode =
        appliedPromo && (appliedPromo.applicableTier === "both" || appliedPromo.applicableTier === tier)
          ? appliedPromo.code
          : undefined;
      const order = await create({ data: { tier, ...(promoCode ? { promoCode } : {}) } });
      if (!order.rzpOrderId && !order.rzpSubscriptionId) {
        throw new Error("Could not prepare your payment.");
      }
      await client.invalidateQueries({ queryKey: ["payment-orders"] });
      setCheckoutOpen(true);
      const finish = () => {
        setCheckoutOpen(false);
        confirm.mutate(order.orderId);
      };
      try {
        const options = order.rzpSubscriptionId?.startsWith("sub_")
          ? {
              key: order.keyId,
              subscription_id: order.rzpSubscriptionId,
              name: "Namma Spot",
              description: `${tier === "monthly" ? "Monthly" : "Yearly"} auto-renewing subscription · cancel anytime`,
              handler: finish,
              modal: { ondismiss: finish },
            }
          : {
              key: order.keyId,
              order_id: order.rzpOrderId,
              amount: order.amount,
              currency: order.currency,
              name: "Namma Spot",
              description: `${tier === "monthly" ? "One month" : "One year"} of access · no auto-renewal`,
              handler: finish,
              modal: { ondismiss: finish },
            };
        await openRazorpay(options, setFailure);
      } catch (error) {
        setCheckoutOpen(false);
        throw error;
      }
    },
    onError: (error) => {
      setFailure(error.message);
      void client.invalidateQueries({ queryKey: ["payment-orders"] });
    },
  });

  const handlePurchase = (tier: PaymentTier) => {
    if (!userId) {
      void navigate({ to: "/auth", search: { returnTo: "/subscription" } });
      return;
    }
    purchase.mutate(tier);
  };

  const promoLabel = appliedPromo
    ? appliedPromo.discountType === "percent"
      ? `${appliedPromo.discountValue}% OFF`
      : `₹${appliedPromo.discountValue} OFF`
    : null;

  const isBusy = purchase.isPending || checkoutOpen || confirm.isPending || live.isPending;
  const isUnavailable = live.isError || live.data?.live === false;
  const bannerPromo = featuredPromo.data;

  return (
    <section aria-label="Plans and subscription" className="space-y-4">
      {/* Top Special Offer Banner (shown when an active promo code exists) */}
      {bannerPromo ? (
        <div className="relative overflow-hidden rounded-2xl border border-[#F5D6A7] bg-gradient-to-r from-[#FDEBD0] via-[#FCE4C4] to-[#FAD8B0] px-4 py-3.5 shadow-[0_4px_14px_rgba(217,119,6,0.12)]">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#FBBF24] to-[#EA580C] text-white shadow-sm">
                <Gift className="size-6" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#2D1808] truncate">
                  {bannerPromo.description || "Special Offer for First-Time Users!"}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-[#5C3A1E]">
                  <span>Use Promo Code:</span>
                  <button
                    type="button"
                    onClick={() => {
                      if (!userId) {
                        void navigate({ to: "/auth", search: { returnTo: "/subscription" } });
                        return;
                      }
                      setPromoInput(bannerPromo.code);
                      applyPromo.mutate(bannerPromo.code);
                    }}
                    className="rounded-md border border-dashed border-[#D95B0E] bg-white/85 px-2 py-0.5 font-mono text-xs font-extrabold tracking-wide text-[#9A3412] transition hover:bg-white"
                    title="Tap to apply promo code"
                  >
                    {bannerPromo.code}
                  </button>
                </div>
              </div>
            </div>

            <div className="flex size-14 shrink-0 flex-col items-center justify-center rounded-full bg-gradient-to-br from-[#DC2626] to-[#991B1B] text-center text-white shadow-md ring-2 ring-[#FCA5A5]/60">
              <span className="text-sm font-extrabold leading-none">
                {bannerPromo.discountType === "percent"
                  ? `${bannerPromo.discountValue}%`
                  : `₹${bannerPromo.discountValue}`}
              </span>
              <span className="mt-0.5 text-[10px] font-bold uppercase tracking-wider leading-none">
                OFF
              </span>
            </div>
          </div>
        </div>
      ) : null}

      {/* Compact Promo Code Input (always available for signed-in users) */}
      {userId ? (
        <div className="rounded-xl border border-[#EFE5D8] bg-white px-4 py-3 shadow-[0_2px_8px_rgba(15,23,42,0.03)]">
          {!showManualPromo && !appliedPromo && bannerPromo ? (
            <button
              type="button"
              onClick={() => setShowManualPromo(true)}
              className="flex w-full items-center justify-between text-xs font-medium text-[#7C3A06]"
            >
              <span className="inline-flex items-center gap-1.5">
                <Tag className="size-3.5 text-[#D95B0E]" />
                Have a different promo code?
              </span>
              <span className="underline">Enter code</span>
            </button>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#4A3F35]">
                <Tag className="size-3.5 text-[#D95B0E]" />
                <span>Promo code</span>
              </div>
              <div className="flex flex-wrap gap-2">
                <Input
                  value={promoInput}
                  onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                  placeholder="Enter promo code"
                  maxLength={32}
                  className="h-9 flex-1 min-w-[150px] border-[#E7D8C5] bg-[#FFFDF9] font-mono text-xs uppercase"
                  disabled={applyPromo.isPending}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="h-9 bg-[#FCE2B6] text-[#7C3A06] hover:bg-[#F9D394]"
                  disabled={applyPromo.isPending || !promoInput.trim()}
                  onClick={() => applyPromo.mutate(undefined)}
                >
                  {applyPromo.isPending ? "Checking..." : "Apply"}
                </Button>
                {appliedPromo ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-9"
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
            </div>
          )}

          {promoError ? (
            <p role="alert" className="mt-2 text-xs text-destructive">
              {promoError}
            </p>
          ) : null}
          {appliedPromo ? (
            <p role="status" className="mt-2 text-xs font-medium text-[#9A3412]">
              Promo <span className="font-mono font-bold">{appliedPromo.code}</span> applied (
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

      {/* Monthly & Yearly Plan Cards */}
      <SubscriptionPlans
        monthly={monthly}
        yearly={yearly}
        discountedMonthly={appliedPromo?.monthly?.applies ? appliedPromo.monthly.final : null}
        discountedYearly={appliedPromo?.yearly?.applies ? appliedPromo.yearly.final : null}
        promoLabel={promoLabel}
        selectedTier={selectedTier}
        onSelectTier={setSelectedTier}
        busy={isBusy}
        unavailable={isUnavailable}
        onPurchase={handlePurchase}
      />

      {!userId ? (
        <div className="flex justify-center">
          <Button asChild variant="outline" size="sm" className="border-[#E7D8C5] bg-white">
            <Link to="/auth" search={{ returnTo: "/subscription" }}>
              Sign in to subscribe
            </Link>
          </Button>
        </div>
      ) : null}

      {/* Auto-renewal Info Box */}
      <div className="flex items-start gap-2.5 rounded-xl border border-[#F5E0BE] bg-[#FDF3E3] px-3.5 py-3 text-xs text-[#4A3F35]">
        <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-[#EA580C] text-white">
          <Info className="size-3.5" />
        </span>
        <p className="leading-relaxed">
          Subscription auto-renews monthly or yearly via Razorpay. You can cancel{" "}
          <span className="font-semibold text-[#1C140D]">auto-renewal anytime</span> from this page
          or your{" "}
          <Link to="/account" className="font-semibold text-[#9A3412] underline underline-offset-2">
            Account page
          </Link>
          .
        </p>
      </div>

      {/* Active Subscription Auto-Renewal Management */}
      {activeSub.data ? (
        (activeSub.data.status === "active" || activeSub.data.status === "authenticated") &&
        !activeSub.data.endedAt ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#EFE5D8] bg-white p-4 text-sm shadow-[0_2px_8px_rgba(15,23,42,0.03)]">
            <div className="space-y-0.5">
              <p className="font-semibold text-[#1C140D]">
                Active {activeSub.data.tier === "yearly" ? "Yearly" : "Monthly"} plan
              </p>
              {activeSub.data.currentEnd ? (
                <p className="text-xs text-muted-foreground">
                  Next renewal: {new Date(activeSub.data.currentEnd).toLocaleDateString("en-IN")}
                </p>
              ) : null}
            </div>
            <Button
              variant="outline"
              size="sm"
              disabled={cancel.isPending}
              onClick={() => {
                setFailure("");
                cancel.mutate(activeSub.data!.subscriptionId);
              }}
            >
              Cancel auto-renewal
            </Button>
          </div>
        ) : activeSub.data.status === "cancelled" || activeSub.data.endedAt ? (
          <div className="rounded-xl border border-[#EFE5D8] bg-white p-4 text-sm text-muted-foreground">
            Auto-renewal cancelled — you will not be charged again.
          </div>
        ) : null
      ) : null}

      {failure ? (
        <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {failure}
        </p>
      ) : null}
      {message ? (
        <p role="status" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-[#7C3A06]">
          {message}
        </p>
      ) : null}

      {history.isError ? (
        <p role="alert" className="text-sm text-destructive">
          Could not load your payments.{" "}
          <Button variant="link" onClick={() => history.refetch()}>
            Retry
          </Button>
        </p>
      ) : null}

      {/* Recent Payments Section */}
      {history.data?.length ? (
        <div className="pt-2">
          <h2 className="flex items-center gap-2 text-base font-bold text-[#1C140D]">
            <CreditCard className="size-4 text-[#4A3F35]" /> Your payments
          </h2>
          <ul className="mt-2 divide-y divide-[#EFE5D8]">
            {history.data.map((order) => (
              <li
                key={order.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
              >
                <div>
                  <p className="font-bold text-[#1C140D]">
                    {order.tier === "monthly" ? "Monthly" : "Yearly"} · ₹
                    {(order.amount_paise / 100).toFixed(2)}
                  </p>
                  <p className="mt-0.5 flex items-center gap-1.5 text-xs text-[#6B625A]">
                    {order.status === "paid" ? (
                      <>
                        <span>
                          Verified · expires{" "}
                          {order.access_until
                            ? new Date(order.access_until).toLocaleString("en-IN")
                            : "-"}
                        </span>
                        <CheckCircle2 className="size-4 text-emerald-500" />
                      </>
                    ) : order.status === "closed" ? (
                      <span>Closed</span>
                    ) : (
                      <span>Awaiting payment confirmation</span>
                    )}
                  </p>
                </div>
                {order.status === "pending" ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      className="rounded-xl border-[#DDD3C7] bg-white text-xs font-semibold text-[#1C140D] shadow-xs"
                      disabled={confirm.isPending || closePending.isPending || checkoutOpen}
                      onClick={() => {
                        setFailure("");
                        setConfirmCloseId(null);
                        confirm.mutate(order.id);
                      }}
                    >
                      <RefreshCw className="size-3.5" /> Check payment
                    </Button>
                    {canClosePendingPayment(order) ? (
                      confirmCloseId === order.id ? (
                        <>
                          <Button
                            variant="destructive"
                            size="sm"
                            className="rounded-xl text-xs font-semibold"
                            disabled={closePending.isPending || confirm.isPending || checkoutOpen}
                            onClick={() => {
                              setFailure("");
                              closePending.mutate(order.id);
                            }}
                          >
                            <XCircle className="size-3.5" />{" "}
                            {closePending.isPending ? "Closing..." : "Confirm close"}
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="rounded-xl text-xs"
                            disabled={closePending.isPending}
                            onClick={() => setConfirmCloseId(null)}
                          >
                            Cancel
                          </Button>
                        </>
                      ) : (
                        <Button
                          variant="outline"
                          size="sm"
                          className="rounded-xl border-destructive/40 bg-white text-xs font-semibold text-destructive shadow-xs hover:bg-destructive/10 hover:text-destructive"
                          disabled={closePending.isPending || confirm.isPending || checkoutOpen}
                          onClick={() => {
                            setFailure("");
                            setConfirmCloseId(order.id);
                          }}
                        >
                          <XCircle className="size-3.5" /> Close payment
                        </Button>
                      )
                    ) : null}
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {/* Primary Bottom Continue to Explore CTA (returns to Map) + Razorpay Trust Strip */}
      <div className="space-y-3 pt-2">
        <Link
          to="/"
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#B84306] via-[#C84E0A] to-[#8C2B03] px-5 py-3.5 text-base font-bold text-white shadow-[0_6px_16px_rgba(168,58,8,0.28)] transition hover:brightness-105 active:scale-[0.99]"
        >
          <span>Continue to Explore</span>
          <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-[#E06A1B]/80 text-white">
            <ChevronRight className="size-4" strokeWidth={2.5} />
          </span>
        </Link>

        <p className="flex items-center justify-center gap-1.5 text-xs font-medium text-[#4A3F35]">
          <Lock className="size-3.5 text-[#1C140D]" />
          <span>Secure &amp; Encrypted Payments via Razorpay</span>
        </p>

        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 border-t border-[#EFE5D8] pt-3 text-xs font-medium text-[#4A3F35]">
          <span className="inline-flex items-center gap-1">
            <Zap className="size-3.5 text-[#EA580C]" />
            Instant Access
          </span>
          <span className="text-[#D6C7B6]">|</span>
          <span className="inline-flex items-center gap-1">
            <ShieldCheck className="size-3.5 text-emerald-600" />
            100% Secure
          </span>
          <span className="text-[#D6C7B6]">|</span>
          <span className="inline-flex items-center gap-1">
            <Headphones className="size-3.5 text-[#EA580C]" />
            24/7 Support
          </span>
        </div>
      </div>
    </section>
  );
}
