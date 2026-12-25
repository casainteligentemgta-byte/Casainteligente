-- 443 · Beneficios de obreros de confianza: apartado por entidad con beneficios
-- que se crean, editan, desactivan y eliminan, y excepciones por trabajador.
--
-- Luis (25-12-2026): «Los beneficios extras crea un apartado que los establezca en la Aplicación».
--
-- Cada beneficio: nombre, tipo (monto_fijo | porcentaje_salario | dias_adicionales), valor,
-- moneda (USD | VES), frecuencia (semanal | mensual | anual | unica), salarial,
-- vigencia_desde / vigencia_hasta, activo.
-- empleado_id null = beneficio de la entidad. empleado_id con valor = beneficio propio del
-- trabajador, o excepción de un beneficio de la entidad si reemplaza_id apunta a ese beneficio.
-- Idempotente. RLS: solo service role (igual que 440).

create table if not exists public.rrhh_beneficios_confianza (
  id uuid primary key default gen_random_uuid(),
  entidad_id uuid not null,
  empleado_id uuid,
  reemplaza_id uuid references public.rrhh_beneficios_confianza (id) on delete cascade,
  nombre text not null,
  tipo text not null default 'monto_fijo',
  valor numeric(14,4) not null default 0,
  moneda text not null default 'VES',
  frecuencia text not null default 'semanal',
  salarial boolean not null default false,
  vigencia_desde date,
  vigencia_hasta date,
  activo boolean not null default true,
  notas text,
  created_by uuid,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'rrhh_beneficios_confianza_tipo_chk') then
    alter table public.rrhh_beneficios_confianza add constraint rrhh_beneficios_confianza_tipo_chk
      check (tipo in ('monto_fijo', 'porcentaje_salario', 'dias_adicionales'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'rrhh_beneficios_confianza_moneda_chk') then
    alter table public.rrhh_beneficios_confianza add constraint rrhh_beneficios_confianza_moneda_chk
      check (moneda in ('USD', 'VES'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'rrhh_beneficios_confianza_frecuencia_chk') then
    alter table public.rrhh_beneficios_confianza add constraint rrhh_beneficios_confianza_frecuencia_chk
      check (frecuencia in ('semanal', 'mensual', 'anual', 'unica'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'rrhh_beneficios_confianza_vigencia_chk') then
    alter table public.rrhh_beneficios_confianza add constraint rrhh_beneficios_confianza_vigencia_chk
      check (vigencia_desde is null or vigencia_hasta is null or vigencia_hasta >= vigencia_desde);
  end if;
  if to_regclass('public.ci_entidades') is not null and not exists (
    select 1 from pg_constraint where conname = 'rrhh_beneficios_confianza_entidad_fkey') then
    alter table public.rrhh_beneficios_confianza
      add constraint rrhh_beneficios_confianza_entidad_fkey foreign key (entidad_id) references public.ci_entidades (id) on delete cascade;
  end if;
  if to_regclass('public.ci_empleados') is not null and not exists (
    select 1 from pg_constraint where conname = 'rrhh_beneficios_confianza_empleado_fkey') then
    alter table public.rrhh_beneficios_confianza
      add constraint rrhh_beneficios_confianza_empleado_fkey foreign key (empleado_id) references public.ci_empleados (id) on delete cascade;
  end if;
end $$;

create index if not exists rrhh_beneficios_confianza_entidad_idx on public.rrhh_beneficios_confianza (entidad_id);
create index if not exists rrhh_beneficios_confianza_empleado_idx on public.rrhh_beneficios_confianza (empleado_id);
create unique index if not exists rrhh_beneficios_confianza_reemplazo_uq
  on public.rrhh_beneficios_confianza (empleado_id, reemplaza_id) where reemplaza_id is not null;

comment on table public.rrhh_beneficios_confianza is
  'Beneficios adicionales de obreros de confianza por entidad, con excepciones por trabajador (reemplaza_id).';

alter table public.rrhh_beneficios_confianza enable row level security;
revoke all on public.rrhh_beneficios_confianza from anon;
revoke all on public.rrhh_beneficios_confianza from authenticated;
revoke all on public.rrhh_beneficios_confianza from public;
grant select, insert, update, delete on public.rrhh_beneficios_confianza to service_role;

notify pgrst, 'reload schema';
