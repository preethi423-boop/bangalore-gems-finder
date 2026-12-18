-- Admin-managed seasonal tours displayed on /seasonal-tours and /seasonal-tour/:tourId

create table if not exists public.seasonal_tours (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  season text not null check (season in ('winter', 'summer', 'monsoon', 'festive')),
  category text not null check (category in ('couples', 'family', 'bachelor', 'school')),
  region text not null default '',
  destination_query text not null,
  days integer not null default 3 check (days >= 1),
  nights integer not null default 2 check (nights >= 0),
  price_inr integer not null default 0 check (price_inr >= 0),
  price_unit text not null default 'per person',
  unit_noun text not null default 'person',
  default_qty integer not null default 1 check (default_qty >= 1),
  window_label text not null default 'All season',
  group_fit text not null default '2–6 Travelers',
  ev_ready boolean not null default true,
  parking_verified boolean not null default true,
  hotel_included boolean not null default true,
  recommended_tour_categories jsonb not null default '["hill_stations","famous"]'::jsonb,
  stops jsonb not null default '[]'::jsonb,
  highlights jsonb not null default '[]'::jsonb,
  itinerary jsonb not null default '[]'::jsonb,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_seasonal_tours_active_season
  on public.seasonal_tours (is_active, season, category, sort_order, created_at desc);

alter table public.seasonal_tours enable row level security;

drop policy if exists "Public can view active seasonal tours" on public.seasonal_tours;
create policy "Public can view active seasonal tours"
  on public.seasonal_tours
  for select
  using (is_active = true);

drop policy if exists "Admins can manage seasonal tours" on public.seasonal_tours;
create policy "Admins can manage seasonal tours"
  on public.seasonal_tours
  for all
  using (public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'admin'));
