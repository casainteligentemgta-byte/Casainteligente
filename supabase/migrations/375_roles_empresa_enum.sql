-- Paso 1 de 2: valores de rol de empresa en el enum ci_rol_sistema.
-- Va en archivo aparte: Postgres no permite usar un valor de enum recién agregado
-- dentro de la misma transacción. La migración 376 lo usa.
-- Preview: el tipo se creó fuera de migraciones en prod (374 lo crea si falta).

do $$
begin
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                 where n.nspname = 'public' and t.typname = 'ci_rol_sistema') then
    create type public.ci_rol_sistema as enum (
      'super_admin', 'entidad_admin', 'director', 'rrhh'
    );
  end if;
end $$;

ALTER TYPE public.ci_rol_sistema ADD VALUE IF NOT EXISTS 'pm_obra';
ALTER TYPE public.ci_rol_sistema ADD VALUE IF NOT EXISTS 'contador';
ALTER TYPE public.ci_rol_sistema ADD VALUE IF NOT EXISTS 'comprador';
ALTER TYPE public.ci_rol_sistema ADD VALUE IF NOT EXISTS 'almacen_central';
ALTER TYPE public.ci_rol_sistema ADD VALUE IF NOT EXISTS 'solo_lectura';
ALTER TYPE public.ci_rol_sistema ADD VALUE IF NOT EXISTS 'cco_lectura';
