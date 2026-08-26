-- ============================================================
-- Pádel Boedo — Schema v7: nota de la noche (idea de Colo)
-- Voto anónimo 1-10 de cómo jugó cada uno. ESTADÍSTICA PURA:
-- cero impacto en ranking y cupos. Anonimato real: la tabla no
-- tiene SELECT directo — solo se exponen promedios vía RPC.
-- Ejecutar DESPUÉS de schema-v6.sql. Idempotente.
-- ============================================================

create table if not exists night_votes (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups(id) on delete cascade,
  event_id uuid not null references events(id) on delete cascade,
  target_player_id uuid not null references players(id) on delete cascade,
  voter_user_id uuid not null references auth.users(id) on delete cascade,
  score int not null check (score between 1 and 10),
  created_at timestamptz not null default now(),
  unique (event_id, target_player_id, voter_user_id)
);

-- RLS SIN policies de select/insert: todo pasa por RPCs security definer,
-- así nadie puede ver quién votó qué.
alter table night_votes enable row level security;

-- Votar (o corregir tu voto). No podés votarte a vos mismo, y el votado
-- tiene que haber jugado esa noche.
create or replace function cast_night_vote(p_event uuid, p_target uuid, p_score int)
returns void
language plpgsql volatile security definer set search_path = public as $$
declare
  the_group constant uuid := '00000000-0000-0000-0000-000000000001';
begin
  if auth.uid() is null then
    raise exception 'no autenticado';
  end if;
  if not exists (select 1 from memberships where user_id = auth.uid() and group_id = the_group) then
    raise exception 'no sos miembro';
  end if;
  if p_score < 1 or p_score > 10 then
    raise exception 'nota_invalida';
  end if;
  if exists (select 1 from players where id = p_target and claimed_by = auth.uid()) then
    raise exception 'auto_voto';
  end if;
  if not exists (
    select 1 from signups where event_id = p_event and player_id = p_target and status = 'jugo'
  ) then
    raise exception 'no_jugo';
  end if;

  insert into night_votes (group_id, event_id, target_player_id, voter_user_id, score)
  values (the_group, p_event, p_target, auth.uid(), p_score)
  on conflict (event_id, target_player_id, voter_user_id)
  do update set score = excluded.score, created_at = now();
end;
$$;

-- Promedios por (fecha, jugador): lo ÚNICO visible de los votos.
create or replace function night_votes_summary()
returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(row_to_json(t)), '[]'::json)
  from (
    select event_id, target_player_id as player_id,
           round(avg(score)::numeric, 1) as avg, count(*)::int as votes
    from night_votes
    where group_id = '00000000-0000-0000-0000-000000000001'
      and exists (
        select 1 from memberships
        where user_id = auth.uid() and group_id = '00000000-0000-0000-0000-000000000001'
      )
    group by event_id, target_player_id
  ) t;
$$;

-- Mis votos de una fecha (para pre-marcar la UI; solo los propios).
create or replace function my_night_votes(p_event uuid)
returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object('player_id', target_player_id, 'score', score)), '[]'::json)
  from night_votes
  where event_id = p_event and voter_user_id = auth.uid();
$$;

revoke execute on function cast_night_vote(uuid, uuid, int) from public, anon;
revoke execute on function night_votes_summary() from public, anon;
revoke execute on function my_night_votes(uuid) from public, anon;
grant execute on function cast_night_vote(uuid, uuid, int) to authenticated;
grant execute on function night_votes_summary() to authenticated;
grant execute on function my_night_votes(uuid) to authenticated;
