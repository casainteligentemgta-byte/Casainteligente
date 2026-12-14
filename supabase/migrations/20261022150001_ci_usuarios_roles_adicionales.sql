-- Un usuario del bot puede tener un rol principal y roles adicionales (p. ej. Aprobador + Project Manager).
-- Preview: esta versión corre antes de 230. Si la tabla no existe, no-op; 230 añade la columna.

do $$
begin
  if to_regclass('public.ci_usuarios_sistema_telegram') is null then
    raise notice 'ci_usuarios_sistema_telegram no existe aún; skip 20261022150001';
    return;
  end if;
  alter table public.ci_usuarios_sistema_telegram
    add column if not exists roles_adicionales text[] not null default '{}';
  -- Carla Di Matteo (Dimaquinas): Aprobador + Project Manager
  update public.ci_usuarios_sistema_telegram
  set roles_adicionales = array['Project Manager']::text[], updated_at = now()
  where telegram_id = 7971122319;
end $$;
