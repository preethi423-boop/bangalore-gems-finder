-- Migration 0013: Flexible admin-editable free days (1..365 global, 0..365 per-user override)
-- and admin-to-user notifications (broadcast to all users or targeted to a specific user).

-- 1. Relax subscription_settings.trial_duration_days constraint from 1..15 to 1..365
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'subscription_settings'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%trial_duration_days%'
  LOOP
    EXECUTE format('ALTER TABLE public.subscription_settings DROP CONSTRAINT %I', r.conname);
  END LOOP;
END $$;

ALTER TABLE public.subscription_settings
  ADD CONSTRAINT subscription_settings_trial_duration_days_check
  CHECK (trial_duration_days BETWEEN 1 AND 365);

-- 2. Optional per-user custom free days override on subscription_access
ALTER TABLE public.subscription_access
  ADD COLUMN IF NOT EXISTS first_login_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_login_at timestamptz,
  ADD COLUMN IF NOT EXISTS custom_trial_days integer;

DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'subscription_access'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%custom_trial_days%'
  LOOP
    EXECUTE format('ALTER TABLE public.subscription_access DROP CONSTRAINT %I', r.conname);
  END LOOP;
END $$;

ALTER TABLE public.subscription_access
  ADD CONSTRAINT subscription_access_custom_trial_days_check
  CHECK (custom_trial_days IS NULL OR custom_trial_days BETWEEN 0 AND 365);

-- 3. Update record_user_login() to respect per-user custom_trial_days when set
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
  v_global_days integer := 2;
  v_effective_days integer := 2;
  v_first timestamptz;
  v_last timestamptz;
BEGIN
  IF v_uid IS NULL THEN
    RETURN;
  END IF;

  SELECT COALESCE(ss.trial_duration_days, 2)
  INTO v_global_days
  FROM public.subscription_settings ss
  WHERE ss.id = true
  LIMIT 1;

  v_global_days := GREATEST(COALESCE(v_global_days, 2), 0);

  INSERT INTO public.subscription_access (
    user_id,
    trial_started_at,
    first_login_at,
    last_login_at,
    trial_ends_at
  )
  VALUES (
    v_uid,
    now(),
    now(),
    now(),
    now() + make_interval(days => v_global_days)
  )
  ON CONFLICT (user_id) DO UPDATE
  SET
    first_login_at = COALESCE(public.subscription_access.first_login_at, public.subscription_access.trial_started_at, now()),
    last_login_at = now(),
    trial_ends_at = COALESCE(public.subscription_access.first_login_at, public.subscription_access.trial_started_at, now())
      + make_interval(days => COALESCE(public.subscription_access.custom_trial_days, v_global_days))
  RETURNING
    public.subscription_access.first_login_at,
    public.subscription_access.last_login_at,
    COALESCE(public.subscription_access.custom_trial_days, v_global_days)
  INTO v_first, v_last, v_effective_days;

  RETURN QUERY
  SELECT
    v_first,
    v_last,
    v_effective_days,
    v_first + make_interval(days => v_effective_days);
END;
$$;

REVOKE ALL ON FUNCTION public.record_user_login() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_user_login() TO authenticated;

-- 4. Update can_use_subscription_app() to respect per-user custom_trial_days when set
CREATE OR REPLACE FUNCTION public.can_use_subscription_app()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_global_days integer := 2;
  v_custom_days integer;
  v_effective_days integer := 2;
  v_sub_ends timestamptz;
  v_first_login timestamptz;
  v_user_created timestamptz;
  v_anchor timestamptz;
BEGIN
  IF v_uid IS NULL THEN
    RETURN false;
  END IF;

  IF public.has_role(v_uid, 'admin') THEN
    RETURN true;
  END IF;

  SELECT COALESCE(ss.trial_duration_days, 2)
  INTO v_global_days
  FROM public.subscription_settings ss
  WHERE ss.id = true
  LIMIT 1;

  v_global_days := GREATEST(COALESCE(v_global_days, 2), 0);

  SELECT
    sa.subscription_ends_at,
    COALESCE(sa.first_login_at, sa.trial_started_at),
    sa.custom_trial_days
  INTO v_sub_ends, v_first_login, v_custom_days
  FROM public.subscription_access sa
  WHERE sa.user_id = v_uid
  LIMIT 1;

  IF v_sub_ends IS NOT NULL AND v_sub_ends > now() THEN
    RETURN true;
  END IF;

  v_effective_days := GREATEST(COALESCE(v_custom_days, v_global_days), 0);

  IF v_first_login IS NULL THEN
    SELECT u.created_at INTO v_user_created FROM auth.users u WHERE u.id = v_uid;
    v_anchor := COALESCE(v_user_created, now());
  ELSE
    v_anchor := v_first_login;
  END IF;

  RETURN (v_anchor + make_interval(days => v_effective_days)) > now();
END;
$$;

REVOKE ALL ON FUNCTION public.can_use_subscription_app() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_use_subscription_app() TO authenticated;

-- 5. User notifications table (broadcast to all users or targeted to a specific user)
CREATE TABLE IF NOT EXISTS public.user_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  message text NOT NULL,
  category text NOT NULL DEFAULT 'general'
    CHECK (category IN ('version_update', 'general', 'announcement', 'maintenance', 'promotion')),
  target_type text NOT NULL DEFAULT 'all'
    CHECK (target_type IN ('all', 'specific')),
  target_user_id uuid NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  target_user_email text NULL,
  target_user_name text NULL,
  app_version text NULL,
  action_url text NULL,
  action_label text NULL,
  is_active boolean NOT NULL DEFAULT true,
  expires_at timestamptz NULL,
  created_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT user_notifications_target_check CHECK (
    (target_type = 'all' AND target_user_id IS NULL)
    OR (target_type = 'specific' AND target_user_id IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_user_notifications_active_created
  ON public.user_notifications (is_active, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_notifications_target_user
  ON public.user_notifications (target_user_id, created_at DESC)
  WHERE target_user_id IS NOT NULL;

-- 6. Read/dismiss receipts per user
CREATE TABLE IF NOT EXISTS public.user_notification_reads (
  notification_id uuid NOT NULL REFERENCES public.user_notifications(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  read_at timestamptz NOT NULL DEFAULT now(),
  dismissed_at timestamptz NULL,
  PRIMARY KEY (notification_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_user_notification_reads_user
  ON public.user_notification_reads (user_id, read_at DESC);

-- 7. Row Level Security
ALTER TABLE public.user_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_notification_reads ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage user notifications" ON public.user_notifications;
CREATE POLICY "Admins manage user notifications"
  ON public.user_notifications
  FOR ALL
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Authenticated users read their notifications" ON public.user_notifications;
CREATE POLICY "Authenticated users read their notifications"
  ON public.user_notifications
  FOR SELECT
  TO authenticated
  USING (
    is_active = true
    AND (expires_at IS NULL OR expires_at > now())
    AND (target_type = 'all' OR target_user_id = auth.uid())
  );

DROP POLICY IF EXISTS "Public users read broadcast notifications" ON public.user_notifications;
CREATE POLICY "Public users read broadcast notifications"
  ON public.user_notifications
  FOR SELECT
  TO anon
  USING (
    is_active = true
    AND (expires_at IS NULL OR expires_at > now())
    AND target_type = 'all'
  );

DROP POLICY IF EXISTS "Users manage own notification reads" ON public.user_notification_reads;
CREATE POLICY "Users manage own notification reads"
  ON public.user_notification_reads
  FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Admins view all notification reads" ON public.user_notification_reads;
CREATE POLICY "Admins view all notification reads"
  ON public.user_notification_reads
  FOR SELECT
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

GRANT SELECT ON public.user_notifications TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.user_notifications TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_notification_reads TO authenticated;
