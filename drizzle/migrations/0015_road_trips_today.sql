-- Road Trips Today feature tables for Namma-Spot / Godinexus.com

create table if not exists public.road_trips (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  starting_location text not null,
  starting_lat double precision not null,
  starting_lng double precision not null,
  destination text not null,
  latitude double precision not null,
  longitude double precision not null,
  total_distance_km double precision not null default 0 check (total_distance_km >= 0),
  estimated_duration_minutes integer not null default 0 check (estimated_duration_minutes >= 0),
  cover_image text not null default '',
  category text not null default 'scenic' check (
    category in (
      'today_special',
      'near_me',
      'weekend',
      'one_day',
      'family',
      'nature_adventure',
      'scenic',
      'ev_friendly'
    )
  ),
  is_special_trip boolean not null default false,
  is_active boolean not null default true,
  ev_friendly boolean not null default false,
  seat_availability integer check (seat_availability is null or seat_availability >= 0),
  valid_from timestamptz,
  valid_until timestamptz,
  sort_order integer not null default 0,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_road_trips_active_special
  on public.road_trips (is_active, is_special_trip, category, sort_order, created_at desc);

create table if not exists public.road_trip_stops (
  id uuid primary key default gen_random_uuid(),
  road_trip_id uuid not null references public.road_trips(id) on delete cascade,
  place_id text,
  stop_name text not null,
  stop_type text not null default 'attraction',
  address text not null default '',
  latitude double precision not null,
  longitude double precision not null,
  sequence_number integer not null default 1 check (sequence_number >= 1),
  distance_from_previous_km double precision not null default 0 check (distance_from_previous_km >= 0)
);

create index if not exists idx_road_trip_stops_trip
  on public.road_trip_stops (road_trip_id, sequence_number);

create table if not exists public.road_trip_offers (
  id uuid primary key default gen_random_uuid(),
  road_trip_id uuid not null references public.road_trips(id) on delete cascade,
  offer_title text not null,
  offer_description text not null default '',
  discount_percentage numeric(5,2) check (discount_percentage is null or (discount_percentage >= 0 and discount_percentage <= 100)),
  valid_from timestamptz,
  valid_until timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_road_trip_offers_trip
  on public.road_trip_offers (road_trip_id, is_active);

create table if not exists public.user_saved_road_trips (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  road_trip_id uuid references public.road_trips(id) on delete set null,
  title text not null,
  starting_location text not null,
  destination text not null,
  total_distance_km double precision not null default 0,
  estimated_duration_minutes integer not null default 0,
  stops_json jsonb not null default '[]'::jsonb,
  departure_time text,
  is_round_trip boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_user_saved_road_trips_user
  on public.user_saved_road_trips (user_id, created_at desc);

create table if not exists public.road_trip_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  disable_popup boolean not null default false,
  preferred_categories jsonb not null default '[]'::jsonb,
  preferred_ev boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists public.road_trip_analytics (
  id uuid primary key default gen_random_uuid(),
  road_trip_id uuid references public.road_trips(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  event_type text not null check (
    event_type in ('view', 'popup_open', 'cta_click', 'save', 'share', 'route_plan')
  ),
  created_at timestamptz not null default now()
);

create index if not exists idx_road_trip_analytics_trip
  on public.road_trip_analytics (road_trip_id, event_type, created_at desc);

-- Enable Row Level Security
alter table public.road_trips enable row level security;
alter table public.road_trip_stops enable row level security;
alter table public.road_trip_offers enable row level security;
alter table public.user_saved_road_trips enable row level security;
alter table public.road_trip_preferences enable row level security;
alter table public.road_trip_analytics enable row level security;

-- Public read policies for active trips, stops, and active offers
drop policy if exists "Public can view active road trips" on public.road_trips;
create policy "Public can view active road trips"
  on public.road_trips for select
  using (is_active = true);

drop policy if exists "Admins can manage road trips" on public.road_trips;
create policy "Admins can manage road trips"
  on public.road_trips for all
  using (public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'admin'));

drop policy if exists "Public can view stops for active road trips" on public.road_trip_stops;
create policy "Public can view stops for active road trips"
  on public.road_trip_stops for select
  using (
    exists (
      select 1 from public.road_trips rt
      where rt.id = road_trip_id and rt.is_active = true
    )
  );

drop policy if exists "Admins can manage road trip stops" on public.road_trip_stops;
create policy "Admins can manage road trip stops"
  on public.road_trip_stops for all
  using (public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'admin'));

drop policy if exists "Public can view active road trip offers" on public.road_trip_offers;
create policy "Public can view active road trip offers"
  on public.road_trip_offers for select
  using (is_active = true);

drop policy if exists "Admins can manage road trip offers" on public.road_trip_offers;
create policy "Admins can manage road trip offers"
  on public.road_trip_offers for all
  using (public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'admin'));

drop policy if exists "Users manage own saved road trips" on public.user_saved_road_trips;
create policy "Users manage own saved road trips"
  on public.user_saved_road_trips for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users manage own road trip preferences" on public.road_trip_preferences;
create policy "Users manage own road trip preferences"
  on public.road_trip_preferences for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Anyone can record road trip analytics" on public.road_trip_analytics;
create policy "Anyone can record road trip analytics"
  on public.road_trip_analytics for insert
  with check (true);

drop policy if exists "Admins can view road trip analytics" on public.road_trip_analytics;
create policy "Admins can view road trip analytics"
  on public.road_trip_analytics for select
  using (public.has_role(auth.uid(), 'admin'));
