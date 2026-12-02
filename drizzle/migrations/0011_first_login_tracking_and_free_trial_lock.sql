-- Migration 0011: First-time login date tracking & free-user search expiration lock
-- Anchors each free user's trial window to their first website login date (first_login_at)
-- and blocks search access once they cross subscription_settings.trial_duration_days.

ALTER TABLE public.subscription_access
  ADD COLUMN IF NOT EXISTS first_login_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_login_at timestamptz;

-- Backfill existing subscription_access rows using the earliest known timestamp
UPDATE public.subscription_access sa
SET
  first_login_at = COALESCE(sa.first_login_at, u.created_at, now()),
  last_login_at = COALESCE(sa.last_login_at, u.last_sign_in_at, sa.first_login_at, u.created_at, now())
FROM auth.users u
WHERE u.id = sa.user_id
  AND (sa.first_login_at IS NULL OR sa.last_login_at IS NULL);

-- Create subscription_access rows for any existing users who do not have one yet
INSERT INTO public.subscription_access (user_id, first_login_at, last_login_at, trial_ends_at)
SELECT
  u.id,
  COALESCE(u.last_sign_in_at, u.created_at, now()),
  COALESCE(u.last_sign_in_at, u.created_at, now()),
  COALESCE(u.last_sign_in_at, u.created_at, now())
    + make_interval(days => COALESCE((SELECT trial_duration_days FROM public.subscription_settings WHERE id = true LIMIT 1), 2))
FROM auth.users u
WHERE NOT EXISTS (
  SELECT 1 FROM public.subscription_access sa WHERE sa.user_id = u.id
);

-- Record a user's login: sets first_login_at ONLY on the very first login,
-- and updates last_login_at on every returning login.
CREATE OR REPLACE FUNCTION public.record_user_login()
RETURNS TABLE (
  first_login_at timestamptz,
  last_login_at timestamptz,
  trial_duration_days integer,
  free_trial_ends_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_days integer := 2;
  v_first timestamptz;
  v_last timestamptz;
BEGIN
  IF v_uid IS NULL THEN
    RETURN;
  END IF;

  SELECT COALESCE(ss.trial_duration_days, 2)
  INTO v_days
  FROM public.subscription_settings ss
  WHERE ss.id = true
  LIMIT 1;

  v_days := GREATEST(COALESCE(v_days, 2), 0);

  INSERT INTO public.subscription_access (
    user_id,
    first_login_at,
    last_login_at,
    trial_ends_at
  )
  VALUES (
    v_uid,
    now(),
    now(),
    now() + make_interval(days => v_days)
  )
  ON CONFLICT (user_id) DO UPDATE
  SET
    first_login_at = COALESCE(public.subscription_access.first_login_at, now()),
    last_login_at = now(),
    trial_ends_at = COALESCE(public.subscription_access.first_login_at, now()) + make_interval(days => v_days)
  RETURNING
    public.subscription_access.first_login_at,
    public.subscription_access.last_login_at
  INTO v_first, v_last;

  RETURN QUERY
  SELECT
    v_first,
    v_last,
    v_days,
    v_first + make_interval(days => v_days);
END;
$$;

REVOKE ALL ON FUNCTION public.record_user_login() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_user_login() TO authenticated;

-- Update can_use_subscription_app() so free users are evaluated strictly against
-- first_login_at + subscription_settings.trial_duration_days.
-- Admins and active paid subscribers always bypass the free-trial limit.
CREATE OR REPLACE FUNCTION public.can_use_subscription_app()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_days integer := 2;
  v_sub_ends timestamptz;
  v_first_login timestamptz;
  v_user_created timestamptz;
  v_anchor timestamptz;
BEGIN
  IF v_uid IS NULL THEN
    RETURN false;
  END IF;

  -- Admins always have unrestricted access
  IF public.has_role(v_uid, 'admin') THEN
    RETURN true;
  END IF;

  SELECT COALESCE(ss.trial_duration_days, 2)
  INTO v_days
  FROM public.subscription_settings ss
  WHERE ss.id = true
  LIMIT 1;

  v_days := GREATEST(COALESCE(v_days, 2), 0);

  SELECT sa.subscription_ends_at, sa.first_login_at
  INTO v_sub_ends, v_first_login
  FROM public.subscription_access sa
  WHERE sa.user_id = v_uid
  LIMIT 1;

  -- Active paid subscribers always have unrestricted access
  IF v_sub_ends IS NOT NULL AND v_sub_ends > now() THEN
    RETURN true;
  END IF;

  -- Anchor free-user countdown to first_login_at (fallback to auth.users.created_at)
  IF v_first_login IS NULL THEN
    SELECT u.created_at INTO v_user_created
    FROM auth.users u
    WHERE u.id = v_uid;
    v_anchor := COALESCE(v_user_created, now());
  ELSE
    v_anchor := v_first_login;
  END IF;

  RETURN (v_anchor + make_interval(days => v_days)) > now();
END;
$$;

REVOKE ALL ON FUNCTION public.can_use_subscription_app() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_use_subscription_app() TO authenticated;
