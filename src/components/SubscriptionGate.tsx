// Wraps the main map route (src/routes/index.tsx) and provides device-verified
// access state (effectiveTier, canSearch, deviceMismatch) to child components.

import { createContext, useContext, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { useAuth } from '@/hooks/useAuth';
import { useDeviceAccess } from '@/hooks/useDeviceAccess';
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
  const { session } = useAuth();
  const access = useDeviceAccess();

  const value: SearchAccessContextValue = {
    effectiveTier: session ? access.effectiveTier : 'free',
    canSearch: session ? access.canSearch : false,
    isPaidAccount: session ? access.isPaidAccount : false,
    deviceMismatch: session ? access.deviceMismatch : false,
    registeredDeviceLabel: session ? access.registeredDeviceLabel : null,
    isLoading: Boolean(session) && access.isLoading,
  };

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
