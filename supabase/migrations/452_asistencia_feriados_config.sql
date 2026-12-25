-- 452 · Asistencia: horas extra en sábado/domingo/feriado y fuente de feriados configurable
--
-- 1) rrhh_asistencia_config.extra_en_descanso_feriado (por obra, por defecto true):
--    en sábado, domingo o feriado trabajado, las horas que pasan de la jornada se pagan
--    también como hora extra, además del recargo del día (decisión de Luis, 25/12/2026).
-- 2) Fuente de feriados por entidad (rrhh_feriados_politica.fuente):
--    'lottt' (por defecto, solo nacionales LOTTT art. 184), 'lottt_bancarios' (LOTTT + SUDEBAN)
--    o 'personalizada' (lista propia en rrhh_feriados_entidad, por convención/entidad).
--    La usan la planilla de asistencia, la asistencia diaria y el resumen semanal de nómina.
--
-- Idempotente. RLS activo y sin acceso para anon/authenticated (solo service role).
-- NO APLICAR en producción desde este PR: solo el archivo.

alter table public.rrhh_asistencia_config
  add column if not exists extra_en_descanso_feriado boolean not null default true;

comment on column public.rrhh_asistencia_config.extra_en_descanso_feriado is
  'Sábado/domingo/feriado: horas sobre la jornada también como extra, además del recargo del día (por defecto sí).';

create table if not exists public.rrhh_feriados_politica (
  entidad_id uuid primary key references public.ci_entidades (id) on delete cascade,
  fuente text not null default 'lottt' check (fuente in ('lottt', 'lottt_bancarios', 'personalizada')),
  updated_at timestamptz not null default now(),
  updated_by uuid
);

create table if not exists public.rrhh_feriados_entidad (
  entidad_id uuid not null references public.ci_entidades (id) on delete cascade,
  fecha date not null,
  nombre text not null,
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (entidad_id, fecha)
);

do $$
declare
  t text;
begin
  foreach t in array array['rrhh_feriados_politica', 'rrhh_feriados_entidad']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

notify pgrst, 'reload schema';
