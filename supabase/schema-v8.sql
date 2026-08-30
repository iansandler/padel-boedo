-- ============================================================
-- Pádel Boedo — Schema v8: una persona, varios dispositivos
--
-- PROBLEMA QUE RESUELVE: claimed_by guardaba UNA sola sesión, así que si
-- alguien entraba desde el celular y después desde la PC (o desde la app
-- instalada), la última "robaba" el vínculo y en la otra desaparecía el
-- botón "Me anoto". Ahora un jugador acumula TODAS las sesiones de esa
-- persona en claimed_users.
-- Ejecutar DESPUÉS de schema-v7.sql. Idempotente.
-- ============================================================

alter table players add column if not exists claimed_users uuid[] not null default '{}';

-- migrar los vínculos existentes
update players
set claimed_users = array[claimed_by]
where claimed_by is not null and claimed_users = '{}';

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
  target uuid;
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

  -- 1. determinar a qué jugador corresponde esta sesión
  if claim_player is not null then
    select * into my_player from players where id = claim_player and group_id = the_group;
    if my_player.id is null then
      raise exception 'jugador_invalido';
    end if;
    if my_player.email is not null and lower(my_player.email) <> clean_email then
      raise exception 'email_incorrecto';
    end if;
    target := my_player.id;
  else
    if coalesce(trim(display_name), '') = '' then
      raise exception 'nombre vacío';
    end if;
    -- un email = una cuenta
    select * into my_player from players where group_id = the_group and lower(email) = clean_email;
    if my_player.id is null then
      insert into players (id, group_id, name, active, claimed_by, claimed_users, email)
      values (gen_random_uuid(), the_group, trim(display_name), true, auth.uid(), array[auth.uid()], clean_email)
      returning * into my_player;
      return json_build_object('group_id', the_group, 'player_id', my_player.id, 'player_name', my_player.name);
    end if;
    target := my_player.id;
  end if;

  -- 2. esta sesión pertenece a UN solo jugador: sacarla de cualquier otro
  update players
  set claimed_users = array_remove(claimed_users, auth.uid()),
      claimed_by = case when claimed_by = auth.uid() then null else claimed_by end
  where group_id = the_group and id <> target and auth.uid() = any(claimed_users);

  -- 3. sumar la sesión al jugador elegido (sin pisar las otras sesiones suyas)
  update players
  set claimed_users = (select array_agg(distinct x) from unnest(claimed_users || auth.uid()) x),
      claimed_by = auth.uid(),
      email = coalesce(email, clean_email)
  where id = target
  returning * into my_player;

  return json_build_object('group_id', the_group, 'player_id', my_player.id, 'player_name', my_player.name);
end;
$$;

revoke execute on function register_member(text, uuid, text) from public, anon;
grant execute on function register_member(text, uuid, text) to authenticated;
