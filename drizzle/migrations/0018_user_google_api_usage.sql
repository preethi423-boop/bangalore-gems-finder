-- Migration 0018: Track per-user Google API key searches & usage for Admin "User details" tab
-- Run once in Supabase SQL Editor.

CREATE TABLE IF NOT EXISTS public.user_google_api_usage (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  action_type text NOT NULL DEFAULT 'search'
    CHECK (
      action_type IN (
        'search',
        'autocomplete',
        'nearby',
        'on_the_way',
        'place_details',
        'route',
        'tour_plan'
      )
    ),
  key_source text NOT NULL DEFAULT 'app_key'
    CHECK (key_source IN ('app_key', 'user_own_key', 'server_key')),
  query_text text NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_google_api_usage_user_created
  ON public.user_google_api_usage (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_google_api_usage_created
  ON public.user_google_api_usage (created_at DESC);

ALTER TABLE public.user_google_api_usage ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can insert own google api usage" ON public.user_google_api_usage;
CREATE POLICY "Users can insert own google api usage"
  ON public.user_google_api_usage
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can view own google api usage" ON public.user_google_api_usage;
CREATE POLICY "Users can view own google api usage"
  ON public.user_google_api_usage
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Admins manage all google api usage" ON public.user_google_api_usage;
CREATE POLICY "Admins manage all google api usage"
  ON public.user_google_api_usage
  FOR ALL
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE OR REPLACE FUNCTION public.log_google_api_usage(
  p_action_type text DEFAULT 'search',
  p_key_source text DEFAULT 'app_key',
  p_query_text text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_action text;
  v_source text;
  v_query text;
BEGIN
  IF v_uid IS NULL THEN
    RETURN;
  END IF;

  v_action := CASE
    WHEN p_action_type IN ('search', 'autocomplete', 'nearby', 'on_the_way', 'place_details', 'route', 'tour_plan')
      THEN p_action_type
    ELSE 'search'
  END;

  v_source := CASE
    WHEN p_key_source IN ('app_key', 'user_own_key', 'server_key')
      THEN p_key_source
    ELSE 'app_key'
  END;

  v_query := NULLIF(left(btrim(COALESCE(p_query_text, '')), 160), '');

  INSERT INTO public.user_google_api_usage (user_id, action_type, key_source, query_text)
  VALUES (v_uid, v_action, v_source, v_query);
END;
$$;

REVOKE ALL ON FUNCTION public.log_google_api_usage(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.log_google_api_usage(text, text, text) TO authenticated;

GRANT SELECT, INSERT ON public.user_google_api_usage TO authenticated;
GRANT ALL ON public.user_google_api_usage TO service_role;

NOTIFY pgrst, 'reload schema';
