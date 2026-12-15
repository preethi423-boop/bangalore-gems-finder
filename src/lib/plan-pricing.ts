export type YearlySavingsSummary = {
  /** Base monthly price (INR), or null if unavailable. */
  monthlyPrice: number | null;
  /** Base yearly price (INR), or null if unavailable. */
  yearlyPrice: number | null;
  /** Final yearly price after any applicable promo discount (INR). */
  effectiveYearlyPrice: number | null;
  /** 12 x monthly price (INR) used to compare yearly value against paying monthly. */
  annualizedMonthlyPrice: number | null;
  /** Higher reference price shown with strikethrough (usually 12 x monthly). */
  comparisonBasePrice: number | null;
  /** Effective monthly cost when billed yearly (effectiveYearlyPrice / 12). */
  monthlyEquivalent: number | null;
  /** Total INR saved per year compared to comparisonBasePrice. */
  savingsAmount: number;
  /** Whole-number discount percentage (floored to avoid overstating savings). */
  savingsPercent: number;
  /** True when the user saves money compared to paying monthly (or base yearly). */
  hasSavings: boolean;
};

export type MonthlyDiscountSummary = {
  basePrice: number | null;
  effectivePrice: number | null;
  savingsAmount: number;
  savingsPercent: number;
  hasDiscount: boolean;
};

export function formatInr(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value) || value <= 0) {
    return "Price not set";
  }
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

/**
 * Automatically calculates yearly savings & discount percentage by comparing
 * the yearly plan amount (or promo-discounted yearly amount) against 12 months
 * of the monthly plan price.
 */
export function calculateYearlySavings(
  monthly?: number | null,
  yearly?: number | null,
  discountedYearly?: number | null,
): YearlySavingsSummary {
  const validMonthly = monthly != null && Number.isFinite(monthly) && monthly > 0 ? monthly : null;
  const validYearly = yearly != null && Number.isFinite(yearly) && yearly > 0 ? yearly : null;
  const validDiscounted =
    discountedYearly != null &&
    Number.isFinite(discountedYearly) &&
    discountedYearly > 0 &&
    validYearly != null &&
    discountedYearly < validYearly
      ? discountedYearly
      : null;

  const effectiveYearlyPrice = validDiscounted ?? validYearly;
  const annualizedMonthlyPrice = validMonthly != null ? Number((validMonthly * 12).toFixed(2)) : null;

  let comparisonBasePrice: number | null = null;
  if (effectiveYearlyPrice != null) {
    if (annualizedMonthlyPrice != null && annualizedMonthlyPrice > effectiveYearlyPrice) {
      comparisonBasePrice = annualizedMonthlyPrice;
    } else if (validYearly != null && validYearly > effectiveYearlyPrice) {
      comparisonBasePrice = validYearly;
    }
  }

  const savingsAmount =
    comparisonBasePrice != null && effectiveYearlyPrice != null
      ? Math.max(0, Number((comparisonBasePrice - effectiveYearlyPrice).toFixed(2)))
      : 0;

  const savingsPercent =
    comparisonBasePrice != null && comparisonBasePrice > 0 && savingsAmount > 0
      ? Math.floor((savingsAmount / comparisonBasePrice) * 100)
      : 0;

  const monthlyEquivalent =
    effectiveYearlyPrice != null ? Number((effectiveYearlyPrice / 12).toFixed(2)) : null;

  return {
    monthlyPrice: validMonthly,
    yearlyPrice: validYearly,
    effectiveYearlyPrice,
    annualizedMonthlyPrice,
    comparisonBasePrice,
    monthlyEquivalent,
    savingsAmount,
    savingsPercent,
    hasSavings: savingsAmount > 0 && savingsPercent > 0,
  };
}

/**
 * Calculates discount amount & percentage for the monthly plan when a promo is applied.
 */
export function calculateMonthlyDiscount(
  monthly?: number | null,
  discountedMonthly?: number | null,
): MonthlyDiscountSummary {
  const basePrice = monthly != null && Number.isFinite(monthly) && monthly > 0 ? monthly : null;
  const validDiscounted =
    discountedMonthly != null &&
    Number.isFinite(discountedMonthly) &&
    discountedMonthly > 0 &&
    basePrice != null &&
    discountedMonthly < basePrice
      ? discountedMonthly
      : null;

  const effectivePrice = validDiscounted ?? basePrice;
  const savingsAmount =
    basePrice != null && validDiscounted != null
      ? Math.max(0, Number((basePrice - validDiscounted).toFixed(2)))
      : 0;
  const savingsPercent =
    basePrice != null && basePrice > 0 && savingsAmount > 0
      ? Math.floor((savingsAmount / basePrice) * 100)
      : 0;

  return {
    basePrice,
    effectivePrice,
    savingsAmount,
    savingsPercent,
    hasDiscount: savingsAmount > 0,
  };
}
