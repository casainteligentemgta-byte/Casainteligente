-- El project manager conserva su rol (p. ej. Aprobador para procuras) y además tiene esta marca.
-- Preview: esta versión (timestamp) corre entre 202 y 203, antes de que 230 cree la tabla.
-- Si la tabla no existe, no-op; 230 añade la columna al crearla.

do $$
begin
  if to_regclass('public.ci_usuarios_sistema_telegram') is null then
    raise notice 'ci_usuarios_sistema_telegram no existe aún; skip 20261022150000';
    return;
  end if;
  alter table public.ci_usuarios_sistema_telegram
    add column if not exists es_project_manager boolean not null default false;
end $$;
