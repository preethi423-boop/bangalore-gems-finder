import { CalendarDays, Check, ChevronRight } from "lucide-react";
import type { PaymentTier } from "@/lib/payment-rules";
import {
  calculateMonthlyDiscount,
  calculateYearlySavings,
  formatInr,
} from "@/lib/plan-pricing";

export function SubscriptionPlans({
  monthly,
  yearly,
  discountedMonthly,
  discountedYearly,
  promoLabel,
  selectedTier = "monthly",
  onSelectTier,
  onPurchase,
  busy = false,
  unavailable = false,
}: {
  monthly?: number | null;
  yearly?: number | null;
  discountedMonthly?: number | null;
  discountedYearly?: number | null;
  promoLabel?: string | null;
  selectedTier?: PaymentTier;
  onSelectTier?: (tier: PaymentTier) => void;
  onPurchase?: (tier: PaymentTier) => void;
  busy?: boolean;
  unavailable?: boolean;
}) {
  const monthlySummary = calculateMonthlyDiscount(monthly, discountedMonthly);
  const yearlySummary = calculateYearlySavings(monthly, yearly, discountedYearly);

  const monthlyBadge =
    monthlySummary.hasDiscount && monthlySummary.savingsPercent > 0
      ? `${monthlySummary.savingsPercent}% OFF`
      : monthlySummary.hasDiscount && monthlySummary.savingsAmount > 0
        ? `₹${monthlySummary.savingsAmount.toFixed(0)} OFF`
        : promoLabel && discountedMonthly != null && monthly != null && discountedMonthly < monthly
          ? promoLabel
          : null;

  const yearlyBadge = yearlySummary.hasSavings
    ? `${yearlySummary.savingsPercent}% OFF`
    : null;

  const plans = [
    {
      name: "Monthly",
      tier: "monthly" as const,
      isPopular: true,
      durationLabel: "One month",
      basePrice: monthlySummary.basePrice,
      displayPrice: monthlySummary.effectivePrice,
      strikethroughPrice: monthlySummary.hasDiscount ? monthlySummary.basePrice : null,
      discountBadge: monthlyBadge,
      savingsHint: monthlySummary.hasDiscount
        ? `You save ${formatInr(monthlySummary.savingsAmount)} with promo`
        : null,
    },
    {
      name: "Yearly",
      tier: "yearly" as const,
      isPopular: false,
      durationLabel: "One year",
      basePrice: yearlySummary.yearlyPrice,
      displayPrice: yearlySummary.effectiveYearlyPrice,
      strikethroughPrice: yearlySummary.hasSavings ? yearlySummary.comparisonBasePrice : null,
      discountBadge: yearlyBadge,
      savingsHint: yearlySummary.hasSavings
        ? `Save ${formatInr(yearlySummary.savingsAmount)}/yr vs monthly (${formatInr(yearlySummary.monthlyEquivalent)}/mo)`
        : yearlySummary.monthlyEquivalent != null
          ? `${formatInr(yearlySummary.monthlyEquivalent)}/mo billed yearly`
          : null,
    },
  ];

  return (
    <div className="space-y-4">
      {plans.map((plan) => {
        const isSelected = selectedTier === plan.tier;
        const canPurchase = Boolean(
          onPurchase && !busy && !unavailable && plan.basePrice != null && plan.basePrice >= 1,
        );

        return (
          <article
            key={plan.tier}
            onClick={() => onSelectTier?.(plan.tier)}
            className={[
              "relative rounded-2xl p-5 transition-all",
              onSelectTier ? "cursor-pointer" : "",
              plan.isPopular || isSelected
                ? "border-2 border-[#F5B041] bg-gradient-to-b from-[#FFFDF7] to-white shadow-[0_8px_24px_rgba(245,158,11,0.12)]"
                : "border border-[#EFE5D8] bg-white shadow-[0_4px_16px_rgba(15,23,42,0.05)]",
            ].join(" ")}
          >
            {/* Decorative sparkle lines on the highlighted card */}
            {plan.isPopular ? (
              <svg
                aria-hidden="true"
                viewBox="0 0 28 28"
                className="pointer-events-none absolute -right-2 -top-2 size-7 text-[#F59E0B]"
                fill="none"
              >
                <path d="M8 14L11 5" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
                <path d="M14 16L22 10" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
                <path d="M16 21L24 20" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
              </svg>
            ) : null}

            {/* Top row: Calendar icon + Popular badge or Plan title */}
            <div className="flex items-center gap-2.5">
              <span className="inline-flex size-8 items-center justify-center rounded-lg bg-[#FFF3E0] text-[#9A3412]">
                <CalendarDays className="size-5" />
              </span>
              {plan.isPopular ? (
                <span className="inline-flex items-center rounded-full bg-[#FDE6B8] px-3 py-0.5 text-xs font-semibold text-[#7C3A06]">
                  Most Popular
                </span>
              ) : (
                <h2 className="text-lg font-bold text-[#1C140D]">{plan.name}</h2>
              )}
            </div>

            {plan.isPopular ? (
              <h2 className="mt-3 text-lg font-bold text-[#1C140D]">{plan.name}</h2>
            ) : null}

            {/* Price row + auto-calculated discount badge */}
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-baseline gap-2.5">
                {plan.strikethroughPrice != null ? (
                  <span className="relative text-xl font-medium text-[#6B625A] line-through decoration-[#D9534F] decoration-2">
                    {formatInr(plan.strikethroughPrice)}
                  </span>
                ) : null}
                <p className="text-3xl font-extrabold tracking-tight text-[#111111]">
                  {formatInr(plan.displayPrice)}
                </p>
              </div>

              {plan.discountBadge ? (
                <span className="inline-flex items-center rounded-xl bg-[#FCE2B6] px-3.5 py-1.5 text-sm font-extrabold tracking-wide text-[#8C2F06]">
                  {plan.discountBadge}
                </span>
              ) : null}
            </div>

            {/* Automatic savings explanation */}
            {plan.savingsHint ? (
              <p className="mt-1.5 text-xs font-medium text-[#9A3412]">{plan.savingsHint}</p>
            ) : null}

            {/* Feature checklist */}
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-medium text-[#4A3F35]">
              {plan.basePrice == null ? (
                <span className="text-muted-foreground">Awaiting admin pricing</span>
              ) : (
                <>
                  <span className="inline-flex items-center gap-1">
                    <Check className="size-3.5 text-[#D95B0E]" strokeWidth={2.8} />
                    {plan.durationLabel}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Check className="size-3.5 text-[#D95B0E]" strokeWidth={2.8} />
                    Auto-renews
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Check className="size-3.5 text-[#D95B0E]" strokeWidth={2.8} />
                    Cancel anytime
                  </span>
                </>
              )}
            </div>

            {/* Gradient Pay CTA button */}
            <button
              type="button"
              disabled={!canPurchase}
              onClick={(e) => {
                e.stopPropagation();
                onSelectTier?.(plan.tier);
                onPurchase?.(plan.tier);
              }}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#B84306] via-[#C84E0A] to-[#8C2B03] px-5 py-3.5 text-sm font-bold text-white shadow-[0_6px_14px_rgba(168,58,8,0.28)] transition hover:brightness-105 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-55"
            >
              <span className="flex-1 text-center">
                {busy
                  ? "Please wait..."
                  : unavailable
                    ? "Payments unavailable"
                    : plan.displayPrice != null
                      ? `Pay for ${formatInr(plan.displayPrice)} / ${plan.name}`
                      : `Pay ${plan.name}`}
              </span>
              <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-[#E06A1B]/80 text-white">
                <ChevronRight className="size-4" strokeWidth={2.5} />
              </span>
            </button>
          </article>
        );
      })}
    </div>
  );
}
