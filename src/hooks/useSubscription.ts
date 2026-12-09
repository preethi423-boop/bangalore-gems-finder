import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useEffect, useState } from "react";
import {
  getFirstLoginTrialEndsAt,
  hasActivePaidSubscription,
  hasSubscriptionAccess,
} from "@/lib/subscription";

export function useSubscription(userId?: string, userCreatedAt?: string | null) {
  const [now, setNow] = useState(0);
  const query = useQuery({
    queryKey: ["subscription-access", userId ?? "public"],
    refetchInterval: 15000,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const { data: settings, error } = await supabase.rpc("get_subscription_settings").maybeSingle();
      if (error) throw error;
      const { data: access, error: accessError } = userId
        ? await supabase.from("subscription_access").select("*").eq("user_id", userId).maybeSingle()
        : { data: null, error: null };
      if (accessError) throw accessError;
      const { data: allowed, error: allowedError } = await supabase.rpc("can_use_subscription_app");
      if (allowedError) throw allowedError;
      const { data: admin, error: roleError } = userId
        ? await supabase.rpc("has_role", { _user_id: userId, _role: "admin" })
        : { data: false, error: null };
      if (roleError) throw roleError;
      return { settings, access, admin: admin === true, allowed: allowed === true };
    },
  });

  const currentNow = now || Date.now();
  const paidMode = query.data?.settings?.paid_mode === true;
  const isAdmin = query.data?.admin === true;
  const accessRow = query.data?.access as
    | ({
        first_login_at?: string | null;
        last_login_at?: string | null;
        trial_started_at?: string | null;
        trial_ends_at?: string | null;
        subscription_ends_at?: string | null;
        custom_trial_days?: number | null;
      } | null)
    | undefined;
  const isPaidUser = hasActivePaidSubscription(accessRow?.subscription_ends_at, currentNow);
  const bypassTrial = isAdmin || isPaidUser;
  const globalTrialDurationDays = query.data?.settings?.trial_duration_days ?? 2;
  const trialDurationDays =
    typeof accessRow?.custom_trial_days === "number" && Number.isFinite(accessRow.custom_trial_days)
      ? accessRow.custom_trial_days
      : globalTrialDurationDays;

  // Anchor the free period to the user's first website login date
  const firstLoginAt =
    accessRow?.first_login_at ?? accessRow?.trial_started_at ?? userCreatedAt ?? null;

  const firstLoginTrialEndsAt = !bypassTrial
    ? getFirstLoginTrialEndsAt(firstLoginAt, trialDurationDays)
    : null;
  const storedTrialEndsAt =
    !bypassTrial && accessRow?.trial_ends_at
      ? Date.parse(accessRow.trial_ends_at) || null
      : null;
  const trialEndsAtMs = !bypassTrial ? (firstLoginTrialEndsAt ?? storedTrialEndsAt) : null;

  const isFreeTrialActive = Boolean(
    userId && !bypassTrial && trialEndsAtMs !== null && trialEndsAtMs > currentNow,
  );
  const isFreeTrialExpired = Boolean(
    userId && !bypassTrial && trialEndsAtMs !== null && trialEndsAtMs <= currentNow,
  );

  const deadline = isAdmin
    ? Infinity
    : isPaidUser
      ? Date.parse(accessRow!.subscription_ends_at!)
      : userId && trialEndsAtMs !== null
        ? trialEndsAtMs
        : !paidMode
          ? Infinity
          : 0;

  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const delay = Math.max(0, deadline - Date.now());
    const timer = Number.isFinite(delay)
      ? window.setTimeout(tick, Math.min(delay, 2147483647))
      : undefined;
    window.addEventListener("focus", tick);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("focus", tick);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [deadline]);

  const hasAccess = hasSubscriptionAccess(
    {
      paidMode,
      admin: isAdmin,
      trialEndsAt: accessRow?.trial_ends_at,
      subscriptionEndsAt: accessRow?.subscription_ends_at,
      firstLoginTrialEndsAt,
    },
    currentNow,
  );

  // Free users who cross trial_duration_days from their first login date are always blocked from search
  const allowed =
    isAdmin ||
    isPaidUser ||
    (userId
      ? !isFreeTrialExpired && (isFreeTrialActive || (!paidMode && hasAccess))
      : !paidMode);

  return {
    ...query,
    data: query.data
      ? {
          ...query.data,
          allowed,
          deadline,
          isPaidUser,
          bypassTrial,
          firstLoginAt,
          trialDurationDays,
          trialEndsAtMs,
          isFreeTrialActive,
          isFreeTrialExpired,
        }
      : undefined,
  };
}
