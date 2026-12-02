// Wrap your location/place search bar in src/routes/index.tsx with this component
// or use useSearchAccess() directly before triggering Google Places search.

import type { ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { useAuth } from '@/hooks/useAuth';
import { useSearchAccess } from '@/components/SubscriptionGate';

interface SearchRestrictionGuardProps {
  children: ReactNode;
}

export function SearchRestrictionGuard({ children }: SearchRestrictionGuardProps) {
  const { session } = useAuth();
  const {
    canSearch,
    isFreeTrialExpired,
    trialDurationDays,
    deviceMismatch,
    registeredDeviceLabel,
    isLoading,
    openPremiumSearchPopup,
  } = useSearchAccess();

  if (isLoading) {
    return (
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 px-4 py-3 text-sm text-slate-400">
        Verifying device access...
      </div>
    );
  }

  if (canSearch) {
    return <>{children}</>;
  }

  return (
    <div className="rounded-xl border border-amber-500/35 bg-slate-900/95 p-4 text-sm text-slate-200 shadow-lg">
      {deviceMismatch ? (
        <>
          <p className="font-semibold text-amber-300">
            Location &amp; place search is disabled on this device
          </p>
          <p className="mt-1 text-xs leading-relaxed text-slate-300">
            This Google account&apos;s paid plan is linked to{' '}
            <span className="font-medium text-white">
              {registeredDeviceLabel || 'the device where payment was made'}
            </span>
            . On any other device, your account runs as a <strong>Free user</strong> and cannot
            search locations or places.
          </p>
        </>
      ) : !session ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-300">
            Sign in with your Google account to unlock location and place search.
          </p>
          <Link
            to="/auth"
            className="rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-100"
          >
            Continue with Google
          </Link>
        </div>
      ) : isFreeTrialExpired ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-300">
            Your <strong>{trialDurationDays}-day</strong> free period has ended. Subscribe for
            premium search to continue searching locations and places.
          </p>
          <button
            type="button"
            onClick={openPremiumSearchPopup}
            className="rounded-lg bg-teal-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-teal-400"
          >
            Subscribe for Premium Search
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-300">
            You are currently on the <strong>Free</strong> plan. Subscribe on this device to search
            locations and places.
          </p>
          <Link
            to="/subscription"
            className="rounded-lg bg-teal-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-teal-400"
          >
            Upgrade to unlock search
          </Link>
        </div>
      )}
    </div>
  );
}
