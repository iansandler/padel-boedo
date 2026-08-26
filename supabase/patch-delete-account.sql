-- Patch de seguridad de datos: al eliminar una cuenta, solo se borran los
-- grupos donde el usuario era el único miembro Y que no tienen partidos
-- cargados. Un grupo con historia queda huérfano pero intacto (se puede
-- volver a entrar con el código). Ejecutar en el SQL Editor.

create or replace function delete_account()
returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'no autenticado';
  end if;
  delete from groups g
  where exists (select 1 from memberships m where m.group_id = g.id and m.user_id = auth.uid())
    and not exists (select 1 from memberships m2 where m2.group_id = g.id and m2.user_id <> auth.uid())
    and not exists (select 1 from matches x where x.group_id = g.id)
    and not exists (select 1 from events e where e.group_id = g.id and e.status = 'jugada');
  delete from auth.users where id = auth.uid();
end;
$$;
