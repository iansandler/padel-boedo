-- ============================================================
-- WIPE TOTAL (pedido por Ian, 26/08/2026): borra TODOS los datos
-- y TODOS los usuarios. IRREVERSIBLE. Ejecutar en el SQL Editor.
-- ============================================================

truncate table ledger, signups, events, abono_months, matches, players, memberships, groups cascade;
delete from auth.users;
