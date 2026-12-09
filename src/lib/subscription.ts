export const MIN_FREE_TRIAL_DAYS = 1;
export const MAX_FREE_TRIAL_DAYS = 365;

export type AccessInput = {
  paidMode: boolean;
  admin: boolean;
  trialEndsAt?: string | null;
  subscriptionEndsAt?: string | null;
  signupTrialEndsAt?: number | null;
  firstLoginTrialEndsAt?: number | null;
};

export function showAdminNavigation(signedIn: boolean, isAdmin: boolean) {
  return signedIn && isAdmin;
}

export function hasActivePaidSubscription(subscriptionEndsAt?: string | null, now = Date.now()) {
  if (!subscriptionEndsAt) return false;
  const parsed = Date.parse(subscriptionEndsAt);
  return Number.isFinite(parsed) && parsed > now;
}

export function getFirstLoginTrialEndsAt(firstLoginAt?: string | null, trialDurationDays = 2): number | null {
  if (!firstLoginAt) return null;
  const loginMs = Date.parse(firstLoginAt);
  if (!Number.isFinite(loginMs)) return null;
  const safeDays =
    Number.isFinite(trialDurationDays) && trialDurationDays >= 0 ? trialDurationDays : 2;
  return loginMs + safeDays * 24 * 60 * 60 * 1000;
}

export function getSignupTrialEndsAt(userCreatedAt?: string | null, trialDurationDays = 2): number | null {
  return getFirstLoginTrialEndsAt(userCreatedAt, trialDurationDays);
}

export function formatTrialCountdown(remainingMs: number): string {
  const clamped = Math.max(0, Math.floor(remainingMs / 1000));
  const days = Math.floor(clamped / 86400);
  const hours = Math.floor((clamped % 86400) / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const seconds = clamped % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  if (days > 0) return `${days}d ${pad(hours)}h ${pad(minutes)}m ${pad(seconds)}s`;
  if (hours > 0) return `${pad(hours)}h ${pad(minutes)}m ${pad(seconds)}s`;
  return `${pad(minutes)}m ${pad(seconds)}s`;
}

export function hasSubscriptionAccess(input: AccessInput, now = Date.now()) {
  if (input.admin) return true;
  if (hasActivePaidSubscription(input.subscriptionEndsAt, now)) return true;
  if (typeof input.firstLoginTrialEndsAt === "number" && Number.isFinite(input.firstLoginTrialEndsAt)) {
    return input.firstLoginTrialEndsAt > now;
  }
  if (!input.paidMode) return true;
  if (typeof input.signupTrialEndsAt === "number" && Number.isFinite(input.signupTrialEndsAt) && input.signupTrialEndsAt > now) {
    return true;
  }
  return Boolean(input.trialEndsAt) && Date.parse(input.trialEndsAt ?? "") > now;
}

export function validFreeTrialDays(trialDays: number): boolean {
  return (
    Number.isInteger(trialDays) &&
    trialDays >= MIN_FREE_TRIAL_DAYS &&
    trialDays <= MAX_FREE_TRIAL_DAYS
  );
}

export function validUserFreeDaysOverride(customDays: number | null): boolean {
  if (customDays === null) return true;
  return Number.isInteger(customDays) && customDays >= 0 && customDays <= MAX_FREE_TRIAL_DAYS;
}

export function validSubscriptionSettings(trialDays: number, monthly: number | null, yearly: number | null, paid: boolean) {
  return (
    validFreeTrialDays(trialDays) &&
    [monthly, yearly].every((value) => value === null || (Number.isFinite(value) && value > 0)) &&
    (!paid || (monthly !== null && yearly !== null))
  );
}
