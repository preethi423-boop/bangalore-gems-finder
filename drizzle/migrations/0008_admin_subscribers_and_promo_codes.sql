CREATE TABLE IF NOT EXISTS public.promo_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE CHECK (code = upper(btrim(code)) AND length(code) >= 3 AND length(code) <= 32),
  discount_type text NOT NULL CHECK (discount_type IN ('percent', 'flat')),
  discount_value numeric(10,2) NOT NULL CHECK (discount_value > 0),
  applicable_tier text NOT NULL DEFAULT 'both' CHECK (applicable_tier IN ('monthly', 'yearly', 'both')),
  valid_until timestamptz,
  max_uses integer CHECK (max_uses IS NULL OR max_uses > 0),
  used_count integer NOT NULL DEFAULT 0 CHECK (used_count >= 0),
  active boolean NOT NULL DEFAULT true,
  description text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.promo_codes TO authenticated;
GRANT ALL ON public.promo_codes TO service_role;
ALTER TABLE public.promo_codes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage promo codes" ON public.promo_codes;
CREATE POLICY "Admins manage promo codes" ON public.promo_codes
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

ALTER TABLE public.payment_orders
  ADD COLUMN IF NOT EXISTS promo_code text,
  ADD COLUMN IF NOT EXISTS discount_paise bigint NOT NULL DEFAULT 0 CHECK (discount_paise >= 0);

CREATE OR REPLACE FUNCTION public.complete_payment_order(_order_id uuid, _payment_id text)
RETURNS public.payment_orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  purchase public.payment_orders;
  deadline timestamptz;
BEGIN
  SELECT * INTO purchase FROM public.payment_orders WHERE id = _order_id FOR UPDATE;
  IF purchase.id IS NULL THEN RAISE EXCEPTION 'Unknown order'; END IF;
  IF purchase.status = 'paid' THEN RETURN purchase; END IF;
  IF purchase.mode <> 'live' OR purchase.razorpay_order_id IS NULL OR _payment_id !~ '^pay_[A-Za-z0-9]+$' THEN
    RAISE EXCEPTION 'Verified live payment required';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(purchase.user_id::text, 1));
  SELECT greatest(now(), subscription_ends_at) INTO deadline FROM public.subscription_access WHERE user_id = purchase.user_id;
  deadline := coalesce(deadline, now()) + CASE WHEN purchase.tier = 'monthly' THEN interval '1 month' ELSE interval '1 year' END;
  INSERT INTO public.subscription_access(user_id, trial_started_at, trial_ends_at, trial_started_explicitly, subscription_ends_at)
  VALUES(purchase.user_id, now() - interval '2 microseconds', now() - interval '1 microsecond', false, deadline)
  ON CONFLICT (user_id) DO UPDATE SET subscription_ends_at = greatest(public.subscription_access.subscription_ends_at, excluded.subscription_ends_at);
  UPDATE public.payment_orders
  SET status = 'paid', razorpay_payment_id = _payment_id, paid_at = now(), access_until = deadline
  WHERE id = purchase.id
  RETURNING * INTO purchase;
  IF purchase.promo_code IS NOT NULL AND length(btrim(purchase.promo_code)) > 0 THEN
    UPDATE public.promo_codes
    SET used_count = used_count + 1
    WHERE code = upper(btrim(purchase.promo_code));
  END IF;
  RETURN purchase;
END;
$$;
REVOKE ALL ON FUNCTION public.complete_payment_order(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_payment_order(uuid, text) TO service_role;
