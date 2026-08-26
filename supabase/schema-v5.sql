-- ============================================================
-- Pádel Boedo — Schema v5: email como dueño de la cuenta (sin OTP)
--  - El registro pide nombre + email.
--  - Reclamar un jugador desde otro dispositivo exige conocer su email.
--  - Un jugador sin email (invitado precargado) se "adopta" al reclamarlo.
-- Ejecutar DESPUÉS de schema-v4.sql. Idempotente.
-- ============================================================

alter table players add column if not exists email text;

-- la firma cambia: borrar la versión anterior para no dejar sobrecargas
drop function if exists register_member(text, uuid);
drop function if exists register_member(text);

create or replace function list_claimable()
returns json
language sql stable security definer set search_path = public as $$
  select coalesce(
    json_agg(json_build_object('id', p.id, 'name', p.name, 'has_email', p.email is not null) order by p.name),
    '[]'::json
  )
  from players p
  where p.group_id = '00000000-0000-0000-0000-000000000001' and p.active;
$$;

create or replace function register_member(
  display_name text default null,
  claim_player uuid default null,
  member_email text default null
)
returns json
language plpgsql volatile security definer set search_path = public as $$
declare
  the_group constant uuid := '00000000-0000-0000-0000-000000000001';
  my_player players%rowtype;
  clean_email text := lower(trim(coalesce(member_email, '')));
begin
  if auth.uid() is null then
    raise exception 'no autenticado';
  end if;
  if clean_email = '' or position('@' in clean_email) = 0 then
    raise exception 'email_invalido';
  end if;

  insert into memberships (user_id, group_id, role)
  values (auth.uid(), the_group, 'member')
  on conflict (user_id, group_id) do nothing;

  if claim_player is not null then
    select * into my_player from players where id = claim_player and group_id = the_group;
    if my_player.id is null then
      raise exception 'jugador_invalido';
    end if;
    -- dueño real: si el jugador ya tiene email, hay que conocerlo para reclamarlo
    if my_player.email is not null and lower(my_player.email) <> clean_email then
      raise exception 'email_incorrecto';
    end if;
    update players set claimed_by = auth.uid(), email = clean_email
    where id = claim_player
    returning * into my_player;
  else
    if coalesce(trim(display_name), '') = '' then
      raise exception 'nombre vacío';
    end if;
    -- un email = una cuenta: si ya existe un jugador con ese email, es esa persona
    select * into my_player from players where group_id = the_group and lower(email) = clean_email;
    if my_player.id is not null then
      update players set claimed_by = auth.uid() where id = my_player.id returning * into my_player;
    else
      insert into players (id, group_id, name, active, claimed_by, email)
      values (gen_random_uuid(), the_group, trim(display_name), true, auth.uid(), clean_email)
      returning * into my_player;
    end if;
  end if;

  return json_build_object('group_id', the_group, 'player_id', my_player.id, 'player_name', my_player.name);
end;
$$;

revoke execute on function register_member(text, uuid, text) from public, anon;
grant execute on function register_member(text, uuid, text) to authenticated;
revoke execute on function list_claimable() from public, anon;
grant execute on function list_claimable() to authenticated;
