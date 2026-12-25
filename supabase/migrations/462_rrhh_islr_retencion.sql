-- 462: retención de ISLR sobre sueldos y salarios (formulario AR-I por trabajador, parámetros versionados).
-- Idempotente. No inserta valores de la Unidad Tributaria: la fija Luis en la pantalla de ISLR.

-- Parámetros versionados: valor de la UT, tarifa N° 1, deducción única y rebajas.
create table if not exists public.rrhh_islr_parametros (
  id uuid primary key default gen_random_uuid(),
  vigente_desde date not null unique,
  -- Bs. por unidad tributaria. Nulo = sin definir: no se retiene ISLR hasta que se indique.
  unidad_tributaria_ves numeric(18, 6) check (unidad_tributaria_ves is null or unidad_tributaria_ves > 0),
  -- Tarifa N° 1 (personas naturales residentes), en UT: [{ "hasta_ut": 1000, "porcentaje": 6, "sustraendo_ut": 0 }, ...]
  -- hasta_ut nulo = último tramo (sin límite).
  tarifa jsonb not null default '[
    {"hasta_ut": 1000, "porcentaje": 6, "sustraendo_ut": 0},
    {"hasta_ut": 1500, "porcentaje": 9, "sustraendo_ut": 30},
    {"hasta_ut": 2000, "porcentaje": 12, "sustraendo_ut": 75},
    {"hasta_ut": 2500, "porcentaje": 16, "sustraendo_ut": 155},
    {"hasta_ut": 3000, "porcentaje": 20, "sustraendo_ut": 255},
    {"hasta_ut": 4000, "porcentaje": 24, "sustraendo_ut": 375},
    {"hasta_ut": 6000, "porcentaje": 29, "sustraendo_ut": 575},
    {"hasta_ut": null, "porcentaje": 34, "sustraendo_ut": 875}
  ]'::jsonb,
  deduccion_unica_ut numeric(10, 2) not null default 774,
  rebaja_personal_ut numeric(10, 2) not null default 10,
  rebaja_carga_familiar_ut numeric(10, 2) not null default 10,
  -- Mínimo de remuneración anual estimada para estar obligado a presentar el AR-I (1.000 UT).
  minimo_estimado_ut numeric(10, 2) not null default 1000,
  notas text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.rrhh_islr_parametros is
  'ISLR: parámetros versionados por vigencia (unidad tributaria en Bs., tarifa N° 1, deducción única 774 UT, rebajas 10 UT). La UT no se precarga.';

-- Formulario AR-I por trabajador y año.
create table if not exists public.rrhh_islr_ari_trabajador (
  id uuid primary key default gen_random_uuid(),
  empleado_id uuid not null references public.ci_empleados (id) on delete cascade,
  anio integer not null check (anio between 2000 and 2100),
  remuneracion_anual_estimada_ves numeric(18, 2) check (remuneracion_anual_estimada_ves is null or remuneracion_anual_estimada_ves >= 0),
  tipo_desgravamen text not null default 'unica' check (tipo_desgravamen in ('unica', 'detallado')),
  desgravamen_detallado_ves numeric(18, 2) check (desgravamen_detallado_ves is null or desgravamen_detallado_ves >= 0),
  cargas_familiares integer not null default 0 check (cargas_familiares >= 0 and cargas_familiares <= 30),
  -- Porcentaje de retención resultante (0 a 34). Se recalcula al guardar.
  porcentaje_retencion numeric(7, 4) check (porcentaje_retencion is null or (porcentaje_retencion >= 0 and porcentaje_retencion <= 100)),
  -- Si es true, se usa porcentaje_retencion tal como lo escribió RRHH.
  porcentaje_manual boolean not null default false,
  detalle jsonb not null default '{}'::jsonb,
  fecha_presentacion date,
  notas text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (empleado_id, anio)
);

comment on table public.rrhh_islr_ari_trabajador is
  'ISLR: datos del formulario AR-I (estimado) por trabajador y año, con el porcentaje de retención resultante que aplica la nómina.';

create index if not exists idx_rrhh_islr_ari_anio on public.rrhh_islr_ari_trabajador (anio, empleado_id);

alter table public.rrhh_islr_parametros enable row level security;
alter table public.rrhh_islr_ari_trabajador enable row level security;
revoke all on public.rrhh_islr_parametros from anon, public;
revoke all on public.rrhh_islr_ari_trabajador from anon, public;
grant select, insert, update, delete on public.rrhh_islr_parametros to authenticated, service_role;
grant select, insert, update, delete on public.rrhh_islr_ari_trabajador to authenticated, service_role;
drop policy if exists rrhh_islr_parametros_auth on public.rrhh_islr_parametros;
create policy rrhh_islr_parametros_auth on public.rrhh_islr_parametros for all to authenticated using (true) with check (true);
drop policy if exists rrhh_islr_ari_trabajador_auth on public.rrhh_islr_ari_trabajador;
create policy rrhh_islr_ari_trabajador_auth on public.rrhh_islr_ari_trabajador for all to authenticated using (true) with check (true);
