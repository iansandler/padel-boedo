-- Esquema para Supabase (SQL Editor → pegar y ejecutar).
-- Los partidos son la fuente de verdad; ratings y stats se calculan en el
-- cliente recomputando toda la historia, por eso acá no hay tablas de rating.

create table if not exists players (
  id uuid primary key,
  name text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists matches (
  id uuid primary key,
  date date not null,
  team_a1 uuid not null references players(id),
  team_a2 uuid not null references players(id),
  team_b1 uuid not null references players(id),
  team_b2 uuid not null references players(id),
  -- sets como JSON: [{"a":6,"b":3},{"a":4,"b":6},...]
  sets jsonb not null,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists settings (
  id int primary key default 1,
  group_code text
);

insert into settings (id, group_code) values (1, 'padel')
on conflict (id) do nothing;

-- MVP: acceso abierto para quien tenga la anon key (el link de la app).
-- El código de grupo es una barrera de fricción en la UI, no seguridad real.
-- Cuando la app se abra al mundo, esto se reemplaza por auth + RLS por grupo.
alter table players enable row level security;
alter table matches enable row level security;
alter table settings enable row level security;

create policy "open players" on players for all using (true) with check (true);
create policy "open matches" on matches for all using (true) with check (true);
create policy "read settings" on settings for select using (true);
