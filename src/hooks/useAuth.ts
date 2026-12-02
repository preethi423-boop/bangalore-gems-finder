import { useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

export const AUTO_LOGIN_ENABLED_KEY = "namma_spot_auto_login_enabled";
export const LAST_LOGIN_EMAIL_KEY = "namma_spot_last_login_email";

export function markReturningUserLogin(email?: string | null) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(AUTO_LOGIN_ENABLED_KEY, "true");
    if (email && email.trim()) {
      window.localStorage.setItem(LAST_LOGIN_EMAIL_KEY, email.trim());
    }
    window.sessionStorage.removeItem("namma_spot_auto_oauth_attempted");
  } catch {
    // Ignore storage errors (private browsing / quota)
  }
}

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
  const recordedLoginForUserRef = useRef<string | null>(null);

  useEffect(() => {
    let active = true;

    const sync = async (next: Session | null, event?: string) => {
      if (!active) return;
      setSession(next);
      if (!next) {
        recordedLoginForUserRef.current = null;
        if (event === "SIGNED_OUT") {
          clearReturningUserAutoLogin();
        }
        setIsAdmin(false);
        setLoading(false);
        return;
      }

      // Persist returning-user hint so subsequent visits auto-login seamlessly
      markReturningUserLogin(next.user.email);

      // Creates the profile on first sign-in and assigns the role
      // (first ever account becomes the admin), and anchors first_login_at once.
      try {
        const { data } = await supabase.rpc("bootstrap_current_user", {
          _display_name: next.user.email ?? undefined,
        });
        if (!active) return;
        setIsAdmin(data === "admin");

        if (recordedLoginForUserRef.current !== next.user.id) {
          recordedLoginForUserRef.current = next.user.id;
          // Anchor first website login date and update last_login_at
          await (supabase as any).rpc("record_user_login").catch(() => {});
        }
      } catch {
        if (active) setIsAdmin(false);
      } finally {
        if (active) setLoading(false);
      }
    };

    supabase.auth.getSession().then(({ data }) => sync(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
      if (event === "TOKEN_REFRESHED") {
        if (active && next) setSession(next);
        return;
      }
      void sync(next, event);
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  return { session, user: session?.user ?? null, isAdmin, loading };
}
