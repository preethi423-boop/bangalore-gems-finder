import { describe, expect, it } from "vitest";
import { canClosePendingPayment, isVerifiedPayment, PENDING_PAYMENT_CLOSE_AFTER_MS } from "./payment-rules";

describe("verified prepaid access", () => {
  const stored = { id: "purchase-id", razorpay_order_id: "order_123", amount_paise: 2000, mode: "live" };
  const order = { id: "order_123", receipt: "purchase-id", amount: 2000, amount_paid: 2000, currency: "INR", status: "paid" };
  const payment = { id: "pay_123", order_id: "order_123", amount: 2000, currency: "INR", status: "captured", amount_refunded: 0 };
  it("accepts only the verified full live payment for the stored purchase", () => {
    expect(isVerifiedPayment(order, payment, stored)).toBe(true);
    expect(isVerifiedPayment({ ...order, receipt: "another-user-purchase" }, payment, stored)).toBe(false);
    expect(isVerifiedPayment(order, { ...payment, order_id: "order_other" }, stored)).toBe(false);
  });
  it("never grants access for test payments", () => {
    expect(isVerifiedPayment(order, payment, { ...stored, mode: "test" })).toBe(false);
  });
  it("does not grant access from a click, failed or merely authorized payment", () => {
    for (const status of ["created", "attempted", "failed"]) expect(isVerifiedPayment({ ...order, status }, payment, stored)).toBe(false);
    for (const status of ["authorized", "failed", "refunded"]) expect(isVerifiedPayment(order, { ...payment, status }, stored)).toBe(false);
  });
  it("rejects short, foreign-currency and refunded payments", () => {
    expect(isVerifiedPayment({ ...order, amount_paid: 1900 }, payment, stored)).toBe(false);
    expect(isVerifiedPayment(order, { ...payment, amount: 1900 }, stored)).toBe(false);
    expect(isVerifiedPayment(order, { ...payment, currency: "USD" }, stored)).toBe(false);
    expect(isVerifiedPayment(order, { ...payment, amount_refunded: 1 }, stored)).toBe(false);
  });
});

describe("closing stale pending payments", () => {
  const now = Date.parse("2026-12-15T12:00:00Z");

  it("disallows closing pending payments younger than 5 days", () => {
    const fourDaysAgo = new Date(now - PENDING_PAYMENT_CLOSE_AFTER_MS + 60_000).toISOString();
    expect(canClosePendingPayment({ status: "pending", created_at: fourDaysAgo }, now)).toBe(false);
  });

  it("allows closing pending payments 5 days or older", () => {
    const fiveDaysAgo = new Date(now - PENDING_PAYMENT_CLOSE_AFTER_MS).toISOString();
    const twentyDaysAgo = new Date(now - 20 * 24 * 60 * 60 * 1000).toISOString();
    expect(canClosePendingPayment({ status: "pending", created_at: fiveDaysAgo }, now)).toBe(true);
    expect(canClosePendingPayment({ status: "pending", created_at: twentyDaysAgo }, now)).toBe(true);
  });

  it("never allows closing paid or already closed payments", () => {
    const twentyDaysAgo = new Date(now - 20 * 24 * 60 * 60 * 1000).toISOString();
    expect(canClosePendingPayment({ status: "paid", created_at: twentyDaysAgo }, now)).toBe(false);
    expect(canClosePendingPayment({ status: "closed", created_at: twentyDaysAgo }, now)).toBe(false);
  });
});
