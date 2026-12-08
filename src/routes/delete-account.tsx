import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Loader2, ShieldAlert, Trash2 } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { AccountDeletionRequestForm } from "@/components/AccountDeletionRequestForm";

export const Route = createFileRoute("/delete-account")({
  head: () => ({
    meta: [
      { title: "Account deletion request – Namma Spot" },
      {
        name: "description",
        content: "Submit a request to permanently delete your Namma Spot account and associated data.",
      },
      { property: "og:title", content: "Account deletion request – Namma Spot" },
      {
        property: "og:description",
        content: "Request permanent deletion of your Namma Spot account.",
      },
      { property: "og:type", content: "website" },
    ],
  }),
  component: DeleteAccountPage,
});

function DeleteAccountPage() {
  const { user, isAdmin, loading } = useAuth();

  return (
    <main className="min-h-screen bg-background px-5 py-8">
      <div className="mx-auto max-w-xl">
        <nav className="flex flex-wrap items-center justify-between gap-3">
          <Button asChild variant="ghost" size="sm">
            <Link to="/subscription">
              <ArrowLeft className="size-4" /> My account
            </Link>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link to="/">Map</Link>
          </Button>
        </nav>

        <div className="mt-8 flex items-center gap-2.5">
          <Trash2 className="size-5 text-destructive" />
          <h1 className="text-2xl font-semibold">Account deletion request</h1>
        </div>
        <p className="mt-2 text-sm text-muted-foreground">
          Tell us why you would like to delete your Namma Spot account. An administrator will review
          your request and permanently remove your account.
        </p>

        <div className="mt-6 rounded-2xl border border-border bg-card p-5">
          {loading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              Checking your session…
            </div>
          ) : !user ? (
            <div className="space-y-4 text-sm">
              <p className="text-muted-foreground">
                Please sign in to submit an account deletion request for your account.
              </p>
              <Button asChild size="sm">
                <Link to="/auth" search={{ returnTo: "/delete-account" }}>
                  Sign in to continue
                </Link>
              </Button>
              <p className="text-xs text-muted-foreground">
                Unable to sign in? Email{" "}
                <a
                  href="mailto:discover@godinexus.com"
                  className="font-medium text-foreground underline hover:opacity-80"
                >
                  discover@godinexus.com
                </a>{" "}
                from your registered email address to request deletion.
              </p>
            </div>
          ) : isAdmin ? (
            <div className="flex items-start gap-2.5 text-sm text-muted-foreground">
              <ShieldAlert className="mt-0.5 size-4 shrink-0 text-amber-600" />
              <div>
                <p className="font-medium text-foreground">Admin account protection</p>
                <p className="mt-1">
                  Admin accounts cannot be deleted through the self-service deletion form. Review
                  user deletion requests from the{" "}
                  <Link to="/admin" className="font-medium text-foreground underline">
                    Admin dashboard
                  </Link>
                  .
                </p>
              </div>
            </div>
          ) : (
            <AccountDeletionRequestForm userEmail={user.email} />
          )}
        </div>
      </div>
    </main>
  );
}
