-- ============================================================
-- Pádel Parejo — Schema v2: multi-grupo con seguridad real (RLS)
-- Ejecutar COMPLETO en el SQL Editor de Supabase (es idempotente).
-- Requiere además, en el dashboard:
--   Authentication → Sign In / Up → habilitar "Anonymous sign-ins"
--   Authentication → Sign In / Up → Email habilitado
--   Authentication → Email Templates → agregar {{ .Token }} (ver README)
-- ============================================================

-- ---------- 1. Tablas nuevas ----------

create table if not exists groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  code text not null unique,
  owner_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists memberships (
  user_id uuid not null references auth.users(id) on delete cascade,
  group_id uuid not null references groups(id) on delete cascade,
  role text not null default 'member' check (role in ('admin', 'member')),
  joined_at timestamptz not null default now(),
  primary key (user_id, group_id)
);

-- ---------- 2. Columnas nuevas en tablas v1 ----------

alter table players add column if not exists group_id uuid references groups(id) on delete cascade;
alter table players add column if not exists claimed_by uuid references auth.users(id) on delete set null;
alter table matches add column if not exists group_id uuid references groups(id) on delete cascade;

-- ---------- 3. Migración de los datos v1 al grupo "Pádel Parejo" ----------
-- El grupo del código 'padel' se conserva: los miembros actuales se re-unen
-- entrando PADEL (el join es case-insensitive).

insert into groups (name, code, owner_id)
select 'Pádel Parejo', 'PADEL', null
where not exists (select 1 from groups where code = 'PADEL');

update players set group_id = (select id from groups where code = 'PADEL') where group_id is null;
update matches set group_id = (select id from groups where code = 'PADEL') where group_id is null;

alter table players alter column group_id set not null;
alter table matches alter column group_id set not null;

create index if not exists players_group_idx on players (group_id);
create index if not exists matches_group_idx on matches (group_id);
create index if not exists memberships_group_idx on memberships (group_id);

-- ---------- 4. Helper de membresía (security definer evita recursión RLS) ----------

create or replace function is_member(g uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from memberships where group_id = g and user_id = auth.uid()
  );
$$;

create or replace function is_admin(g uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from memberships where group_id = g and user_id = auth.uid() and role = 'admin'
  );
$$;

-- ---------- 5. RLS: fuera las policies abiertas del MVP ----------

drop policy if exists "open players" on players;
drop policy if exists "open matches" on matches;
-- (drop table se lleva sus policies; no requiere que exista)
drop table if exists settings;

alter table groups enable row level security;
alter table memberships enable row level security;
alter table players enable row level security;
alter table matches enable row level security;

-- groups: ver solo mis grupos; renombrar solo admins; crear/unirse SOLO por RPC
drop policy if exists "groups member select" on groups;
create policy "groups member select" on groups for select using (is_member(id));
drop policy if exists "groups admin update" on groups;
create policy "groups admin update" on groups for update using (is_admin(id)) with check (is_admin(id));

-- memberships: veo las membresías de mis grupos; puedo irme (delete propio)
drop policy if exists "memberships select own groups" on memberships;
create policy "memberships select own groups" on memberships for select using (
  user_id = auth.uid() or is_member(group_id)
);
drop policy if exists "memberships leave" on memberships;
create policy "memberships leave" on memberships for delete using (user_id = auth.uid());

-- players / matches: todo, pero solo dentro de mis grupos
drop policy if exists "players member all" on players;
create policy "players member all" on players for all
  using (is_member(group_id)) with check (is_member(group_id));
drop policy if exists "matches member all" on matches;
create policy "matches member all" on matches for all
  using (is_member(group_id)) with check (is_member(group_id));

-- ---------- 6. RPCs ----------

-- Alfabeto sin caracteres confundibles (sin 0/O/1/I/L)
create or replace function generate_group_code()
returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  result text;
begin
  loop
    result := (
      select string_agg(substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1), '')
      from generate_series(1, 6)
    );
    exit when not exists (select 1 from groups where code = result);
  end loop;
  return result;
end;
$$;

create or replace function create_group(group_name text)
returns json
language plpgsql volatile security definer set search_path = public as $$
declare
  new_code text;
  new_group groups%rowtype;
begin
  if auth.uid() is null then
    raise exception 'no autenticado';
  end if;
  if coalesce(trim(group_name), '') = '' then
    raise exception 'nombre vacío';
  end if;
  new_code := generate_group_code();
  insert into groups (name, code, owner_id)
  values (trim(group_name), new_code, auth.uid())
  returning * into new_group;
  insert into memberships (user_id, group_id, role) values (auth.uid(), new_group.id, 'admin');
  return json_build_object('id', new_group.id, 'name', new_group.name, 'code', new_group.code, 'role', 'admin');
end;
$$;

create or replace function join_group(group_code text)
returns json
language plpgsql volatile security definer set search_path = public as $$
declare
  g groups%rowtype;
  my_role text;
begin
  if auth.uid() is null then
    raise exception 'no autenticado';
  end if;
  select * into g from groups where code = upper(trim(group_code));
  if g.id is null then
    raise exception 'codigo_invalido';
  end if;
  insert into memberships (user_id, group_id, role)
  values (auth.uid(), g.id, 'member')
  on conflict (user_id, group_id) do nothing;
  select role into my_role from memberships where user_id = auth.uid() and group_id = g.id;
  return json_build_object('id', g.id, 'name', g.name, 'code', g.code, 'role', my_role);
end;
$$;

-- Eliminar cuenta (requisito Apple 5.1.1(v)): borra al usuario de auth.
-- Los grupos donde era el único miembro se borran con todos sus datos;
-- en el resto, su membresía cae en cascada y si era owner queda en null.
create or replace function delete_account()
returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'no autenticado';
  end if;
  delete from groups g
  where exists (select 1 from memberships m where m.group_id = g.id and m.user_id = auth.uid())
    and not exists (select 1 from memberships m2 where m2.group_id = g.id and m2.user_id <> auth.uid());
  delete from auth.users where id = auth.uid();
end;
$$;

-- Solo usuarios autenticados (los anónimos lo son) pueden llamar los RPCs
revoke execute on function create_group(text) from public, anon;
revoke execute on function join_group(text) from public, anon;
revoke execute on function delete_account() from public, anon;
revoke execute on function generate_group_code() from public, anon, authenticated;
grant execute on function create_group(text) to authenticated;
grant execute on function join_group(text) to authenticated;
grant execute on function delete_account() to authenticated;
