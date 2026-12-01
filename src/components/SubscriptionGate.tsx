// Wraps the main map route (src/routes/index.tsx), syncs exploration access
// with src/lib/access-session.ts, and provides device-verified access state
// (effectiveTier, canSearch, deviceMismatch) to child components.

import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { useAuth } from '@/hooks/useAuth';
import { useSubscription } from '@/hooks/useSubscription';
import { useDeviceAccess } from '@/hooks/useDeviceAccess';
import { updateExplorationAccess } from '@/lib/access-session';
import type { EffectiveTier } from '@/lib/device-access.functions';

export interface SearchAccessContextValue {
  effectiveTier: EffectiveTier;
  canSearch: boolean;
  isPaidAccount: boolean;
  deviceMismatch: boolean;
  registeredDeviceLabel: string | null;
  isLoading: boolean;
}

const SearchAccessContext = createContext<SearchAccessContextValue>({
  effectiveTier: 'free',
  canSearch: false,
  isPaidAccount: false,
  deviceMismatch: false,
  registeredDeviceLabel: null,
  isLoading: false,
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
  const subQuery = useSubscription(session?.user?.id);
  const access = useDeviceAccess();

  const paidMode = subQuery.data?.settings?.paid_mode === true;
  const isAdmin =
    Boolean(subQuery.data?.admin) || authIsAdmin || access.effectiveTier === 'admin';
  const deviceMismatch = Boolean(session) && !isAdmin && access.deviceMismatch;

  const canExplore = subQuery.isLoading
    ? false
    : !paidMode
      ? true
      : isAdmin
        ? true
        : !deviceMismatch && (Boolean(subQuery.data?.allowed) || access.canSearch);

  const deadline = !paidMode || isAdmin ? Infinity : (subQuery.data?.deadline ?? Infinity);

  // Sync access-session immediately so explorationSignal() allows place details,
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
    : !paidMode
      ? 'paid'
      : deviceMismatch
        ? 'free'
        : session && (access.effectiveTier === 'paid' || subQuery.data?.allowed)
          ? 'paid'
          : 'free';

  const value: SearchAccessContextValue = {
    effectiveTier,
    canSearch: canExplore,
    isPaidAccount: Boolean(session) && (access.isPaidAccount || Boolean(subQuery.data?.allowed)),
    deviceMismatch,
    registeredDeviceLabel: session ? access.registeredDeviceLabel : null,
    isLoading: subQuery.isLoading || (Boolean(session) && paidMode && access.isLoading),
  };

  if (subQuery.isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-sm text-muted-foreground">
        Loading Namma Spot…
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
