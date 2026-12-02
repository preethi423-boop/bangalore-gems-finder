import { CalendarDays } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { PaymentTier } from "@/lib/payment-rules";

export function SubscriptionPlans({
  monthly,
  yearly,
  discountedMonthly,
  discountedYearly,
  promoLabel,
  onPurchase,
  busy = false,
  unavailable = false,
}: {
  monthly?: number | null;
  yearly?: number | null;
  discountedMonthly?: number | null;
  discountedYearly?: number | null;
  promoLabel?: string | null;
  onPurchase?: (tier: PaymentTier) => void;
  busy?: boolean;
  unavailable?: boolean;
}) {
  const format = (value: number | null | undefined) =>
    value == null || !Number.isFinite(value) || value <= 0
      ? "Price not set"
      : new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(value);

  const plans = [
    { name: "Monthly", tier: "monthly" as const, price: monthly, discounted: discountedMonthly, interval: "month" },
    { name: "Yearly", tier: "yearly" as const, price: yearly, discounted: discountedYearly, interval: "year" },
  ];

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {plans.map((plan) => {
        const hasDiscount =
          plan.price != null &&
          plan.discounted != null &&
          Number.isFinite(plan.discounted) &&
          plan.discounted < plan.price;
        const displayPrice = hasDiscount ? plan.discounted : plan.price;
        return (
          <article key={plan.name} className="min-w-0 rounded-lg border border-border bg-card p-5">
            <div className="flex items-center justify-between gap-2">
              <CalendarDays className="size-5 text-primary" />
              {hasDiscount && promoLabel ? (
                <Badge variant="secondary" className="font-mono text-[11px]">
                  {promoLabel}
                </Badge>
              ) : null}
            </div>
            <h2 className="mt-4 font-semibold">{plan.name}</h2>
            <div className="mt-2 flex flex-wrap items-baseline gap-2">
              <p className="break-words text-xl font-semibold">{format(displayPrice)}</p>
              {hasDiscount ? (
                <span className="text-sm text-muted-foreground line-through">{format(plan.price)}</span>
              ) : null}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {plan.price == null ? "Awaiting admin pricing" : `one ${plan.interval} · auto-renews · cancel anytime`}
            </p>
            <Button
              className="mt-5 w-full"
              disabled={!onPurchase || busy || unavailable || plan.price == null || plan.price < 1}
              onClick={() => onPurchase?.(plan.tier)}
            >
              {busy
                ? "Please wait..."
                : unavailable
                  ? "Payments unavailable"
                  : `Pay ${plan.name.toLowerCase()}`}
            </Button>
          </article>
        );
      })}
    </div>
  );
}
