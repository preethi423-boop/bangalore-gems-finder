import { useEffect, useState } from 'react';

export const TERMS_VERSION = '2026-12-07';
export const TERMS_ACCEPTED_VERSION_KEY = 'namma_spot_terms_accepted_version';
export const TERMS_ACCEPTED_AT_KEY = 'namma_spot_terms_accepted_at';

const POLICY_LINKS = {
  googleTerms: 'https://policies.google.com/terms',
  mapsAdditionalTerms: 'https://www.google.com/help/terms_maps/',
  googlePrivacy: 'https://policies.google.com/privacy',
  mapsUgc: 'https://support.google.com/contributionpolicy/answer/7422880?hl=en',
  reportMaps: 'https://support.google.com/maps/answer/16109801?hl=en',
  reviewScams: 'https://support.google.com/maps/answer/14014039?hl=en',
} as const;

export function hasAcceptedCurrentTerms(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(TERMS_ACCEPTED_VERSION_KEY) === TERMS_VERSION;
  } catch {
    return false;
  }
}

export function recordTermsAcceptance(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TERMS_ACCEPTED_VERSION_KEY, TERMS_VERSION);
    window.localStorage.setItem(TERMS_ACCEPTED_AT_KEY, new Date().toISOString());
  } catch {
    // Ignore storage access errors (private browsing / quota)
  }
}

function TermsBody() {
  return (
    <div className="space-y-3 text-xs leading-relaxed text-slate-300">
      <p>
        Before signing in to <span className="font-semibold text-white">Namma Spot</span> (
        <span className="text-slate-200">godinexus.com</span>), issued by the{' '}
        <span className="font-semibold text-white">Godinexus Team</span>, please review and accept
        these Terms &amp; Conditions, Data Disclaimer, and Google Maps compliance requirements.
      </p>

      <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-amber-100">
        <p className="font-semibold text-amber-200">Data Responsibility Disclaimer</p>
        <p className="mt-1 text-amber-100/90">
          Place listings, ratings, reviews, photos, business hours, pricing, parking, EV charging,
          road information, routes, and navigation data shown on this platform are sourced from
          Google Maps, third-party services, and user-generated contributions. The{' '}
          <span className="font-semibold">Godinexus Team</span> does not own, verify, or guarantee
          the accuracy, completeness, authenticity, availability, or timeliness of such data and is{' '}
          <span className="font-semibold">not responsible or liable</span> for any third-party or
          user-submitted content, errors, delays, safety issues, or decisions made using this
          information. Users are solely responsible for verifying details independently and for any
          content they submit.
        </p>
      </div>

      <div>
        <p className="font-semibold text-slate-100">Google &amp; Maps Policy Compliance</p>
        <p className="mt-1">
          In line with Google Maps requirements, your use of this service and any contributions to
          Google Maps must follow these policies:
        </p>
        <ul className="mt-1.5 list-disc space-y-1 pl-4">
          <li>
            <a
              href={POLICY_LINKS.googleTerms}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-sky-400 underline underline-offset-2 hover:text-sky-300"
            >
              Google Terms of Service
            </a>{' '}
            &amp;{' '}
            <a
              href={POLICY_LINKS.mapsAdditionalTerms}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-sky-400 underline underline-offset-2 hover:text-sky-300"
            >
              Google Maps Additional Terms
            </a>
            : explain what you can expect when using Google services and what is expected from you.
          </li>
          <li>
            <a
              href={POLICY_LINKS.googlePrivacy}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-sky-400 underline underline-offset-2 hover:text-sky-300"
            >
              Google Privacy Policy
            </a>
            : explains how your information is handled and how to stay in control of your data.
          </li>
          <li>
            <a
              href={POLICY_LINKS.mapsUgc}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-sky-400 underline underline-offset-2 hover:text-sky-300"
            >
              Maps User-Generated Content Policy
            </a>
            : designed to keep content on Google Maps trustworthy and reliable.
          </li>
        </ul>
      </div>

      <div>
        <p className="font-semibold text-slate-100">
          Indian Legal &amp; Regulatory Compliance (IT Rules 2021)
        </p>
        <p className="mt-1">
          Not following these terms and policies may result in removal of your content or
          restrictions on your account. Your use of the platform is also subject to the{' '}
          <span className="font-medium text-slate-200">
            Indian Information Technology Rules of 2021 (as amended) (ITR)
          </span>
          . Violations of the ITR may have legal consequences. Additionally, certain illegal
          content, synthetically generated or otherwise, may be required to be reported to the
          appropriate authorities. This mandatory reporting includes content that violates the{' '}
          <span className="font-medium text-slate-200">
            Bharatiya Nagarik Suraksha Sanhita, 2023
          </span>{' '}
          or the{' '}
          <span className="font-medium text-slate-200">
            Protection of Children from Sexual Offences Act, 2012
          </span>
          .
        </p>
      </div>

      <div>
        <p className="font-semibold text-slate-100">Guidelines for Contributing to Maps</p>
        <ul className="mt-1.5 list-disc space-y-1 pl-4">
          <li>
            <span className="font-medium text-slate-200">Post genuine reviews:</span> Reviews
            posted in exchange for a payment, deal, or discount are prohibited.
          </li>
          <li>
            <span className="font-medium text-slate-200">Share helpful media:</span> Avoid heavily
            edited photos and selfies, which are less helpful for people trying to decide where to
            go.
          </li>
          <li>
            <span className="font-medium text-slate-200">Report inappropriate content:</span> If
            you find content, a user profile, or a business listing that may violate policies,{' '}
            <a
              href={POLICY_LINKS.reportMaps}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-sky-400 underline underline-offset-2 hover:text-sky-300"
            >
              please report it
            </a>
            .
          </li>
          <li>
            <span className="font-medium text-slate-200">Beware of scams:</span> Watch out for
            messages or phone calls from people you don&apos;t know offering money in exchange for
            leaving a review.{' '}
            <a
              href={POLICY_LINKS.reviewScams}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-sky-400 underline underline-offset-2 hover:text-sky-300"
            >
              Learn more
            </a>
          </li>
        </ul>
      </div>

      <p className="text-[11px] text-slate-400">
        Issued by the Godinexus Team &middot; Version {TERMS_VERSION} &middot; Support:{' '}
        <a
          href="mailto:discover@godinexus.com"
          className="text-slate-300 underline underline-offset-2 hover:text-white"
        >
          discover@godinexus.com
        </a>
      </p>
    </div>
  );
}

type LoginTermsComplianceProps = {
  accepted: boolean;
  onAcceptedChange: (next: boolean) => void;
  disabled?: boolean;
};

export function LoginTermsCompliance({
  accepted,
  onAcceptedChange,
  disabled = false,
}: LoginTermsComplianceProps) {
  const [modalOpen, setModalOpen] = useState(false);

  useEffect(() => {
    if (!modalOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen]);

  return (
    <div className="mb-5 space-y-3">
      <div className="rounded-xl border border-slate-700/80 bg-slate-950/70 p-3.5">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-200">
            Terms, Disclaimer &amp; Compliance
          </h2>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="shrink-0 text-xs font-medium text-sky-400 underline underline-offset-2 hover:text-sky-300"
          >
            Read full view
          </button>
        </div>

        <div className="max-h-48 overflow-y-auto pr-1.5">
          <TermsBody />
        </div>
      </div>

      <label
        htmlFor="accept-godinexus-terms"
        className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-xs leading-relaxed transition ${
          accepted
            ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-100'
            : 'border-slate-700 bg-slate-800/60 text-slate-200 hover:border-slate-600'
        } ${disabled ? 'cursor-not-allowed opacity-60' : ''}`}
      >
        <input
          id="accept-godinexus-terms"
          type="checkbox"
          checked={accepted}
          disabled={disabled}
          onChange={(event) => onAcceptedChange(event.target.checked)}
          className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-500 bg-slate-900 accent-emerald-500"
        />
        <span>
          I have read and agree to the{' '}
          <span className="font-semibold text-white">Godinexus Team Terms &amp; Conditions</span>,{' '}
          <span className="font-semibold text-white">Google Maps Policies</span>, and{' '}
          <span className="font-semibold text-white">Indian IT Rules (2021)</span> compliance
          notice, and I acknowledge that the Godinexus Team is not responsible for third-party or
          user-generated map data.
        </span>
      </label>

      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="godinexus-terms-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="flex max-h-[85vh] w-full max-w-xl flex-col rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
              <div>
                <h2
                  id="godinexus-terms-modal-title"
                  className="text-base font-semibold text-white"
                >
                  Godinexus Team — Terms &amp; Disclaimer
                </h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  Namma Spot (godinexus.com) &middot; Google Maps &amp; IT Rules Compliance
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close terms dialog"
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
              >
                &#x2715;
              </button>
            </div>

            <div className="overflow-y-auto px-5 py-4">
              <TermsBody />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-800 px-5 py-3.5">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:bg-slate-800"
              >
                Close
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => {
                  onAcceptedChange(true);
                  setModalOpen(false);
                }}
                className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
              >
                Accept &amp; Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
