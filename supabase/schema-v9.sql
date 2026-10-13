-- ============================================================
-- Pádel Boedo — Schema v9: fechas que cambian, ceder el lugar, resultado
-- vinculado a su fecha. Ejecutar DESPUÉS de schema-v8.sql. Idempotente.
--
-- La app funciona igual ANTES de correr esto (todo lo actual sigue andando);
-- sin v9 solo fallan las acciones nuevas (suspender, otra cancha, otro día,
-- partido extra), con el aviso "Falta correr schema-v9.sql".
--
-- Nota: hasta v9 la app guarda "cedió" como una baja sin hora (una baja real
-- siempre tiene hora). El paso 1 las convierte al estado 'cedio'.
-- ============================================================

-- 1. Ceder el lugar: nuevo estado de inscripción ------------------------------
do $$
declare c text;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'signups'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%status%'
  loop
    execute format('alter table signups drop constraint %I', c);
  end loop;
end $$;

alter table signups add constraint signups_status_check
  check (status in ('anotado', 'baja', 'no_show', 'jugo', 'cedio'));

-- las "cedió" guardadas antes de v9 (baja sin hora) pasan a su estado real
update signups set status = 'cedio' where status = 'baja' and cancelled_at is null;

-- 2. Fechas: qué pasó con el turno del club, dónde se jugó, otro día ------------
-- turno: null = usado/pendiente · 'a_favor' = no se usó y queda a favor del
--        mes siguiente · 'perdido' = se pagó y se perdió
-- venue: se jugó en otra cancha (pagaron aparte)
-- play_date: se pasó a otro día (la fecha "slot" del jueves no cambia nunca)
-- recovers: partido extra que usa el turno a favor de otra fecha
alter table events add column if not exists turno text;
alter table events add column if not exists venue text;
alter table events add column if not exists play_date date;
alter table events add column if not exists recovers uuid references events(id) on delete set null;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'events_turno_check') then
    alter table events add constraint events_turno_check check (turno in ('a_favor', 'perdido'));
  end if;
end $$;

-- 3. El resultado queda vinculado a su fecha ----------------------------------
alter table matches add column if not exists event_id uuid references events(id) on delete set null;
create index if not exists matches_event_idx on matches (event_id);

-- 4. "Todo cualquiera": cualquier miembro puede cambiar el día y los cupos ----
drop policy if exists "groups admin update" on groups;
drop policy if exists "groups member update" on groups;
create policy "groups member update" on groups for update
  using (is_member(id)) with check (is_member(id));
