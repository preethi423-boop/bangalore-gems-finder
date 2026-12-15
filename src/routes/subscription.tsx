import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, UserRound } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useSubscription } from "@/hooks/useSubscription";
import { Button } from "@/components/ui/button";
import { SubscriptionPayments } from "@/components/SubscriptionPayments";

export const Route = createFileRoute("/subscription")({
  head: () => ({
    meta: [
      { title: "Plans & subscription – Namma Spot" },
      {
        name: "description",
        content:
          "Monthly and yearly Namma Spot subscription plans with automatic yearly savings and Razorpay checkout.",
      },
      { property: "og:title", content: "Plans & subscription – Namma Spot" },
      {
        property: "og:description",
        content: "Choose monthly or yearly Namma Spot access and save with yearly billing.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: SubscriptionPage,
});

function SubscriptionPage() {
  const { user, loading } = useAuth();
  const query = useSubscription(user?.id);
  const settings = query.data?.settings;

  return (
    <main className="min-h-screen bg-[#FFFBF5] px-4 py-6">
      <div className="mx-auto max-w-md">
        <nav className="mb-4 flex items-center justify-between gap-3">
          <Button
            asChild
            variant="ghost"
            size="sm"
            className="text-[#3B2614] hover:bg-[#FCE8CC]/60"
          >
            <Link to="/">
              <ArrowLeft className="size-4" /> Map
            </Link>
          </Button>
          {user ? (
            <Button
              asChild
              variant="ghost"
              size="sm"
              className="text-[#3B2614] hover:bg-[#FCE8CC]/60"
            >
              <Link to="/account">
                <UserRound className="size-4" /> My account
              </Link>
            </Button>
          ) : (
            <Button
              asChild
              variant="ghost"
              size="sm"
              className="text-[#3B2614] hover:bg-[#FCE8CC]/60"
            >
              <Link to="/auth" search={{ returnTo: "/subscription" }}>
                Sign in
              </Link>
            </Button>
          )}
        </nav>

        {loading || query.isPending ? (
          <p className="py-12 text-center text-sm text-muted-foreground">Loading plans…</p>
        ) : query.isError ? (
          <div className="mt-5 space-y-3 rounded-2xl border border-[#EFE5D8] bg-white p-5 text-center">
            <p className="text-sm text-destructive">Could not load subscription plans.</p>
            <Button size="sm" onClick={() => query.refetch()}>
              Try again
            </Button>
          </div>
        ) : (
          <SubscriptionPayments
            {...(user ? { userId: user.id } : {})}
            monthly={settings?.monthly_price}
            yearly={settings?.yearly_price}
          />
        )}
      </div>
    </main>
  );
}
