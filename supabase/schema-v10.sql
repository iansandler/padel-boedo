-- ============================================================
-- Pádel Boedo — Schema v10: foto de perfil de cada jugador.
-- Ejecutar DESPUÉS de schema-v9.sql. Idempotente.
--
-- La app funciona igual ANTES de correr esto: sin v10 se ven las iniciales
-- y "Cambiar foto" avisa "Falta correr schema-v10.sql".
--
-- Las fotos se guardan chicas (256 px, JPEG) en un bucket público de Storage
-- ("avatars"); el jugador guarda solo la URL. Cualquier miembro del grupo
-- puede subir o cambiar la foto de cualquiera (así el organizador puede cargar
-- las de WhatsApp de todos).
-- ============================================================

-- 1. La URL de la foto en el jugador ------------------------------------------
alter table players add column if not exists photo_url text;

-- 2. Bucket público para las fotos ----------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 1048576, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- 3. Ver una foto no necesita política (el bucket es público por URL). Listar
-- y escribir: solo miembros de un grupo (borrar una foto vieja necesita poder
-- leerla, por eso la lectura también es de miembros). -----------------------
drop policy if exists "avatars read" on storage.objects;
drop policy if exists "avatars member read" on storage.objects;
create policy "avatars member read" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and exists (select 1 from public.memberships m where m.user_id = auth.uid()));

drop policy if exists "avatars member insert" on storage.objects;
create policy "avatars member insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and exists (select 1 from public.memberships m where m.user_id = auth.uid()));

drop policy if exists "avatars member update" on storage.objects;
create policy "avatars member update" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and exists (select 1 from public.memberships m where m.user_id = auth.uid()));

drop policy if exists "avatars member delete" on storage.objects;
create policy "avatars member delete" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and exists (select 1 from public.memberships m where m.user_id = auth.uid()));

-- 4. Corrección puntual: el jueves 24/9 Ian CEDIÓ su lugar ---------------------
-- (había quedado registrado como baja). Ceder cuenta como quedar afuera: suma
-- prioridad. Idempotente: si ya está como cedió, no cambia nada. Sin v9 (que
-- habilita el estado 'cedio'), se guarda como la app guardaba "cedió" antes de
-- v9: una baja sin hora, que la app lee como cedió.
do $$
declare
  ev record;
  ian uuid;
  n int;
begin
  select id, group_id into ev from events where date = '2026-09-24' and kind = 'abono' limit 1;
  if ev.id is null then
    raise notice '24/9: no hay fecha del abono ese día; no se corrige nada';
    return;
  end if;
  select count(*) into n from players where group_id = ev.group_id and lower(trim(name)) = 'ian';
  if n <> 1 then
    raise notice '24/9: no encontré un único jugador "Ian" (%); no se corrige nada', n;
    return;
  end if;
  select id into ian from players where group_id = ev.group_id and lower(trim(name)) = 'ian';
  begin
    insert into signups (id, event_id, group_id, player_id, status, created_at, cancelled_at)
    values (gen_random_uuid(), ev.id, ev.group_id, ian, 'cedio', '2026-09-21 12:00:00-03', null)
    on conflict (event_id, player_id) do update set status = 'cedio', cancelled_at = null;
  exception when check_violation then
    insert into signups (id, event_id, group_id, player_id, status, created_at, cancelled_at)
    values (gen_random_uuid(), ev.id, ev.group_id, ian, 'baja', '2026-09-21 12:00:00-03', null)
    on conflict (event_id, player_id) do update set status = 'baja', cancelled_at = null;
  end;
  raise notice '24/9: Ian queda como cedió';
end $$;
