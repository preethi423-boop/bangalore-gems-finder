// Wraps the main map route (src/routes/index.tsx), syncs exploration access
// with src/lib/access-session.ts, and provides device-verified + free-trial
// access state (effectiveTier, canSearch, isFreeTrialExpired, deviceMismatch)
// plus the Premium Search subscription popup to child components.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Link } from '@tanstack/react-router';
import { Lock, Sparkles, X } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useSubscription } from '@/hooks/useSubscription';
import { useDeviceAccess } from '@/hooks/useDeviceAccess';
import { updateExplorationAccess } from '@/lib/access-session';
import { formatTrialCountdown } from '@/lib/subscription';
import type { EffectiveTier } from '@/lib/device-access.functions';

export interface SearchAccessContextValue {
  effectiveTier: EffectiveTier;
  canSearch: boolean;
  isPaidAccount: boolean;
  isFreeTrialExpired: boolean;
  trialDurationDays: number;
  firstLoginAt: string | null;
  deviceMismatch: boolean;
  registeredDeviceLabel: string | null;
  isLoading: boolean;
  openPremiumSearchPopup: () => void;
}

const SearchAccessContext = createContext<SearchAccessContextValue>({
  effectiveTier: 'free',
  canSearch: false,
  isPaidAccount: false,
  isFreeTrialExpired: false,
  trialDurationDays: 2,
  firstLoginAt: null,
  deviceMismatch: false,
  registeredDeviceLabel: null,
  isLoading: false,
  openPremiumSearchPopup: () => {},
});

export function useSearchAccess(): SearchAccessContextValue {
  return useContext(SearchAccessContext);
}

interface SubscriptionGateProps {
  children: ReactNode;
  /** Set true if you want to allow browsing the map while restricting only place/location search. */
  allowFreeMapView?: boolean;
}

export function SubscriptionGate({
  children,
  allowFreeMapView = true,
}: SubscriptionGateProps) {
  const { session, isAdmin: authIsAdmin } = useAuth();
  const subQuery = useSubscription(session?.user?.id, session?.user?.created_at);
  const access = useDeviceAccess();
  const [now, setNow] = useState(() => Date.now());
  const [premiumPopupOpen, setPremiumPopupOpen] = useState(false);
  const autoShownExpiredRef = useRef(false);

  const paidMode = subQuery.data?.settings?.paid_mode === true;
  const trialDurationDays =
    subQuery.data?.trialDurationDays ?? subQuery.data?.settings?.trial_duration_days ?? 2;
  const firstLoginAt = subQuery.data?.firstLoginAt ?? null;
  const isAdmin =
    Boolean(subQuery.data?.admin) || authIsAdmin || access.effectiveTier === 'admin';
  const isPaidUser = Boolean(subQuery.data?.isPaidUser) || access.isPaidAccount;
  const bypassTrial = isAdmin || isPaidUser;
  const deviceMismatch = Boolean(session) && !isAdmin && access.deviceMismatch;

  const trialEndsAtMs = !bypassTrial ? (subQuery.data?.trialEndsAtMs ?? null) : null;
  const showTrialBanner = Boolean(
    session && !bypassTrial && !deviceMismatch && trialEndsAtMs !== null,
  );
  const remainingTrialMs = trialEndsAtMs !== null ? Math.max(0, trialEndsAtMs - now) : 0;
  const isFreeTrialActive = showTrialBanner && remainingTrialMs > 0;
  const isFreeTrialExpired = showTrialBanner && remainingTrialMs <= 0;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;
  const showFreeTrialActiveBanner = isFreeTrialActive && remainingTrialMs <= ONE_DAY_MS;
  const shouldRenderTrialBanner = showFreeTrialActiveBanner || isFreeTrialExpired;
  useEffect(() => {
    if (!showTrialBanner || trialEndsAtMs === null) return;
    setNow(Date.now());
    if (trialEndsAtMs <= Date.now()) return;
    const interval = window.setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= trialEndsAtMs) {
        window.clearInterval(interval);
      }
    }, 1000);
    return () => window.clearInterval(interval);
  }, [showTrialBanner, trialEndsAtMs]);

  // Automatically display the premium subscription popup once when a free user's trial has expired
  useEffect(() => {
    if (isFreeTrialExpired) {
      if (!autoShownExpiredRef.current) {
        autoShownExpiredRef.current = true;
        setPremiumPopupOpen(true);
      }
    } else {
      autoShownExpiredRef.current = false;
      setPremiumPopupOpen(false);
    }
  }, [isFreeTrialExpired]);

  const openPremiumSearchPopup = useCallback(() => {
    setPremiumPopupOpen(true);
  }, []);

  // Free users who cross trial_duration_days from their first login date are always blocked from search
  const canExplore = subQuery.isLoading
    ? false
    : isAdmin
      ? true
      : isPaidUser
        ? !deviceMismatch
        : session
          ? !deviceMismatch && !isFreeTrialExpired && (isFreeTrialActive || (!paidMode && Boolean(subQuery.data?.allowed)))
          : !paidMode;

  const deadline = isAdmin
    ? Infinity
    : isPaidUser
      ? (subQuery.data?.deadline ?? Infinity)
      : session && trialEndsAtMs !== null
        ? trialEndsAtMs
        : !paidMode
          ? Infinity
          : (subQuery.data?.deadline ?? 0);

  // Sync access-session immediately so explorationSignal() allows or aborts place details,
  // nearby queries, and routes as soon as access is verified.
  if (!subQuery.isLoading) {
    updateExplorationAccess(canExplore, deadline);
  }

  useEffect(() => {
    if (!subQuery.isLoading) {
      updateExplorationAccess(canExplore, deadline);
    }
  }, [subQuery.isLoading, canExplore, deadline]);

  const effectiveTier: EffectiveTier = isAdmin
    ? 'admin'
    : isFreeTrialExpired || deviceMismatch
      ? 'free'
      : !paidMode
        ? 'paid'
        : session &&
            (access.effectiveTier === 'paid' ||
              isPaidUser ||
              isFreeTrialActive ||
              subQuery.data?.allowed)
          ? 'paid'
          : 'free';

  const isPaidAccount = Boolean(session) && isPaidUser;
  const registeredDeviceLabel = session ? access.registeredDeviceLabel : null;
  const isAccessLoading = subQuery.isLoading || (Boolean(session) && paidMode && access.isLoading);

  const value = useMemo<SearchAccessContextValue>(
    () => ({
      effectiveTier,
      canSearch: canExplore,
      isPaidAccount,
      isFreeTrialExpired,
      trialDurationDays,
      firstLoginAt,
      deviceMismatch,
      registeredDeviceLabel,
      isLoading: isAccessLoading,
      openPremiumSearchPopup,
    }),
    [
      effectiveTier,
      canExplore,
      isPaidAccount,
      isFreeTrialExpired,
      trialDurationDays,
      firstLoginAt,
      deviceMismatch,
      registeredDeviceLabel,
      isAccessLoading,
      openPremiumSearchPopup,
    ],
  );

  if (subQuery.isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-sm text-muted-foreground">
        Loading Namma Spot...
      </div>
    );
  }

  return (
    <SearchAccessContext.Provider value={value}>
      {/* Banner shown when a paid user logs in on a device other than their payment-made device */}
      {value.deviceMismatch && (
        <div
          role="alert"
          className="w-full border-b border-amber-500/40 bg-amber-950/90 px-4 py-3 text-sm text-amber-100"
        >
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-semibold text-amber-200">
                Free User Mode (Unrecognized Device):{' '}
              </span>
              Your paid subscription is registered to{' '}
              <span className="font-medium text-white">
                {value.registeredDeviceLabel || 'your payment device'}
              </span>
              . Location and place search is restricted on this device to prevent account sharing.
            </div>
            <Link
              to="/subscription"
              className="rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-300"
            >
              View plan
            </Link>
          </div>
        </div>
      )}

      {/* First-login-based free trial countdown banner (always bypassed for admin and paid users) */}
      {showTrialBanner && shouldRenderTrialBanner && (
        <div
          role="status"
          className={`w-full border-b px-4 py-2.5 text-xs sm:text-sm ${
            isFreeTrialActive
              ? 'border-teal-500/30 bg-slate-900/95 text-teal-100'
              : 'border-amber-500/40 bg-amber-950/90 text-amber-100'
          }`}
        >
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2">
            <div>
              {isFreeTrialActive ? (
                <>
                  <span className="font-semibold text-teal-300">Free Trial Active: </span>
                  <span className="font-mono font-semibold text-white">
                    {formatTrialCountdown(remainingTrialMs)}
                  </span>{' '}
                  remaining (started from your first login date).
                </>
              ) : (
                <>
                  <span className="font-semibold text-amber-200">Free Period Ended: </span>
                  Your {trialDurationDays}-day free access has expired. Subscribe for premium search
                  to continue.
                </>
              )}
            </div>
            <Link
              to="/subscription"
              className={`rounded-lg px-3 py-1 text-xs font-semibold ${
                isFreeTrialActive
                  ? 'bg-teal-500 text-slate-950 hover:bg-teal-400'
                  : 'bg-amber-400 text-slate-950 hover:bg-amber-300'
              }`}
            >
              {isFreeTrialActive ? 'Upgrade plan' : 'Subscribe for Premium Search'}
            </Link>
          </div>
        </div>
      )}

      {/* Popup modal shown when a free user crosses the free duration and tries to search */}
      {premiumPopupOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="premium-search-popup-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 px-4 backdrop-blur-sm"
        >
          <div className="relative w-full max-w-md rounded-2xl border border-amber-500/35 bg-slate-900 p-6 text-slate-100 shadow-2xl">
            <button
              type="button"
              onClick={() => setPremiumPopupOpen(false)}
              aria-label="Close popup"
              className="absolute right-3.5 top-3.5 rounded-full p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
              <Lock className="h-5 w-5" />
            </div>

            <h2 id="premium-search-popup-title" className="text-lg font-semibold text-white">
              Subscribe for Premium Search
            </h2>

            <p className="mt-2 text-sm leading-relaxed text-slate-300">
              Your{' '}
              <span className="font-semibold text-white">
                {trialDurationDays}-{trialDurationDays === 1 ? 'day' : 'days'}
              </span>{' '}
              free access period (started from your first login
              {firstLoginAt
                ? ` on ${new Date(firstLoginAt).toLocaleDateString('en-IN', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                  })}`
                : ''}
              ) has ended. All place and location searches are now disabled for free accounts.
            </p>

            <p className="mt-2 text-sm leading-relaxed text-slate-300">
              Please subscribe to a Premium plan to unlock unlimited search across Bengaluru and
              nearby areas.
            </p>

            <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setPremiumPopupOpen(false)}
                className="rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-sm font-medium text-slate-200 transition hover:bg-slate-700"
              >
                Close
              </button>
              <Link
                to="/subscription"
                onClick={() => setPremiumPopupOpen(false)}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-teal-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-teal-400"
              >
                <Sparkles className="h-4 w-4" />
                Subscribe for Premium Search
              </Link>
            </div>
          </div>
        </div>
      )}

      {allowFreeMapView || value.canSearch ? (
        children
      ) : (
        <div className="flex min-h-[60vh] items-center justify-center p-6">
          <div className="max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 text-center text-slate-100">
            <h2 className="text-lg font-semibold">Subscription required on this device</h2>
            <p className="mt-2 text-sm text-slate-400">
              Sign in with Google and subscribe from this device to search locations and places.
            </p>
            <div className="mt-5 flex justify-center gap-3">
              {!session ? (
                <Link
                  to="/auth"
                  className="rounded-xl bg-white px-4 py-2 text-sm font-semibold text-slate-900"
                >
                  Continue with Google
                </Link>
              ) : (
                <Link
                  to="/subscription"
                  className="rounded-xl bg-teal-500 px-4 py-2 text-sm font-semibold text-slate-950"
                >
                  Subscribe on this device
                </Link>
              )}
            </div>
          </div>
        </div>
      )}
    </SearchAccessContext.Provider>
  );
}
