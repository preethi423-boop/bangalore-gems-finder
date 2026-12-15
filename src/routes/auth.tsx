// Google-only authentication route for Namma Spot.
// Supports both Web OAuth redirects and Capacitor Android deep-link return
// (Chrome Custom Tab -> nammaspot://auth-callback -> MainActivity),
// records first website login date, and auto-logs returning users directly into the website.

import { useEffect, useState } from 'react';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { LoginPushNotificationPopup } from '@/components/LoginPushNotificationPopup';
import { supabase } from '@/integrations/supabase/client';
import {
  AUTO_LOGIN_ENABLED_KEY,
  LAST_LOGIN_EMAIL_KEY,
  markReturningUserLogin,
} from '@/hooks/useAuth';
import { safeAuthReturn } from '@/lib/auth-return';
import { getDeviceInfo } from '@/lib/device-id';

const NATIVE_CALLBACK_URL = 'nammaspot://auth-callback';
const AUTO_OAUTH_ATTEMPTED_KEY = 'namma_spot_auto_oauth_attempted';

type AuthSearch = {
  returnTo?: '/' | '/subscription' | '/account' | '/admin';
  place?: string;
};

export const Route = createFileRoute('/auth')({
  validateSearch: (search: Record<string, unknown>): AuthSearch => ({
    returnTo: safeAuthReturn(search.returnTo ?? search.next ?? search.redirect),
    place: typeof search.place === 'string' && search.place.trim() ? search.place : undefined,
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const search = Route.useSearch();
  const [checkingSession, setCheckingSession] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const returnTo = search.returnTo ?? '/';

  useEffect(() => {
    let active = true;

    // Pre-initialize the device ID before OAuth redirect so it is ready immediately on callback
    void getDeviceInfo();

    const finishLoginAndRedirect = async (email?: string | null) => {
      markReturningUserLogin(email);
      // Anchor first_login_at on first website login and update last_login_at
      try {
        await (supabase as any).rpc('record_user_login');
      } catch {
        // Non-blocking if migration 0011 has not been applied yet
      }
      if (!active) return;
      if (returnTo === '/' && search.place) {
        window.location.replace(`/?place=${encodeURIComponent(search.place)}`);
        return;
      }
      void navigate({ to: returnTo, replace: true });
    };

    const handleNativeCallbackUrl = async (url: string | undefined) => {
      if (!url || !url.startsWith(NATIVE_CALLBACK_URL)) return;

      if (Capacitor.isPluginAvailable('Browser')) {
        await Browser.close().catch(() => {});
      }

      try {
        const parsed = new URL(url);
        const hashParams = new URLSearchParams(parsed.hash.replace(/^#/, ''));
        const oauthError =
          parsed.searchParams.get('error_description') ||
          parsed.searchParams.get('error') ||
          hashParams.get('error_description') ||
          hashParams.get('error');

        if (oauthError) {
          if (active) {
            setError(oauthError);
            setLoading(false);
            setCheckingSession(false);
          }
          return;
        }

        const code = parsed.searchParams.get('code');
        if (code) {
          const { data: exchanged, error: exchangeError } =
            await supabase.auth.exchangeCodeForSession(code);
          if (exchangeError) {
            if (active) {
              setError(exchangeError.message || 'Could not complete Google sign-in.');
              setLoading(false);
              setCheckingSession(false);
            }
            return;
          }
          if (active) await finishLoginAndRedirect(exchanged?.session?.user?.email);
          return;
        }

        const accessToken = hashParams.get('access_token');
        const refreshToken = hashParams.get('refresh_token');
        if (accessToken && refreshToken) {
          const { data: sessionData, error: sessionError } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });
          if (sessionError) {
            if (active) {
              setError(sessionError.message || 'Could not complete Google sign-in.');
              setLoading(false);
              setCheckingSession(false);
            }
            return;
          }
          if (active) await finishLoginAndRedirect(sessionData?.session?.user?.email);
          return;
        }

        if (active) {
          setLoading(false);
          setCheckingSession(false);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to finish Google sign-in.');
          setLoading(false);
          setCheckingSession(false);
        }
      }
    };

    const checkSessionAndAutoLogin = async () => {
      try {
        // Check for OAuth errors in web callback URL
        if (typeof window !== 'undefined') {
          const urlParams = new URLSearchParams(window.location.search);
          const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
          const webOauthError =
            urlParams.get('error_description') ||
            urlParams.get('error') ||
            hashParams.get('error_description') ||
            hashParams.get('error');
          if (webOauthError) {
            if (active) {
              setError(webOauthError);
              setCheckingSession(false);
              setLoading(false);
            }
            return;
          }
        }

        const { data } = await supabase.auth.getSession();
        if (!active) return;

        if (data.session) {
          await finishLoginAndRedirect(data.session.user?.email);
          return;
        }

        // If this returning user previously signed in on the web and didn't explicitly sign out,
        // automatically resume Google login seamlessly without prompting for account selection.
        if (typeof window !== 'undefined' && !Capacitor.isNativePlatform()) {
          const hasCallbackCode =
            window.location.search.includes('code=') ||
            window.location.hash.includes('access_token=');
          let autoLoginEnabled = false;
          let savedEmail = '';
          let alreadyAttempted = false;

          try {
            autoLoginEnabled = window.localStorage.getItem(AUTO_LOGIN_ENABLED_KEY) === 'true';
            savedEmail = window.localStorage.getItem(LAST_LOGIN_EMAIL_KEY) || '';
            alreadyAttempted = window.sessionStorage.getItem(AUTO_OAUTH_ATTEMPTED_KEY) === '1';
          } catch {
            // Ignore storage access errors
          }

          if (!hasCallbackCode && autoLoginEnabled && !alreadyAttempted) {
            try {
              window.sessionStorage.setItem(AUTO_OAUTH_ATTEMPTED_KEY, '1');
            } catch {
              // Ignore storage access errors
            }
            setLoading(true);
            const params = new URLSearchParams({ returnTo });
            if (search.place) {
              params.set('place', search.place);
            }
            const redirectUrl = `${window.location.origin}/auth?${params.toString()}`;
            const { error: oauthError } = await supabase.auth.signInWithOAuth({
              provider: 'google',
              options: {
                redirectTo: redirectUrl,
                ...(savedEmail ? { queryParams: { login_hint: savedEmail } } : {}),
              },
            });
            if (!oauthError) {
              return;
            }
            if (active) {
              setLoading(false);
            }
          }
        }
      } finally {
        if (active) setCheckingSession(false);
      }
    };

    void checkSessionAndAutoLogin();

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active && session) {
        void finishLoginAndRedirect(session.user?.email);
      }
    });

    let appUrlListener: { remove: () => Promise<void> } | null = null;
    let appStateListener: { remove: () => Promise<void> } | null = null;
    let browserFinishListener: { remove: () => Promise<void> } | null = null;

    if (Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('App')) {
      // Handle cold-start deep link if Android recreated the activity while in browser
      void App.getLaunchUrl().then((launch) => {
        if (active && launch?.url) {
          void handleNativeCallbackUrl(launch.url);
        }
      });

      void App.addListener('appUrlOpen', ({ url }) => {
        void handleNativeCallbackUrl(url);
      }).then((handle) => {
        if (active) appUrlListener = handle;
        else void handle.remove();
      });

      void App.addListener('appStateChange', ({ isActive }) => {
        if (!active || !isActive) return;
        supabase.auth.getSession().then(({ data }) => {
          if (!active) return;
          if (data.session) {
            void finishLoginAndRedirect(data.session.user?.email);
          } else {
            setLoading(false);
            setCheckingSession(false);
          }
        });
      }).then((handle) => {
        if (active) appStateListener = handle;
        else void handle.remove();
      });
    }

    if (Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('Browser')) {
      void Browser.addListener('browserFinished', () => {
        if (active) setLoading(false);
      }).then((handle) => {
        if (active) browserFinishListener = handle;
        else void handle.remove();
      });
    }

    return () => {
      active = false;
      listener.subscription.unsubscribe();
      void appUrlListener?.remove();
      void appStateListener?.remove();
      void browserFinishListener?.remove();
    };
  }, [navigate, returnTo, search.place]);

  async function handleGoogleSignIn() {
    setError(null);
    setLoading(true);
    try {
      await getDeviceInfo();

      if (Capacitor.isNativePlatform()) {
        const hasNativePlugins =
          Capacitor.isPluginAvailable('Browser') && Capacitor.isPluginAvailable('App');

        if (hasNativePlugins) {
          // Omit `prompt: 'select_account'` on native Android to avoid triggering
          // Google's extra passkey re-verification prompt inside Chrome Custom Tabs.
          const { data, error: oauthError } = await supabase.auth.signInWithOAuth({
            provider: 'google',
            options: {
              redirectTo: NATIVE_CALLBACK_URL,
              skipBrowserRedirect: true,
            },
          });

          if (oauthError || !data?.url) {
            setError(oauthError?.message || 'Unable to start Google sign-in. Please try again.');
            setLoading(false);
            return;
          }

          await Browser.open({ url: data.url });
          return;
        }
      }

      const params = new URLSearchParams({ returnTo });
      if (search.place) {
        params.set('place', search.place);
      }
      const redirectUrl = `${window.location.origin}/auth?${params.toString()}`;

      let autoLoginEnabled = false;
      let savedEmail = '';
      try {
        autoLoginEnabled = window.localStorage.getItem(AUTO_LOGIN_ENABLED_KEY) === 'true';
        savedEmail = window.localStorage.getItem(LAST_LOGIN_EMAIL_KEY) || '';
      } catch {
        // Ignore storage errors
      }

      const queryParams: Record<string, string> = {};
      if (autoLoginEnabled && savedEmail) {
        // Returning user: pass login_hint without forcing account re-selection
        queryParams.login_hint = savedEmail;
      } else {
        queryParams.prompt = 'select_account';
      }

      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: redirectUrl,
          queryParams,
        },
      });

      if (oauthError) {
        setError(oauthError.message || 'Unable to start Google sign-in. Please try again.');
        setLoading(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start Google sign-in.');
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-950 px-4 py-12 text-slate-100">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/90 p-8 shadow-2xl">
        <div className="mb-6 text-center">
          <h1 className="text-2xl font-bold tracking-tight text-white">Sign in to Namma Spot</h1>
          <p className="mt-2 text-sm text-slate-400">
            {checkingSession
              ? 'Checking your saved session...'
              : 'Use your Google account to continue. Next time you visit, you will be signed in automatically.'}
          </p>
        </div>

        {error && (
          <div className="mb-5 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
            {error}
          </div>
        )}

        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={loading || checkingSession}
          className="flex w-full items-center justify-center gap-3 rounded-xl bg-white px-4 py-3 text-sm font-semibold text-slate-900 shadow-sm transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.64Z"
            />
            <path
              fill="#34A853"
              d="M12 24c3.24 0 5.96-1.07 7.95-2.91l-3.87-3c-1.07.72-2.45 1.15-4.08 1.15-3.14 0-5.8-2.12-6.75-4.97H1.25v3.09A12 12 0 0 0 12 24Z"
            />
            <path
              fill="#FBBC05"
              d="M5.25 14.27A7.2 7.2 0 0 1 4.87 12c0-.79.14-1.56.38-2.27V6.64H1.25A12 12 0 0 0 0 12c0 1.94.46 3.77 1.25 5.36l4-3.09Z"
            />
            <path
              fill="#EA4335"
              d="M12 4.77c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.23 0 12 0A12 12 0 0 0 1.25 6.64l4 3.09c.95-2.85 3.61-4.96 6.75-4.96Z"
            />
          </svg>
          {checkingSession
            ? 'Signing you in...'
            : loading
              ? 'Redirecting to Google...'
              : 'Continue with Google'}
        </button>

        <div className="mt-6 rounded-xl border border-amber-500/25 bg-amber-500/10 p-4 text-xs leading-relaxed text-amber-100">
          <p className="font-semibold text-amber-200">Single-device subscription policy</p>
          <p className="mt-1 text-amber-100/90">
            Each paid subscription works only on the single device used to complete payment. Signing
            in on a different device switches that session to Free mode and restricts location and
            place search.
          </p>
        </div>
      </div>
      <LoginPushNotificationPopup />
    </div>
  );
}
