-- ============================================================
-- Pádel Parejo — Schema v3: módulo Abono
-- (convocatorias, cupos por prioridad, cuenta corriente)
-- Ejecutar DESPUÉS de schema-v2.sql. Idempotente.
-- ============================================================

-- Config del abono a nivel grupo (día de la semana, cupos default)
alter table groups add column if not exists abono_weekday int check (abono_weekday between 0 and 6);
alter table groups add column if not exists abono_cupos int not null default 4;

-- Convocatorias: jueves del abono (auto-creados) y partidos ad-hoc propuestos
create table if not exists events (
  id uuid primary key,
  group_id uuid not null references groups(id) on delete cascade,
  date date not null,
  kind text not null check (kind in ('abono', 'adhoc')),
  cupos int not null default 4,
  status text not null default 'abierta' check (status in ('abierta', 'confirmada', 'jugada', 'cancelada')),
  night_cost_override numeric,
  -- calendario pre-armado del primer mes (bootstrap): ids de players
  preassigned uuid[] not null default '{}',
  notes text,
  created_at timestamptz not null default now(),
  unique (group_id, date, kind)
);

-- Anotaciones a una convocatoria
create table if not exists signups (
  id uuid primary key,
  event_id uuid not null references events(id) on delete cascade,
  group_id uuid not null references groups(id) on delete cascade,
  player_id uuid not null references players(id) on delete cascade,
  status text not null default 'anotado' check (status in ('anotado', 'baja', 'no_show', 'jugo')),
  created_at timestamptz not null default now(),
  cancelled_at timestamptz,
  unique (event_id, player_id)
);

-- Mes del abono: costo y lista de abonados (ambos varían mes a mes)
create table if not exists abono_months (
  id uuid primary key,
  group_id uuid not null references groups(id) on delete cascade,
  month text not null, -- 'YYYY-MM'
  cost numeric not null default 0,
  member_ids uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  unique (group_id, month)
);

-- Cuenta corriente: + pago/crédito, − consumo/cargo
create table if not exists ledger (
  id uuid primary key,
  group_id uuid not null references groups(id) on delete cascade,
  player_id uuid not null references players(id) on delete cascade,
  date date not null,
  amount numeric not null,
  type text not null check (type in ('consumo', 'pago', 'ajuste')),
  event_id uuid references events(id) on delete set null,
  month text not null, -- 'YYYY-MM' al que imputa
  notes text,
  created_at timestamptz not null default now()
);

create index if not exists events_group_date_idx on events (group_id, date);
create index if not exists signups_event_idx on signups (event_id);
create index if not exists signups_group_idx on signups (group_id);
create index if not exists abono_months_group_idx on abono_months (group_id);
create index if not exists ledger_group_month_idx on ledger (group_id, month);

-- RLS: mismas reglas por membresía que players/matches (reusa is_member de v2)
alter table events enable row level security;
alter table signups enable row level security;
alter table abono_months enable row level security;
alter table ledger enable row level security;

drop policy if exists "events member all" on events;
create policy "events member all" on events for all
  using (is_member(group_id)) with check (is_member(group_id));

drop policy if exists "signups member all" on signups;
create policy "signups member all" on signups for all
  using (is_member(group_id)) with check (is_member(group_id));

drop policy if exists "abono_months member all" on abono_months;
create policy "abono_months member all" on abono_months for all
  using (is_member(group_id)) with check (is_member(group_id));

drop policy if exists "ledger member all" on ledger;
create policy "ledger member all" on ledger for all
  using (is_member(group_id)) with check (is_member(group_id));
