-- 440 · Obreros de confianza en la nómina de la entidad (no en la de la obra)
-- y beneficios adicionales configurables.
--
-- Luis (25-12-2026): «El obrero de confianza no debería ir en la nómina de la obra sino
-- en la entidad. Y podrían tener ciertos beneficios mayores que los demás.»
--
-- Idempotente. RLS igual que 439 (solo service role) en las tablas nuevas.

do $$
begin
  if to_regclass('public.rrhh_liquidacion_trabajador') is null then
    raise notice '440: falta rrhh_liquidacion_trabajador (429)';
    return;
  end if;
  execute 'alter table public.rrhh_liquidacion_trabajador add column if not exists nomina_ambito text';
  execute 'alter table public.rrhh_liquidacion_trabajador add column if not exists categoria_personal text';
  execute 'alter table public.rrhh_liquidacion_trabajador add column if not exists obra_ubicacion_id uuid';
  if not exists (select 1 from pg_constraint where conname = 'rrhh_liquidacion_trabajador_nomina_ambito_chk') then
    alter table public.rrhh_liquidacion_trabajador
      add constraint rrhh_liquidacion_trabajador_nomina_ambito_chk
      check (nomina_ambito is null or nomina_ambito in ('obra', 'entidad'));
  end if;
end $$;

comment on column public.rrhh_liquidacion_trabajador.nomina_ambito is
  'obra = nómina semanal de la obra; entidad = nómina de la entidad (obreros de confianza). Null = obra.';

-- Beneficios adicionales. beneficios = jsonb:
-- {
--   bono_fijo_semanal: { monto, moneda: 'VES'|'USD', salarial },
--   porcentaje_tabulador: { porcentaje, salarial },
--   cestaticket_adicional: { monto, moneda: 'VES'|'USD', salarial },
--   lineas: [{ concepto, monto, moneda, salarial }]
-- }
create table if not exists public.rrhh_beneficios_entidad (
  entidad_id uuid primary key,
  beneficios jsonb not null default '{}'::jsonb,
  updated_by uuid,
  updated_at timestamptz not null default now()
);

create table if not exists public.rrhh_beneficios_trabajador (
  empleado_id uuid primary key,
  beneficios jsonb not null default '{}'::jsonb,
  updated_by uuid,
  updated_at timestamptz not null default now()
);

do $$
begin
  if to_regclass('public.ci_entidades') is not null and not exists (
    select 1 from pg_constraint where conname = 'rrhh_beneficios_entidad_entidad_fkey') then
    alter table public.rrhh_beneficios_entidad
      add constraint rrhh_beneficios_entidad_entidad_fkey foreign key (entidad_id) references public.ci_entidades (id) on delete cascade;
  end if;
  if to_regclass('public.ci_empleados') is not null and not exists (
    select 1 from pg_constraint where conname = 'rrhh_beneficios_trabajador_empleado_fkey') then
    alter table public.rrhh_beneficios_trabajador
      add constraint rrhh_beneficios_trabajador_empleado_fkey foreign key (empleado_id) references public.ci_empleados (id) on delete cascade;
  end if;
end $$;

do $$
declare t text;
begin
  foreach t in array array['rrhh_beneficios_entidad', 'rrhh_beneficios_trabajador'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke all on public.%I from authenticated', t);
    execute format('revoke all on public.%I from public', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;

notify pgrst, 'reload schema';
