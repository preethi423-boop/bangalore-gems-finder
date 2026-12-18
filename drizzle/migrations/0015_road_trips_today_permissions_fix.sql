-- Fix: permission denied for table road_trips (and related Road Trips Today tables)
-- Safe & idempotent: run once in Supabase SQL Editor.
-- Applies to BOTH ui-redesign and ui-redesign-backup (shared Supabase database).

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

-- 1. Core tables: full privileges for service_role, CRUD for authenticated (RLS enforces admin), read for anon where appropriate
GRANT SELECT ON TABLE public.road_trips TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.road_trips TO authenticated;
GRANT ALL PRIVILEGES ON TABLE public.road_trips TO service_role;

GRANT SELECT ON TABLE public.road_trip_stops TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.road_trip_stops TO authenticated;
GRANT ALL PRIVILEGES ON TABLE public.road_trip_stops TO service_role;

GRANT SELECT ON TABLE public.road_trip_offers TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.road_trip_offers TO authenticated;
GRANT ALL PRIVILEGES ON TABLE public.road_trip_offers TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.user_saved_road_trips TO authenticated;
GRANT ALL PRIVILEGES ON TABLE public.user_saved_road_trips TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.road_trip_preferences TO authenticated;
GRANT ALL PRIVILEGES ON TABLE public.road_trip_preferences TO service_role;

GRANT INSERT ON TABLE public.road_trip_analytics TO anon, authenticated;
GRANT SELECT ON TABLE public.road_trip_analytics TO authenticated;
GRANT ALL PRIVILEGES ON TABLE public.road_trip_analytics TO service_role;

-- 2. Grant sequence access if any serial/identity sequences exist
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
    EXECUTE format(
      'GRANT USAGE, SELECT ON SEQUENCE %I.%I TO authenticated, service_role;',
      seq.sequence_schema,
      seq.sequence_name
    );
  END LOOP;
END $$;

-- 3. Reload PostgREST schema cache immediately
NOTIFY pgrst, 'reload schema';
