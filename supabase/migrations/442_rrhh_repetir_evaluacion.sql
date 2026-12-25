-- «Repetir test»: guarda los resultados anteriores de la evaluación y quién pidió repetirla.
alter table public.ci_empleados
  add column if not exists evaluaciones_anteriores jsonb not null default '[]'::jsonb;

comment on column public.ci_empleados.evaluaciones_anteriores is
  'Historial de evaluaciones anteriores cuando RRHH pide repetir el test (resultado, quién y cuándo).';

create table if not exists public.rrhh_evaluacion_repeticiones (
  id uuid primary key default gen_random_uuid(),
  empleado_id uuid not null references public.ci_empleados(id) on delete cascade,
  examen_id uuid,
  hecho_por uuid,
  hecho_por_email text,
  hecho_at timestamptz not null default now(),
  resultado_anterior jsonb
);

create index if not exists rrhh_evaluacion_repeticiones_empleado_idx
  on public.rrhh_evaluacion_repeticiones (empleado_id, hecho_at desc);

alter table public.rrhh_evaluacion_repeticiones enable row level security;
revoke all on public.rrhh_evaluacion_repeticiones from anon, authenticated;
grant all on public.rrhh_evaluacion_repeticiones to service_role;
