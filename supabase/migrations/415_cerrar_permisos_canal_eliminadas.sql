-- 415 · Cierra permisos de más en ci_facturas_canal_eliminadas (creada en 414).
-- Los privilegios por defecto del esquema dejaban a «authenticated» con INSERT, UPDATE,
-- DELETE, TRUNCATE, etc. RLS bloquea escrituras fila a fila, pero NO bloquea TRUNCATE.
-- Queda: authenticated solo SELECT (con su política), anon nada, service_role todo
-- (el DELETE de /api/facturas-canal/pendientes/[id] inserta con service role).
-- Idempotente.

revoke all on table public.ci_facturas_canal_eliminadas from anon, authenticated;
grant select on table public.ci_facturas_canal_eliminadas to authenticated;
grant all on table public.ci_facturas_canal_eliminadas to service_role;

notify pgrst, 'reload schema';
