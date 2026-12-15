import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { ensureGlobalNativeAuthListener } from "@/lib/native-auth";

export const AUTO_LOGIN_ENABLED_KEY = "namma_spot_auto_login_enabled";
export const LAST_LOGIN_EMAIL_KEY = "namma_spot_last_login_email";

export function clearReturningUserAutoLogin() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(AUTO_LOGIN_ENABLED_KEY);
    window.sessionStorage.removeItem("namma_spot_auto_oauth_attempted");
  } catch {
    // Ignore storage errors
  }
}

export function useAuth() {
  const [session, setSession] = useState<Session | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    // Keep a global Capacitor deep-link listener registered so OAuth callbacks
    // still complete if Android recreates the WebView on `/` instead of `/auth`.
    ensureGlobalNativeAuthListener();

    const sync = async (next: Session | null) => {
      if (!active) return;
      setSession(next);
      if (!next) {
        setIsAdmin(false);
        setLoading(false);
        return;
      }
      // Creates the profile on first sign-in and assigns the role
      // (first ever account becomes the admin).
      try {
        const { data } = await supabase.rpc("bootstrap_current_user", {
          _display_name: next.user.email ?? undefined,
        });
        if (!active) return;
        setIsAdmin(data === "admin");
      } catch {
        if (active) setIsAdmin(false);
      } finally {
        if (active) setLoading(false);
      }
    };

    supabase.auth.getSession().then(({ data }) => sync(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
      if (event === "TOKEN_REFRESHED") return;
      void sync(next);
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  return { session, user: session?.user ?? null, isAdmin, loading };
}
