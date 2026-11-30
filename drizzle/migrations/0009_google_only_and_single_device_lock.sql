-- Migration 0009: Google-only login & single-device payment binding
-- Run this in Supabase SQL Editor.

-- 1. Add device-binding columns to profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS payment_device_id text,
  ADD COLUMN IF NOT EXISTS payment_device_label text,
  ADD COLUMN IF NOT EXISTS payment_device_bound_at timestamptz,
  ADD COLUMN IF NOT EXISTS active_device_id text,
  ADD COLUMN IF NOT EXISTS active_session_updated_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_profiles_payment_device_id
  ON public.profiles (payment_device_id)
  WHERE payment_device_id IS NOT NULL;

-- 2. Record the device used to create/complete each payment order
ALTER TABLE public.payment_orders
  ADD COLUMN IF NOT EXISTS device_id text,
  ADD COLUMN IF NOT EXISTS device_label text;

-- 3. Audit log for cross-device login / sharing attempts (admin-visible)
CREATE TABLE IF NOT EXISTS public.device_access_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  attempted_device_id text NOT NULL,
  attempted_device_label text,
  registered_device_id text,
  event_type text NOT NULL CHECK (
    event_type IN (
      'payment_device_bound',
      'device_verified',
      'device_mismatch_downgraded_to_free',
      'admin_device_reset'
    )
  ),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_device_access_logs_user_created
  ON public.device_access_logs (user_id, created_at DESC);

ALTER TABLE public.device_access_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can read device access logs" ON public.device_access_logs;
CREATE POLICY "Admins can read device access logs"
  ON public.device_access_logs
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = auth.uid()
        AND COALESCE(p.is_admin, false) = true
    )
  );

-- 4. Bind the paying device to the user's profile on successful payment
CREATE OR REPLACE FUNCTION public.bind_payment_device(
  p_user_id uuid,
  p_device_id text,
  p_device_label text DEFAULT NULL,
  p_order_id text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_user_id IS NULL OR NULLIF(trim(p_device_id), '') IS NULL THEN
    RAISE EXCEPTION 'user_id and device_id are required to bind payment device';
  END IF;

  UPDATE public.profiles
  SET
    payment_device_id = trim(p_device_id),
    payment_device_label = COALESCE(NULLIF(trim(p_device_label), ''), payment_device_label, 'Registered payment device'),
    payment_device_bound_at = now(),
    active_device_id = trim(p_device_id),
    active_session_updated_at = now()
  WHERE id = p_user_id;

  IF p_order_id IS NOT NULL THEN
    UPDATE public.payment_orders
    SET
      device_id = trim(p_device_id),
      device_label = COALESCE(NULLIF(trim(p_device_label), ''), device_label)
    WHERE razorpay_order_id = p_order_id OR id::text = p_order_id;
  END IF;

  INSERT INTO public.device_access_logs (
    user_id,
    attempted_device_id,
    attempted_device_label,
    registered_device_id,
    event_type
  )
  VALUES (
    p_user_id,
    trim(p_device_id),
    p_device_label,
    trim(p_device_id),
    'payment_device_bound'
  );

  RETURN jsonb_build_object(
    'bound', true,
    'payment_device_id', trim(p_device_id),
    'payment_device_label', COALESCE(NULLIF(trim(p_device_label), ''), 'Registered payment device')
  );
END;
$$;

-- 5. Verify device access on login / app load / search
-- If a paid user logs in on a device other than their payment-made device,
-- this returns effective_tier = 'free', can_search = false, device_mismatch = true.
CREATE OR REPLACE FUNCTION public.verify_device_access(
  p_user_id uuid,
  p_device_id text,
  p_device_label text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_profile RECORD;
  v_clean_device_id text := NULLIF(trim(p_device_id), '');
  v_is_paid boolean := false;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN jsonb_build_object(
      'effective_tier', 'free',
      'can_search', false,
      'is_paid_account', false,
      'device_mismatch', false,
      'registered_device_label', NULL
    );
  END IF;

  SELECT
    id,
    COALESCE(is_admin, false) AS is_admin,
    subscription_ends_at,
    payment_device_id,
    payment_device_label
  INTO v_profile
  FROM public.profiles
  WHERE id = p_user_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'effective_tier', 'free',
      'can_search', false,
      'is_paid_account', false,
      'device_mismatch', false,
      'registered_device_label', NULL
    );
  END IF;

  -- Admins always retain full access
  IF v_profile.is_admin THEN
    RETURN jsonb_build_object(
      'effective_tier', 'admin',
      'can_search', true,
      'is_paid_account', true,
      'device_mismatch', false,
      'registered_device_label', v_profile.payment_device_label
    );
  END IF;

  v_is_paid := (v_profile.subscription_ends_at IS NOT NULL AND v_profile.subscription_ends_at > now());

  -- Regular unpaid user -> free tier, search restricted
  IF NOT v_is_paid THEN
    RETURN jsonb_build_object(
      'effective_tier', 'free',
      'can_search', false,
      'is_paid_account', false,
      'device_mismatch', false,
      'registered_device_label', v_profile.payment_device_label
    );
  END IF;

  -- Paid user but client did not provide a valid device ID -> treat as free
  IF v_clean_device_id IS NULL THEN
    RETURN jsonb_build_object(
      'effective_tier', 'free',
      'can_search', false,
      'is_paid_account', true,
      'device_mismatch', true,
      'registered_device_label', v_profile.payment_device_label
    );
  END IF;

  -- Legacy paid user with no bound device yet -> bind this first device
  IF v_profile.payment_device_id IS NULL THEN
    UPDATE public.profiles
    SET
      payment_device_id = v_clean_device_id,
      payment_device_label = COALESCE(NULLIF(trim(p_device_label), ''), 'Primary device'),
      payment_device_bound_at = now(),
      active_device_id = v_clean_device_id,
      active_session_updated_at = now()
    WHERE id = p_user_id;

    INSERT INTO public.device_access_logs (
      user_id,
      attempted_device_id,
      attempted_device_label,
      registered_device_id,
      event_type
    )
    VALUES (
      p_user_id,
      v_clean_device_id,
      p_device_label,
      v_clean_device_id,
      'payment_device_bound'
    );

    RETURN jsonb_build_object(
      'effective_tier', 'paid',
      'can_search', true,
      'is_paid_account', true,
      'device_mismatch', false,
      'registered_device_label', COALESCE(NULLIF(trim(p_device_label), ''), 'Primary device')
    );
  END IF;

  -- Paid user on their registered payment-made device -> full paid access
  IF v_profile.payment_device_id = v_clean_device_id THEN
    UPDATE public.profiles
    SET
      active_device_id = v_clean_device_id,
      active_session_updated_at = now()
    WHERE id = p_user_id;

    RETURN jsonb_build_object(
      'effective_tier', 'paid',
      'can_search', true,
      'is_paid_account', true,
      'device_mismatch', false,
      'registered_device_label', v_profile.payment_device_label
    );
  END IF;

  -- Paid user attempting to use a DIFFERENT device -> downgrade to free user & restrict search
  INSERT INTO public.device_access_logs (
    user_id,
    attempted_device_id,
    attempted_device_label,
    registered_device_id,
    event_type
  )
  VALUES (
    p_user_id,
    v_clean_device_id,
    p_device_label,
    v_profile.payment_device_id,
    'device_mismatch_downgraded_to_free'
  );

  RETURN jsonb_build_object(
    'effective_tier', 'free',
    'can_search', false,
    'is_paid_account', true,
    'device_mismatch', true,
    'registered_device_label', v_profile.payment_device_label
  );
END;
$$;

-- 6. Admin helper: reset a subscriber's bound device if they genuinely replace their phone
CREATE OR REPLACE FUNCTION public.admin_reset_user_device(
  p_target_user_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prev_device text;
BEGIN
  SELECT payment_device_id INTO v_prev_device
  FROM public.profiles
  WHERE id = p_target_user_id;

  UPDATE public.profiles
  SET
    payment_device_id = NULL,
    payment_device_label = NULL,
    payment_device_bound_at = NULL,
    active_device_id = NULL,
    active_session_updated_at = now()
  WHERE id = p_target_user_id;

  INSERT INTO public.device_access_logs (
    user_id,
    attempted_device_id,
    registered_device_id,
    event_type
  )
  VALUES (
    p_target_user_id,
    'admin_reset',
    v_prev_device,
    'admin_device_reset'
  );

  RETURN jsonb_build_object('reset', true, 'user_id', p_target_user_id);
END;
$$;

REVOKE ALL ON FUNCTION public.bind_payment_device(uuid, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.verify_device_access(uuid, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_reset_user_device(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bind_payment_device(uuid, text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.verify_device_access(uuid, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_reset_user_device(uuid) TO service_role;
