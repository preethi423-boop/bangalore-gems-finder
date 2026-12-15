import { describe, expect, it } from "vitest";
import { calculateMonthlyDiscount, calculateYearlySavings } from "./plan-pricing";

describe("calculateYearlySavings", () => {
  it("calculates 16% OFF and ₹60 saved when monthly is ₹30 and yearly is ₹300", () => {
    const res = calculateYearlySavings(30, 300);
    expect(res.annualizedMonthlyPrice).toBe(360);
    expect(res.comparisonBasePrice).toBe(360);
    expect(res.effectiveYearlyPrice).toBe(300);
    expect(res.savingsAmount).toBe(60);
    expect(res.savingsPercent).toBe(16);
    expect(res.monthlyEquivalent).toBe(25);
    expect(res.hasSavings).toBe(true);
  });

  it("recalculates automatically when a promo discount is applied to yearly", () => {
    const res = calculateYearlySavings(30, 300, 270);
    expect(res.comparisonBasePrice).toBe(360);
    expect(res.effectiveYearlyPrice).toBe(270);
    expect(res.savingsAmount).toBe(90);
    expect(res.savingsPercent).toBe(25);
    expect(res.hasSavings).toBe(true);
  });

  it("handles different admin pricing dynamically (e.g. ₹50/mo vs ₹480/yr = 20% OFF)", () => {
    const res = calculateYearlySavings(50, 480);
    expect(res.comparisonBasePrice).toBe(600);
    expect(res.savingsAmount).toBe(120);
    expect(res.savingsPercent).toBe(20);
    expect(res.monthlyEquivalent).toBe(40);
  });

  it("returns no savings when yearly price is equal to or higher than 12x monthly", () => {
    const res = calculateYearlySavings(30, 360);
    expect(res.hasSavings).toBe(false);
    expect(res.savingsAmount).toBe(0);
    expect(res.savingsPercent).toBe(0);
  });
});

describe("calculateMonthlyDiscount", () => {
  it("calculates 30% OFF when ₹30 is discounted to ₹21", () => {
    const res = calculateMonthlyDiscount(30, 21);
    expect(res.hasDiscount).toBe(true);
    expect(res.savingsAmount).toBe(9);
    expect(res.savingsPercent).toBe(30);
  });
});
