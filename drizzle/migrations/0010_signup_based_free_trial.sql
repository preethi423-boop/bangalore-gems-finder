-- Start free trial countdown automatically from each user's account sign-up date (auth.users.created_at)
-- and always bypass trial checks for admin and active paid users.

CREATE OR REPLACE FUNCTION public.can_use_subscription_app() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
SELECT
  NOT coalesce((SELECT paid_mode FROM public.subscription_settings WHERE id = true), false)
  OR (
    auth.uid() IS NOT NULL AND (
      -- Always bypass for admins
      public.has_role(auth.uid(), 'admin')
      -- Always bypass for active paid subscribers
      OR EXISTS (
        SELECT 1
        FROM public.subscription_access
        WHERE user_id = auth.uid()
          AND subscription_ends_at IS NOT NULL
          AND subscription_ends_at > now()
      )
      -- Active signup-based free trial for non-admin, non-paid users
      OR EXISTS (
        SELECT 1
        FROM auth.users u
        WHERE u.id = auth.uid()
          AND (
            u.created_at + make_interval(
              days => coalesce(
                (SELECT trial_duration_days FROM public.subscription_settings WHERE id = true),
                2
              )
            )
          ) > now()
      )
    )
  );
$$;
REVOKE ALL ON FUNCTION public.can_use_subscription_app() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_use_subscription_app() TO anon, authenticated;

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
  v_profile_json jsonb;
  v_sub_ends_at timestamptz;
  v_access_sub_ends_at timestamptz;
  v_payment_device_id text;
  v_payment_device_label text;
  v_clean_device_id text := NULLIF(trim(p_device_id), '');
  v_is_admin boolean := false;
  v_is_paid boolean := false;
  v_paid_mode boolean := false;
  v_trial_days integer := 2;
  v_user_created_at timestamptz;
  v_in_signup_trial boolean := false;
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

  SELECT to_jsonb(p) INTO v_profile_json
  FROM public.profiles p
  WHERE p.id = p_user_id
  LIMIT 1;

  v_is_admin := public.is_admin_user(p_user_id);

  -- Admins always retain full access and bypass free trial countdown
  IF v_is_admin THEN
    RETURN jsonb_build_object(
      'effective_tier', 'admin',
      'can_search', true,
      'is_paid_account', true,
      'device_mismatch', false,
      'registered_device_label', NULLIF(trim(v_profile_json->>'payment_device_label'), '')
    );
  END IF;

  SELECT coalesce(paid_mode, false), coalesce(trial_duration_days, 2)
  INTO v_paid_mode, v_trial_days
  FROM public.subscription_settings
  WHERE id = true;

  SELECT subscription_ends_at INTO v_access_sub_ends_at
  FROM public.subscription_access
  WHERE user_id = p_user_id
  LIMIT 1;

  v_payment_device_id := NULLIF(trim(v_profile_json->>'payment_device_id'), '');
  v_payment_device_label := NULLIF(trim(v_profile_json->>'payment_device_label'), '');
  v_sub_ends_at := GREATEST(
    COALESCE(NULLIF(v_profile_json->>'subscription_ends_at', '')::timestamptz, '-infinity'::timestamptz),
    COALESCE(NULLIF(v_profile_json->>'valid_until', '')::timestamptz, '-infinity'::timestamptz),
    COALESCE(v_access_sub_ends_at, '-infinity'::timestamptz)
  );

  v_is_paid := (v_sub_ends_at > now());

  -- Non-paid user: check free mode or signup-based free trial
  IF NOT v_is_paid THEN
    IF NOT v_paid_mode THEN
      RETURN jsonb_build_object(
        'effective_tier', 'paid',
        'can_search', true,
        'is_paid_account', false,
        'device_mismatch', false,
        'registered_device_label', v_payment_device_label
      );
    END IF;

    SELECT created_at INTO v_user_created_at
    FROM auth.users
    WHERE id = p_user_id
    LIMIT 1;

    v_in_signup_trial := (
      v_user_created_at IS NOT NULL
      AND (v_user_created_at + make_interval(days => v_trial_days)) > now()
    );

    IF v_in_signup_trial THEN
      RETURN jsonb_build_object(
        'effective_tier', 'paid',
        'can_search', true,
        'is_paid_account', false,
        'device_mismatch', false,
        'registered_device_label', v_payment_device_label
      );
    END IF;

    RETURN jsonb_build_object(
      'effective_tier', 'free',
      'can_search', false,
      'is_paid_account', false,
      'device_mismatch', false,
      'registered_device_label', v_payment_device_label
    );
  END IF;

  -- Paid user always bypasses free trial countdown (device-lock checks apply)
  IF v_clean_device_id IS NULL THEN
    RETURN jsonb_build_object(
      'effective_tier', 'free',
      'can_search', false,
      'is_paid_account', true,
      'device_mismatch', true,
      'registered_device_label', v_payment_device_label
    );
  END IF;

  IF v_payment_device_id IS NULL THEN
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

  IF v_payment_device_id = v_clean_device_id THEN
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
      'registered_device_label', v_payment_device_label
    );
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
    v_clean_device_id,
    p_device_label,
    v_payment_device_id,
    'device_mismatch_downgraded_to_free'
  );

  RETURN jsonb_build_object(
    'effective_tier', 'free',
    'can_search', false,
    'is_paid_account', true,
    'device_mismatch', true,
    'registered_device_label', v_payment_device_label
  );
END;
$$;
