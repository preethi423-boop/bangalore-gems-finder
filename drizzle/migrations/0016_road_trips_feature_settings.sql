-- Migration 0016: Global Road Trips Today feature visibility toggle (managed by Admin)
-- Run once in Supabase SQL Editor.

CREATE TABLE IF NOT EXISTS public.road_trips_feature_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id = true),
  feature_enabled boolean NOT NULL DEFAULT true,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.road_trips_feature_settings (id, feature_enabled)
VALUES (true, true)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.road_trips_feature_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can read road trips feature settings" ON public.road_trips_feature_settings;
CREATE POLICY "Public can read road trips feature settings"
  ON public.road_trips_feature_settings
  FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Admins can manage road trips feature settings" ON public.road_trips_feature_settings;
CREATE POLICY "Admins can manage road trips feature settings"
  ON public.road_trips_feature_settings
  FOR ALL
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

GRANT SELECT ON public.road_trips_feature_settings TO anon, authenticated;
GRANT ALL ON public.road_trips_feature_settings TO service_role;

NOTIFY pgrst, 'reload schema';
