import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { clearReturningUserAutoLogin, useAuth } from "@/hooks/useAuth";
import { useSubscription } from "@/hooks/useSubscription";
import { supabase } from "@/integrations/supabase/client";
import { formatTrialCountdown } from "@/lib/subscription";
import { Button } from "@/components/ui/button";
import { ArrowLeft, LogOut, Trash2 } from "lucide-react";
import { SubscriptionPayments } from "@/components/SubscriptionPayments";
import { AccountDeletionRequestForm } from "@/components/AccountDeletionRequestForm";

export const Route = createFileRoute("/subscription")({
  head: () => ({ meta: [
    { title: "Plans & access – Namma Spot" },
    { name: "description", content: "Monthly and yearly Namma Spot access, free trials and your subscription status." },
    { property: "og:title", content: "Plans & access – Namma Spot" },
    { property: "og:description", content: "Manage your Namma Spot trial and subscription access for exploring Bengaluru." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" },
  ] }), component: SubscriptionPage,
});

function SubscriptionPage() {
  const { user, isAdmin, loading } = useAuth();
  const query = useSubscription(user?.id, user?.created_at);
  const client = useQueryClient();
  const navigate = useNavigate();
  const [now, setNow] = useState(() => Date.now());
  const signOut = async () => {
    clearReturningUserAutoLogin();
    await client.cancelQueries();
    client.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  };
  const settings = query.data?.settings;
  const access = query.data?.access;
  const free = !settings?.paid_mode;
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

  return <main className="min-h-screen bg-background px-5 py-8"><div className="mx-auto max-w-xl">
    <nav className="flex flex-wrap items-center justify-between gap-3"><Button asChild variant="ghost" size="sm"><Link to="/"><ArrowLeft className="size-4" /> Map</Link></Button>{user ? <Button variant="ghost" size="sm" onClick={signOut}><LogOut className="size-4" /> Sign out</Button> : null}</nav>
    <h1 className="mt-8 text-2xl font-semibold">Namma Spot access</h1>
    {loading || query.isPending ? <p className="mt-5 text-muted-foreground">Checking access…</p> : query.isError ? <div className="mt-5 space-y-3"><p className="text-destructive">Could not load your access.</p><Button onClick={() => query.refetch()}>Try again</Button></div> : <>
      <p className="mt-3 text-muted-foreground">{hasPaidSubscription ? "Premium user" : isAdmin ? "Your admin account has full access." : isFreeTrialExpired ? "Free trial ended — subscribe for premium search." : free || isFreeTrial ? "Free User" : query.data?.allowed ? "Your access is active." : "Choose monthly or yearly access to explore Bengaluru."}</p>
      {hasPaidSubscription && access?.subscription_ends_at ? <div className="mt-5 border-l-2 border-primary pl-4 text-sm"><p>Subscription ends: {new Date(access.subscription_ends_at).toLocaleString("en-IN")}</p></div> : null}
      {user && !bypassTrial && trialEndsAtMs !== null ? (
        <div className="mt-5 border-l-2 border-primary pl-4 text-sm space-y-1">
          {isFreeTrial ? (
            <>
              <p className="font-medium">Free trial countdown: <span className="font-mono">{formatTrialCountdown(remainingTrialMs)}</span> remaining</p>
              <p className="text-xs text-muted-foreground">Started on first login ({firstLoginAt ? new Date(firstLoginAt).toLocaleString("en-IN") : ""}) · Ends {new Date(trialEndsAtMs).toLocaleString("en-IN")}</p>
            </>
          ) : isFreeTrialExpired ? (
            <p className="text-muted-foreground">Free trial ended on {new Date(trialEndsAtMs).toLocaleString("en-IN")}. Subscribe below to unlock premium search.</p>
          ) : null}
        </div>
      ) : null}
      <div className="mt-8"><SubscriptionPayments {...(user ? { userId: user.id } : {})} monthly={settings?.monthly_price} yearly={settings?.yearly_price} /></div>
      <div className="mt-8 space-y-3">
        {!user ? <Button asChild><Link to="/auth" search={{ returnTo: "/subscription" }}>Sign in to start {settings?.trial_duration_days ?? 2}-day trial</Link></Button> : query.data?.allowed ? <Button asChild><Link to="/">Continue exploring</Link></Button> : <p className="text-sm text-muted-foreground">Your free trial has ended. Subscribe for monthly or yearly access to unlock premium search.</p>}
        <p className="text-sm text-muted-foreground">Need help? Contact support at <a href="mailto:discover@godinexus.com" className="font-medium text-foreground underline hover:opacity-80">discover@godinexus.com</a>.</p>
        <p className="text-xs text-muted-foreground">No payment is taken for the trial. Razorpay verifies payments before access is added to your account. Play Store payments are pending.</p>
        {isAdmin ? <Button asChild variant="outline"><Link to="/admin">Manage access settings</Link></Button> : null}
      </div>

      {user && !isAdmin ? (
        <section
          aria-labelledby="account-deletion-heading"
          className="mt-10 rounded-2xl border border-destructive/30 bg-card p-5 space-y-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="space-y-1">
              <h2
                id="account-deletion-heading"
                className="flex items-center gap-2 text-base font-semibold text-foreground"
              >
                <Trash2 className="size-4 text-destructive" />
                Delete account
              </h2>
              <p className="text-xs text-muted-foreground">
                Want to close your Namma Spot account? Submit a deletion request below for admin
                review.
              </p>
            </div>
            <Link
              to="/delete-account"
              className="text-xs font-medium text-muted-foreground underline hover:text-foreground"
            >
              Open full page
            </Link>
          </div>
          <AccountDeletionRequestForm userEmail={user.email} />
        </section>
      ) : null}
    </>}
  </div></main>;
}
