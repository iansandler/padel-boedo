-- ============================================================
-- Pádel Parejo — Schema v4: app interna del abono (grupo único,
-- registro con email + nombre, parejas fijas por mes, parejas del jueves)
-- Ejecutar DESPUÉS de wipe.sql. Idempotente.
-- ============================================================

-- Parejas fijas del mes: [["playerId1","playerId2"], ...] ([] = mes libre)
alter table abono_months add column if not exists pairs jsonb not null default '[]';

-- Parejas del jueves: [["a1","a2"],["b1","b2"]]
alter table events add column if not exists pairs jsonb not null default '[]';

-- Grupo único de la app (id fijo conocido por el frontend)
insert into groups (id, name, code, owner_id, abono_weekday, abono_cupos)
values ('00000000-0000-0000-0000-000000000001', 'Pádel Boedo', 'ABONO1', null, 4, 4)
on conflict (id) do nothing;
-- renombre (26/08/2026): también para bases ya creadas
update groups set name = 'Pádel Boedo' where id = '00000000-0000-0000-0000-000000000001';

-- Lista de jugadores reclamables ANTES de registrarse (para "¿Quién sos?").
-- Solo nombres, para cualquier sesión (anónima) autenticada.
create or replace function list_claimable()
returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object('id', p.id, 'name', p.name) order by p.name), '[]'::json)
  from players p
  where p.group_id = '00000000-0000-0000-0000-000000000001' and p.active;
$$;

-- Registro sin OTP ni contraseña (sesión anónima invisible):
--  - claim_player: "yo soy este jugador" (sirve también al cambiar de celular:
--    se re-reclama y la historia se conserva; grupo interno, base de confianza)
--  - display_name: "soy nuevo", crea su jugador
create or replace function register_member(display_name text default null, claim_player uuid default null)
returns json
language plpgsql volatile security definer set search_path = public as $$
declare
  the_group constant uuid := '00000000-0000-0000-0000-000000000001';
  my_player players%rowtype;
begin
  if auth.uid() is null then
    raise exception 'no autenticado';
  end if;

  insert into memberships (user_id, group_id, role)
  values (auth.uid(), the_group, 'member')
  on conflict (user_id, group_id) do nothing;

  if claim_player is not null then
    update players set claimed_by = auth.uid()
    where id = claim_player and group_id = the_group
    returning * into my_player;
    if my_player.id is null then
      raise exception 'jugador_invalido';
    end if;
  else
    if coalesce(trim(display_name), '') = '' then
      raise exception 'nombre vacío';
    end if;
    select * into my_player from players where group_id = the_group and claimed_by = auth.uid();
    if my_player.id is null then
      insert into players (id, group_id, name, active, claimed_by)
      values (gen_random_uuid(), the_group, trim(display_name), true, auth.uid())
      returning * into my_player;
    end if;
  end if;

  return json_build_object('group_id', the_group, 'player_id', my_player.id, 'player_name', my_player.name);
end;
$$;

revoke execute on function register_member(text, uuid) from public, anon;
grant execute on function register_member(text, uuid) to authenticated;
revoke execute on function list_claimable() from public, anon;
grant execute on function list_claimable() to authenticated;

-- App de grupo único: eliminar cuenta borra SOLO el usuario (su membership
-- cae en cascada y su jugador queda sin claim). El grupo y sus datos NUNCA
-- se borran por esta vía.
create or replace function delete_account()
returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'no autenticado';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;
