import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { Eye, EyeOff, Loader2, MapPin } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";
import { resolveLoginEmail } from "@/lib/auth.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { safeAuthReturn } from "@/lib/auth-return";

export const Route = createFileRoute("/auth")({
  validateSearch: (search: Record<string, unknown>): { returnTo?: string; place?: string } => {
    const returnTo = safeAuthReturn(search['returnTo']);
    const place = typeof search['place'] === "string" ? search['place'].slice(0, 200) : undefined;
    return { ...(returnTo ? { returnTo } : {}), ...(place ? { place } : {}) };
  },
  head: () => ({
    meta: [
      { title: "Sign in – Namma Spot" },
      {
        name: "description",
        content:
          "Sign in to Namma Spot to manage your subscription, saved places, and promotions.",
      },
      { property: "og:title", content: "Sign in – Namma Spot" },
      {
        property: "og:description",
        content: "Sign in to Namma Spot to manage your subscription and account.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const { returnTo, place } = Route.useSearch();
  const resolveEmailFn = useServerFn(resolveLoginEmail);
  const destination =
    returnTo === "/subscription"
      ? "/subscription"
      : returnTo === "/admin"
        ? "/admin"
        : returnTo === "/"
          ? `/${place ? `?place=${encodeURIComponent(place)}` : ""}`
          : "/";

  const [mode, setMode] = useState<"signin" | "signup" | "reset" | "update-password">("signin");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [unconfirmedEmail, setUnconfirmedEmail] = useState<string | null>(null);

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") {
        setMode("update-password");
        setErrorMsg(null);
        setInfoMsg("Enter a new password for your account.");
      }
    });

    const isRecoveryHash =
      typeof window !== "undefined" && window.location.hash.includes("type=recovery");
    if (isRecoveryHash) {
      setMode("update-password");
    } else {
      supabase.auth.getSession().then(({ data }) => {
        if (data.session) window.location.assign(destination);
      });
    }

    return () => {
      sub.subscription.unsubscribe();
    };
  }, [destination]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setInfoMsg(null);
    setUnconfirmedEmail(null);

    try {
      if (mode === "update-password") {
        const { error } = await supabase.auth.updateUser({ password });
        if (error) throw error;
        setInfoMsg("Password updated! Signing you in...");
        window.location.assign(destination);
        return;
      }

      if (mode === "reset") {
        const trimmed = identifier.trim();
        if (!trimmed) throw new Error("Enter your email or username.");
        const { email } = trimmed.includes("@")
          ? { email: trimmed.toLowerCase() }
          : await resolveEmailFn({ data: { identifier: trimmed } });
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/auth`,
        });
        if (error) throw error;
        setInfoMsg(`Password reset link sent to ${email}. Check your inbox and spam folder.`);
        return;
      }

      if (mode === "signup") {
        const email = identifier.trim().toLowerCase();
        if (!email.includes("@")) {
          throw new Error("Please enter a valid email address to create an account.");
        }
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: `${window.location.origin}/auth` },
        });
        if (error) throw error;
        if (!data.session) {
          setInfoMsg(
            "Check your inbox for a confirmation email, then sign in. No email? Check spam or resend below."
          );
          setUnconfirmedEmail(email);
          return;
        }
        window.location.assign(destination);
        return;
      }

      // Sign in with email OR username + password
      const trimmed = identifier.trim();
      if (!trimmed) throw new Error("Please enter your email or username.");
      const { email } = trimmed.includes("@")
        ? { email: trimmed.toLowerCase() }
        : await resolveEmailFn({ data: { identifier: trimmed } });

      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        const lower = error.message.toLowerCase();
        if (lower.includes("email not confirmed")) {
          setUnconfirmedEmail(email);
          throw new Error("Your email address is not confirmed yet. Check your inbox or click Resend confirmation below.");
        }
        if (lower.includes("invalid login credentials")) {
          throw new Error(
            "Invalid email/username or password. If you originally signed up with Google, use 'Continue with Google' or click 'Forgot / Set password' below."
          );
        }
        throw error;
      }
      if (!data.session) {
        throw new Error("Sign-in succeeded but no active session was returned. Please try again.");
      }
      await supabase.auth.getSession();
      window.location.assign(destination);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  const resendConfirmation = async () => {
    if (!unconfirmedEmail) return;
    setBusy(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: unconfirmedEmail,
        options: { emailRedirectTo: `${window.location.origin}/auth` },
      });
      if (error) throw error;
      setInfoMsg(`Confirmation email resent to ${unconfirmedEmail}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not resend confirmation email.");
    } finally {
      setBusy(false);
    }
  };

  const google = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    const host = window.location.hostname;
    const lovableHosted =
      host === "localhost" || host.endsWith(".lovable.app") || host.endsWith(".lovableproject.com");
    if (!lovableHosted) {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}${destination}`,
          queryParams: { prompt: "select_account" },
        },
      });
      if (error) setErrorMsg("Google sign-in failed. Please try again.");
      return;
    }
    const result = await lovable.auth.signInWithOAuth("google", {
      redirect_uri: `${window.location.origin}${destination}`,
      extraParams: { prompt: "select_account" },
    });
    if (result.error) {
      setErrorMsg("Google sign-in failed. Please try again.");
      return;
    }
    if (result.redirected) return;
    window.location.assign(destination);
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 shadow-[var(--shadow-card)]">
        <Link to="/" className="mb-4 inline-flex items-center gap-1.5 text-xs text-muted-foreground">
          <MapPin className="size-3.5 text-primary" /> Back to Namma Spot
        </Link>
        <h1 className="text-lg font-semibold">
          {mode === "signin"
            ? "Sign in"
            : mode === "signup"
              ? "Create an account"
              : mode === "reset"
                ? "Reset or set password"
                : "Set new password"}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {mode === "reset"
            ? "Enter your email or username and we'll send a password reset link."
            : mode === "update-password"
              ? "Choose a new password for your Namma Spot account."
              : "Sign in with your email, username, or Google account."}
        </p>

        <form onSubmit={submit} className="mt-4 space-y-3">
          {mode !== "update-password" ? (
            <div className="space-y-1.5">
              <Label htmlFor="identifier">{mode === "signup" ? "Email" : "Email or username"}</Label>
              <Input
                id="identifier"
                type={mode === "signup" ? "email" : "text"}
                required
                placeholder={mode === "signup" ? "you@example.com" : "you@example.com or username"}
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                autoComplete={mode === "signup" ? "email" : "username"}
              />
            </div>
          ) : null}

          {mode !== "reset" ? (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="password">{mode === "update-password" ? "New password" : "Password"}</Label>
                {mode === "signin" ? (
                  <button
                    type="button"
                    onClick={() => {
                      setMode("reset");
                      setErrorMsg(null);
                      setInfoMsg(null);
                    }}
                    className="text-xs text-primary underline-offset-4 hover:underline"
                  >
                    Forgot / Set password?
                  </button>
                ) : null}
              </div>
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete={mode === "signin" ? "current-password" : "new-password"}
                  className="pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
              {mode === "signup" || mode === "update-password" ? (
                <p className="text-xs text-muted-foreground">
                  At least 6 characters. Avoid common or previously leaked passwords.
                </p>
              ) : null}
            </div>
          ) : null}

          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : null}
            {mode === "signin"
              ? "Sign in"
              : mode === "signup"
                ? "Sign up"
                : mode === "reset"
                  ? "Send reset link"
                  : "Update password"}
          </Button>
        </form>

        {mode === "signin" || mode === "signup" ? (
          <Button variant="outline" className="mt-3 w-full" onClick={google} disabled={busy}>
            Continue with Google
          </Button>
        ) : null}

        {errorMsg ? <p role="alert" className="mt-3 text-sm text-destructive">{errorMsg}</p> : null}
        {infoMsg ? <p role="status" className="mt-3 text-sm text-primary">{infoMsg}</p> : null}

        {unconfirmedEmail ? (
          <Button type="button" variant="secondary" size="sm" className="mt-2 w-full" disabled={busy} onClick={resendConfirmation}>
            Resend confirmation email
          </Button>
        ) : null}

        <div className="mt-4 flex flex-col gap-2 text-center">
          {mode === "signin" ? (
            <button
              type="button"
              onClick={() => { setMode("signup"); setErrorMsg(null); setInfoMsg(null); }}
              className="w-full text-xs text-muted-foreground underline underline-offset-4"
            >
              New here? Create an account
            </button>
          ) : (
            <button
              type="button"
              onClick={() => { setMode("signin"); setErrorMsg(null); setInfoMsg(null); }}
              className="w-full text-xs text-muted-foreground underline underline-offset-4"
            >
              Back to sign in
            </button>
          )}
        </div>
      </div>
    </main>
  );
}
