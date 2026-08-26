-- ============================================================
-- Pádel Boedo — Schema v6: rol de admin
--  - El PRIMER registrado del grupo queda como admin (Ian).
--  - "Cancelar fecha" y acciones sensibles quedan solo para el admin (UI).
-- Ejecutar DESPUÉS de schema-v5.sql. Idempotente.
-- ============================================================

-- register_member: primer miembro del grupo → admin; el resto → member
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
  my_role text;
begin
  if auth.uid() is null then
    raise exception 'no autenticado';
  end if;
  if clean_email = '' or position('@' in clean_email) = 0 then
    raise exception 'email_invalido';
  end if;

  select case when exists (select 1 from memberships where group_id = the_group) then 'member' else 'admin' end
  into my_role;

  insert into memberships (user_id, group_id, role)
  values (auth.uid(), the_group, my_role)
  on conflict (user_id, group_id) do nothing;

  if claim_player is not null then
    select * into my_player from players where id = claim_player and group_id = the_group;
    if my_player.id is null then
      raise exception 'jugador_invalido';
    end if;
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

-- Curación: si ya hay miembros pero ningún admin, el registrado MÁS ANTIGUO
-- pasa a admin (cubre el caso de Ian registrado antes de este patch).
update memberships set role = 'admin'
where group_id = '00000000-0000-0000-0000-000000000001'
  and user_id = (
    select user_id from memberships
    where group_id = '00000000-0000-0000-0000-000000000001'
    order by joined_at limit 1
  )
  and not exists (
    select 1 from memberships
    where group_id = '00000000-0000-0000-0000-000000000001' and role = 'admin'
  );
