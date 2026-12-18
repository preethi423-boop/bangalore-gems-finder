-- Fix: permission denied for table road_trips (PostgreSQL 42501)
-- Run once in Supabase SQL Editor (applies to both ui-redesign and ui-redesign-backup).

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

GRANT SELECT ON TABLE public.road_trips TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.road_trips TO authenticated;
GRANT ALL PRIVILEGES ON TABLE public.road_trips TO service_role;

DO $$
DECLARE
  seq record;
BEGIN
  FOR seq IN
    SELECT sequence_schema, sequence_name
    FROM information_schema.sequences
    WHERE sequence_schema = 'public'
      AND sequence_name LIKE '%road_trip%'
  LOOP
    EXECUTE format('GRANT USAGE, SELECT ON SEQUENCE %I.%I TO authenticated, service_role;', seq.sequence_schema, seq.sequence_name);
  END LOOP;
END $$;

ALTER TABLE public.road_trips ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "road_trips_public_read" ON public.road_trips;
CREATE POLICY "road_trips_public_read"
  ON public.road_trips
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "road_trips_admin_all" ON public.road_trips;
CREATE POLICY "road_trips_admin_all"
  ON public.road_trips
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

NOTIFY pgrst, 'reload schema';
