import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  Clock,
  CreditCard,
  Crown,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserRound,
  XCircle,
} from "lucide-react";
import { clearReturningUserAutoLogin, useAuth } from "@/hooks/useAuth";
import { useSubscription } from "@/hooks/useSubscription";
import { supabase } from "@/integrations/supabase/client";
import { formatTrialCountdown } from "@/lib/subscription";
import {
  cancelSubscription,
  checkPayment,
  closePendingPayment,
  getActiveSubscription,
} from "@/lib/payments.functions";
import { canClosePendingPayment } from "@/lib/payment-rules";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export const Route = createFileRoute("/account")({
  head: () => ({
    meta: [
      { title: "My account – Namma Spot" },
      {
        name: "description",
        content: "View your Namma Spot account status, subscription date, transaction history, and account controls.",
      },
      { property: "og:title", content: "My account – Namma Spot" },
      {
        property: "og:description",
        content: "Manage your Namma Spot account, plan status, and transactions.",
      },
      { property: "og:type", content: "website" },
    ],
  }),
  component: AccountPage,
});

function AccountPage() {
  const { user, isAdmin, loading } = useAuth();
  const query = useSubscription(user?.id, user?.created_at);
  const client = useQueryClient();
  const navigate = useNavigate();
  const fetchActiveSub = useServerFn(getActiveSubscription);
  const cancelSubFn = useServerFn(cancelSubscription);
  const verifyPaymentFn = useServerFn(checkPayment);
  const closePaymentFn = useServerFn(closePendingPayment);

  const [now, setNow] = useState(() => Date.now());
  const [statusMessage, setStatusMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [confirmCloseId, setConfirmCloseId] = useState<string | null>(null);

  const signOut = async () => {
    clearReturningUserAutoLogin();
    await client.cancelQueries();
    client.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  };

  const settings = query.data?.settings;
  const access = query.data?.access;
  const hasPaidSubscription = Boolean(query.data?.isPaidUser);
  const bypassTrial = isAdmin || hasPaidSubscription;
  const firstLoginAt = query.data?.firstLoginAt ?? null;
  const trialEndsAtMs = !bypassTrial ? (query.data?.trialEndsAtMs ?? null) : null;
  const remainingTrialMs = trialEndsAtMs !== null ? Math.max(0, trialEndsAtMs - now) : 0;
  const isFreeTrial = Boolean(user && !bypassTrial && trialEndsAtMs !== null && remainingTrialMs > 0);
  const isFreeTrialExpired = Boolean(user && !bypassTrial && trialEndsAtMs !== null && remainingTrialMs <= 0);

  useEffect(() => {
    if (!user || bypassTrial || trialEndsAtMs === null) return;
    setNow(Date.now());
    if (trialEndsAtMs <= Date.now()) return;
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= trialEndsAtMs) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [user, bypassTrial, trialEndsAtMs]);

  const activeSub = useQuery({
    queryKey: ["active-subscription", user?.id],
    enabled: Boolean(user?.id),
    queryFn: () => fetchActiveSub(),
  });

  const transactions = useQuery({
    queryKey: ["payment-orders", user?.id],
    enabled: Boolean(user?.id),
    refetchOnWindowFocus: true,
    queryFn: async () => {
      if (!user?.id) return [];
      const { data, error } = await supabase
        .from("payment_orders")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(20);
      if (error) throw error;
      return data ?? [];
    },
  });

  const cancelAutoRenew = useMutation({
    mutationFn: (subscriptionId: string) => cancelSubFn({ data: { subscriptionId } }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["active-subscription"] });
      await client.invalidateQueries({ queryKey: ["subscription-access"] });
      setErrorMessage("");
      setStatusMessage("Auto-renewal has been cancelled. You will not be charged again.");
    },
    onError: (err) => setErrorMessage(err.message),
  });

  const verifyOrder = useMutation({
    mutationFn: (id: string) => verifyPaymentFn({ data: { id } }),
    onSuccess: async (result) => {
      await client.invalidateQueries({ queryKey: ["payment-orders"] });
      await client.invalidateQueries({ queryKey: ["subscription-access"] });
      setErrorMessage("");
      if (result.paid) {
        setStatusMessage("Transaction verified! Your Premium access is now active.");
      } else {
        setStatusMessage("Transaction is still awaiting confirmation from Razorpay.");
      }
    },
    onError: (err) => setErrorMessage(err.message),
  });

  const closeOrder = useMutation({
    mutationFn: (id: string) => closePaymentFn({ data: { id } }),
    onSuccess: async (result) => {
      setConfirmCloseId(null);
      await client.invalidateQueries({ queryKey: ["payment-orders"] });
      await client.invalidateQueries({ queryKey: ["subscription-access"] });
      setErrorMessage("");
      if (result.paid) {
        setStatusMessage("Transaction verified! Your Premium access is now active.");
      } else {
        setStatusMessage("Pending payment has been closed.");
      }
    },
    onError: (err) => {
      setConfirmCloseId(null);
      setErrorMessage(err.message);
    },
  });

  const latestPaidOrder = transactions.data?.find((order) => order.status === "paid") ?? null;
  const latestTransaction = transactions.data?.[0] ?? null;
  const subscribedOn = latestPaidOrder?.paid_at ?? latestPaidOrder?.created_at ?? null;

  const accountTierLabel = isAdmin
    ? "Admin Account"
    : hasPaidSubscription
      ? "Premium User"
      : "Free User";

  const formatDateTime = (iso?: string | null) =>
    iso ? new Date(iso).toLocaleString("en-IN") : "—";

  const renderTransactionStatusBadge = (status: string) => {
    if (status === "paid") {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="size-3.5" />
          Verified / Paid
        </span>
      );
    }
    if (status === "pending") {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
          <Clock className="size-3.5" />
          Pending confirmation
        </span>
      );
    }
    if (status === "closed") {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold text-muted-foreground">
          <XCircle className="size-3.5" />
          Closed
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-800">
        <XCircle className="size-3.5" />
        {status}
      </span>
    );
  };

  return (
    <main className="min-h-screen bg-background px-5 py-8">
      <div className="mx-auto max-w-xl">
        <nav className="flex flex-wrap items-center justify-between gap-3">
          <Button asChild variant="ghost" size="sm">
            <Link to="/">
              <ArrowLeft className="size-4" /> Map
            </Link>
          </Button>
          <div className="flex items-center gap-2">
            <Button asChild variant="outline" size="sm">
              <Link to="/subscription">
                <CreditCard className="size-4" /> Plans &amp; subscription
              </Link>
            </Button>
            {user ? (
              <Button variant="ghost" size="sm" onClick={signOut}>
                <LogOut className="size-4" /> Sign out
              </Button>
            ) : null}
          </div>
        </nav>

        <h1 className="mt-7 text-2xl font-semibold">My Account</h1>

        {loading || query.isPending ? (
          <p className="mt-5 text-sm text-muted-foreground">Loading your account details…</p>
        ) : !user ? (
          <div className="mt-6 rounded-2xl border border-border bg-card p-6 space-y-4">
            <p className="text-sm text-muted-foreground">
              Sign in to view your account type, subscription details, and transaction history.
            </p>
            <Button asChild>
              <Link to="/auth" search={{ returnTo: "/account" }}>
                Sign in to continue
              </Link>
            </Button>
          </div>
        ) : query.isError ? (
          <div className="mt-5 space-y-3">
            <p className="text-sm text-destructive">Could not load your account details.</p>
            <Button size="sm" onClick={() => query.refetch()}>
              Try again
            </Button>
          </div>
        ) : (
          <div className="mt-6 space-y-5">
            {/* 1. User Identity & Free / Premium Status */}
            <section className="rounded-2xl border border-border bg-card p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                    {hasPaidSubscription ? (
                      <Crown className="size-5 text-amber-600" />
                    ) : isAdmin ? (
                      <ShieldCheck className="size-5 text-primary" />
                    ) : (
                      <UserRound className="size-5" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="font-semibold text-foreground truncate">
                      {user.user_metadata?.full_name || user.email || "Namma Spot User"}
                    </p>
                    {user.email ? (
                      <p className="text-xs text-muted-foreground truncate">{user.email}</p>
                    ) : null}
                  </div>
                </div>

                <Badge
                  variant={hasPaidSubscription ? "default" : "secondary"}
                  className={
                    hasPaidSubscription
                      ? "bg-amber-600 text-white hover:bg-amber-600"
                      : isAdmin
                        ? "bg-primary text-primary-foreground"
                        : ""
                  }
                >
                  {accountTierLabel}
                </Badge>
              </div>

              <div className="grid gap-3 border-t border-border pt-4 text-sm sm:grid-cols-2">
                <div>
                  <p className="text-xs text-muted-foreground">Account Status</p>
                  <p className="mt-0.5 font-medium text-foreground">
                    {hasPaidSubscription
                      ? "Premium (Active Subscription)"
                      : isAdmin
                        ? "Administrator (Full Access)"
                        : isFreeTrial
                          ? "Free User (Trial Active)"
                          : isFreeTrialExpired
                            ? "Free User (Trial Ended)"
                            : "Free User"}
                  </p>
                </div>

                <div>
                  <p className="text-xs text-muted-foreground">
                    {hasPaidSubscription ? "Subscription Taken On" : "Account Started On"}
                  </p>
                  <p className="mt-0.5 font-medium text-foreground">
                    {hasPaidSubscription
                      ? formatDateTime(subscribedOn)
                      : formatDateTime(firstLoginAt ?? user.created_at)}
                  </p>
                </div>

                {hasPaidSubscription ? (
                  <>
                    <div>
                      <p className="text-xs text-muted-foreground">Current Plan</p>
                      <p className="mt-0.5 font-medium text-foreground">
                        {latestPaidOrder?.tier === "yearly"
                          ? "Yearly Plan"
                          : latestPaidOrder?.tier === "monthly"
                            ? "Monthly Plan"
                            : "Premium Plan"}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Valid Until</p>
                      <p className="mt-0.5 font-medium text-foreground">
                        {formatDateTime(access?.subscription_ends_at)}
                      </p>
                    </div>
                  </>
                ) : null}

                {latestTransaction ? (
                  <div className="sm:col-span-2">
                    <p className="text-xs text-muted-foreground">Latest Transaction Status</p>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      {renderTransactionStatusBadge(latestTransaction.status)}
                      <span className="text-xs text-muted-foreground">
                        {latestTransaction.tier === "yearly" ? "Yearly" : "Monthly"} · ₹
                        {(latestTransaction.amount_paise / 100).toFixed(2)} on{" "}
                        {formatDateTime(latestTransaction.paid_at ?? latestTransaction.created_at)}
                      </span>
                    </div>
                  </div>
                ) : null}
              </div>

              {/* Free Trial Countdown (if free user) */}
              {!bypassTrial && trialEndsAtMs !== null ? (
                <div className="rounded-xl border border-border bg-muted/40 p-3.5 text-sm space-y-1">
                  <div className="flex items-center gap-1.5 font-medium text-foreground">
                    <CalendarClock className="size-4 text-primary" />
                    {isFreeTrial ? (
                      <span>
                        Free trial remaining:{" "}
                        <span className="font-mono">{formatTrialCountdown(remainingTrialMs)}</span>
                      </span>
                    ) : (
                      <span>Free trial ended on {new Date(trialEndsAtMs).toLocaleString("en-IN")}</span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {isFreeTrial
                      ? `Ends ${new Date(trialEndsAtMs).toLocaleString("en-IN")}. Upgrade anytime for uninterrupted access.`
                      : "Subscribe to a Monthly or Yearly plan to unlock premium search."}
                  </p>
                </div>
              ) : null}

              {/* Auto-renewal status or Upgrade button */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                {activeSub.data &&
                (activeSub.data.status === "active" || activeSub.data.status === "authenticated") &&
                !activeSub.data.endedAt ? (
                  <>
                    <div className="text-xs text-muted-foreground">
                      Auto-renewal active
                      {activeSub.data.currentEnd
                        ? ` · Next renewal ${new Date(activeSub.data.currentEnd).toLocaleDateString("en-IN")}`
                        : ""}
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={cancelAutoRenew.isPending}
                      onClick={() => {
                        setErrorMessage("");
                        cancelAutoRenew.mutate(activeSub.data!.subscriptionId);
                      }}
                    >
                      Cancel auto-renewal
                    </Button>
                  </>
                ) : (
                  <>
                    <p className="text-xs text-muted-foreground">
                      {hasPaidSubscription
                        ? "Want to renew or switch plans?"
                        : `Explore Monthly & Yearly plans${settings?.yearly_price ? " and save with Yearly billing" : ""}.`}
                    </p>
                    <Button asChild size="sm">
                      <Link to="/subscription">
                        {hasPaidSubscription ? "Manage plans" : "Upgrade to Premium"}
                      </Link>
                    </Button>
                  </>
                )}
              </div>
            </section>

            {errorMessage ? (
              <p role="alert" className="rounded-lg bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive">
                {errorMessage}
              </p>
            ) : null}
            {statusMessage ? (
              <p role="status" className="rounded-lg bg-primary/10 px-3.5 py-2.5 text-sm text-foreground">
                {statusMessage}
              </p>
            ) : null}

            {/* 2. Transaction History & Status */}
            <section className="rounded-2xl border border-border bg-card p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-base font-semibold">
                  <CreditCard className="size-4 text-primary" />
                  Transactions &amp; payment status
                </h2>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={transactions.isFetching}
                  onClick={() => transactions.refetch()}
                >
                  <RefreshCw className={`size-3.5 ${transactions.isFetching ? "animate-spin" : ""}`} />
                  Refresh
                </Button>
              </div>

              {transactions.isPending ? (
                <p className="mt-4 text-sm text-muted-foreground">Loading transactions…</p>
              ) : transactions.isError ? (
                <p className="mt-4 text-sm text-destructive">
                  Could not load your transactions. Please try refreshing.
                </p>
              ) : !transactions.data?.length ? (
                <div className="mt-4 rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
                  No transactions yet. You are currently on the{" "}
                  <span className="font-medium text-foreground">{accountTierLabel}</span> tier.
                </div>
              ) : (
                <ul className="mt-3 divide-y divide-border">
                  {transactions.data.map((order) => (
                    <li
                      key={order.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3.5 text-sm"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-foreground">
                            {order.tier === "yearly" ? "Yearly" : "Monthly"} · ₹
                            {(order.amount_paise / 100).toFixed(2)}
                          </span>
                          {renderTransactionStatusBadge(order.status)}
                        </div>
                        <p className="text-xs text-muted-foreground">
                          Date: {formatDateTime(order.paid_at ?? order.created_at)}
                          {order.status === "paid" && order.access_until
                            ? ` · Expires ${formatDateTime(order.access_until)}`
                            : ""}
                        </p>
                      </div>

                      {order.status === "pending" ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={verifyOrder.isPending || closeOrder.isPending}
                            onClick={() => {
                              setErrorMessage("");
                              setConfirmCloseId(null);
                              verifyOrder.mutate(order.id);
                            }}
                          >
                            <RefreshCw className="size-3.5" /> Check payment
                          </Button>
                          {canClosePendingPayment(order, now) ? (
                            confirmCloseId === order.id ? (
                              <>
                                <Button
                                  variant="destructive"
                                  size="sm"
                                  disabled={closeOrder.isPending || verifyOrder.isPending}
                                  onClick={() => {
                                    setErrorMessage("");
                                    closeOrder.mutate(order.id);
                                  }}
                                >
                                  <XCircle className="size-3.5" />{" "}
                                  {closeOrder.isPending ? "Closing..." : "Confirm close"}
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  disabled={closeOrder.isPending}
                                  onClick={() => setConfirmCloseId(null)}
                                >
                                  Cancel
                                </Button>
                              </>
                            ) : (
                              <Button
                                variant="outline"
                                size="sm"
                                className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
                                disabled={closeOrder.isPending || verifyOrder.isPending}
                                onClick={() => {
                                  setErrorMessage("");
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
              )}
            </section>

            {/* Support & Admin Quick Links */}
            <div className="space-y-3 text-sm text-muted-foreground">
              <p>
                Need help? Contact support at{" "}
                <a
                  href="mailto:discover@godinexus.com"
                  className="font-medium text-foreground underline hover:opacity-80"
                >
                  discover@godinexus.com
                </a>
                .
              </p>
              {isAdmin ? (
                <Button asChild variant="outline" size="sm">
                  <Link to="/admin">Manage access settings</Link>
                </Button>
              ) : null}
            </div>

            {/* 3. Delete Account Button at the bottom */}
            {!isAdmin ? (
              <div className="mt-8 border-t border-border pt-6">
                <p className="mb-3 text-xs text-muted-foreground">
                  Permanently remove your Namma Spot account and associated personal data.
                </p>
                <Button asChild variant="destructive" size="sm">
                  <Link to="/delete-account">
                    <Trash2 className="size-4" /> Delete account
                  </Link>
                </Button>
              </div>
            ) : null}
          </div>
        )}
      </div>
    </main>
  );
}
