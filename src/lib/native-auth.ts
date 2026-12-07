import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { supabase } from '@/integrations/supabase/client';

export const NATIVE_CALLBACK_SCHEME_URL = 'nammaspot://auth-callback';
const DEFAULT_NATIVE_BRIDGE_ORIGIN = 'https://godinexus.com';
const NATIVE_AUTH_BRIDGE_PATH = '/auth-callback.html';
const MAX_CACHED_CALLBACKS = 20;

export type NativeAuthCallbackResult =
  | { status: 'ignored' }
  | { status: 'authenticated' }
  | { status: 'error'; error: string };

const callbackPromiseCache = new Map<string, Promise<NativeAuthCallbackResult>>();
let inFlightCount = 0;
let globalListenerInitialized = false;

/**
 * Returns the HTTPS callback bridge URL used for native Capacitor OAuth sign-in.
 * Supabase redirects here inside Chrome Custom Tabs, and the static bridge page
 * hands the OAuth parameters back to Android via intent:// / nammaspot://auth-callback.
 */
export function getNativeAuthRedirectUrl(): string {
  if (typeof window !== 'undefined') {
    const { protocol, hostname, origin } = window.location;
    const isLocalhost =
      hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '0.0.0.0';
    if ((protocol === 'https:' || protocol === 'http:') && !isLocalhost) {
      return `${origin}${NATIVE_AUTH_BRIDGE_PATH}`;
    }
  }
  return `${DEFAULT_NATIVE_BRIDGE_ORIGIN}${NATIVE_AUTH_BRIDGE_PATH}`;
}

export function isNativeAuthCallbackUrl(url: string | undefined): url is string {
  if (!url) return false;
  const lower = url.toLowerCase();
  if (!lower.startsWith(NATIVE_CALLBACK_SCHEME_URL)) return false;
  const nextChar = lower.charAt(NATIVE_CALLBACK_SCHEME_URL.length);
  return nextChar === '' || nextChar === '?' || nextChar === '#' || nextChar === '/';
}

export function isNativeAuthCallbackInFlight(): boolean {
  return inFlightCount > 0;
}

/**
 * Safely parses both query (?...) and fragment (#...) parameters from custom-scheme
 * URLs like nammaspot://auth-callback across older and newer Android WebViews.
 */
export function parseCallbackParams(url: string): {
  searchParams: URLSearchParams;
  hashParams: URLSearchParams;
} {
  const hashIndex = url.indexOf('#');
  const beforeHash = hashIndex >= 0 ? url.slice(0, hashIndex) : url;
  const rawHash = hashIndex >= 0 ? url.slice(hashIndex + 1) : '';
  const queryIndex = beforeHash.indexOf('?');
  const rawQuery = queryIndex >= 0 ? beforeHash.slice(queryIndex + 1) : '';

  return {
    searchParams: new URLSearchParams(rawQuery),
    hashParams: new URLSearchParams(rawHash),
  };
}

function getParam(
  searchParams: URLSearchParams,
  hashParams: URLSearchParams,
  key: string,
): string | null {
  return searchParams.get(key) ?? hashParams.get(key);
}

async function processNativeAuthCallbackUrl(url: string): Promise<NativeAuthCallbackResult> {
  inFlightCount += 1;
  try {
    if (Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('Browser')) {
      await Browser.close().catch(() => {});
    }

    const { searchParams, hashParams } = parseCallbackParams(url);

    const oauthError =
      getParam(searchParams, hashParams, 'error_description') ||
      getParam(searchParams, hashParams, 'error');
    if (oauthError) {
      return { status: 'error', error: oauthError };
    }

    const code = getParam(searchParams, hashParams, 'code');
    if (code) {
      const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
      if (exchangeError) {
        return {
          status: 'error',
          error: exchangeError.message || 'Could not complete Google sign-in.',
        };
      }
      return { status: 'authenticated' };
    }

    const accessToken = getParam(searchParams, hashParams, 'access_token');
    const refreshToken = getParam(searchParams, hashParams, 'refresh_token');
    if (accessToken && refreshToken) {
      const { error: sessionError } = await supabase.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken,
      });
      if (sessionError) {
        return {
          status: 'error',
          error: sessionError.message || 'Could not complete Google sign-in.',
        };
      }
      return { status: 'authenticated' };
    }

    return { status: 'ignored' };
  } catch (err) {
    return {
      status: 'error',
      error: err instanceof Error ? err.message : 'Unable to finish Google sign-in.',
    };
  } finally {
    inFlightCount = Math.max(0, inFlightCount - 1);
  }
}

/**
 * Handles a native nammaspot://auth-callback URL once per unique callback URL and caches
 * the in-flight/resolved Promise so duplicate listeners (e.g., useAuth + auth.tsx or
 * getLaunchUrl + appUrlOpen) share the exact same result without reusing PKCE codes.
 */
export function handleNativeAuthCallbackUrl(
  url: string | undefined,
): Promise<NativeAuthCallbackResult> {
  if (!isNativeAuthCallbackUrl(url)) {
    return Promise.resolve({ status: 'ignored' });
  }

  const existing = callbackPromiseCache.get(url);
  if (existing) {
    return existing;
  }

  if (callbackPromiseCache.size >= MAX_CACHED_CALLBACKS) {
    const oldestKey = callbackPromiseCache.keys().next().value;
    if (oldestKey) {
      callbackPromiseCache.delete(oldestKey);
    }
  }

  const promise = processNativeAuthCallbackUrl(url);
  callbackPromiseCache.set(url, promise);
  return promise;
}

/**
 * Registers a single app-wide Capacitor deep-link listener so Google OAuth callbacks still
 * complete if Android restarts the WebView on `/` instead of `/auth`.
 */
export function ensureGlobalNativeAuthListener(): void {
  if (globalListenerInitialized || typeof window === 'undefined') return;
  if (!Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable('App')) return;

  globalListenerInitialized = true;

  void App.getLaunchUrl()
    .then((launch) => {
      if (launch?.url && isNativeAuthCallbackUrl(launch.url)) {
        void handleNativeAuthCallbackUrl(launch.url);
      }
    })
    .catch(() => {});

  void App.addListener('appUrlOpen', ({ url }) => {
    if (isNativeAuthCallbackUrl(url)) {
      void handleNativeAuthCallbackUrl(url);
    }
  }).catch(() => {
    globalListenerInitialized = false;
  });
}
