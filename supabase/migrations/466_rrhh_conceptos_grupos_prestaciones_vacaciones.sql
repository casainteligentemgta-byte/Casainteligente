-- 466: conceptos propios en el cálculo, grupos de nómina, prestaciones (anticipos), vacaciones y tipos de nómina.
-- Idempotente. No se aplica a producción desde el PR.

-- Conceptos propios: monto y forma de cálculo.
alter table public.rrhh_conceptos_nomina add column if not exists modo_monto text not null default 'fijo';
alter table public.rrhh_conceptos_nomina drop constraint if exists rrhh_conceptos_nomina_modo_chk;
alter table public.rrhh_conceptos_nomina add constraint rrhh_conceptos_nomina_modo_chk check (modo_monto in ('fijo', 'por_dia'));
alter table public.rrhh_conceptos_nomina add column if not exists monto numeric(18, 4) not null default 0;
alter table public.rrhh_conceptos_nomina add column if not exists moneda text not null default 'VES';
alter table public.rrhh_conceptos_nomina drop constraint if exists rrhh_conceptos_nomina_moneda_chk;
alter table public.rrhh_conceptos_nomina add constraint rrhh_conceptos_nomina_moneda_chk check (moneda in ('VES', 'USD'));

comment on column public.rrhh_conceptos_nomina.modo_monto is 'fijo = monto por período; por_dia = monto × días laborados del período.';

-- Conceptos propios asignados a un trabajador (se aplican en cada nómina mientras estén activos).
create table if not exists public.rrhh_concepto_asignaciones (
  id uuid primary key default gen_random_uuid(),
  concepto_id uuid not null references public.rrhh_conceptos_nomina (id) on delete cascade,
  empleado_id uuid not null references public.ci_empleados (id) on delete cascade,
  -- Multiplicador: días si el concepto es por día y se quiere fijar; si es nulo se usan los días laborados.
  cantidad numeric(10, 2),
  -- Monto propio del trabajador; si es nulo se usa el monto del concepto.
  monto numeric(18, 4),
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (concepto_id, empleado_id)
);

-- Grupo de nómina y tipo en los períodos existentes.
alter table public.ci_nomina_obra_periodos add column if not exists grupo_id uuid references public.rrhh_grupos_nomina (id) on delete set null;
alter table public.rrhh_nomina_oficina_periodos add column if not exists grupo_id uuid references public.rrhh_grupos_nomina (id) on delete set null;

-- Trabajadores del grupo.
create table if not exists public.rrhh_grupo_nomina_trabajadores (
  grupo_id uuid not null references public.rrhh_grupos_nomina (id) on delete cascade,
  empleado_id uuid not null references public.ci_empleados (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (grupo_id, empleado_id)
);

-- Anticipos de prestaciones (hasta 75 % de lo acumulado).
create table if not exists public.rrhh_prestaciones_anticipos (
  id uuid primary key default gen_random_uuid(),
  empleado_id uuid not null references public.ci_empleados (id) on delete cascade,
  entidad_id uuid references public.ci_entidades (id) on delete set null,
  fecha date not null,
  monto_usd numeric(18, 4) not null check (monto_usd > 0),
  monto_ves numeric(18, 2) not null default 0,
  tasa_bcv numeric(18, 6),
  acumulado_usd numeric(18, 4),
  motivo text,
  asiento_id uuid,
  created_at timestamptz not null default now()
);

-- Vacaciones: días programados y pagados por trabajador.
create table if not exists public.rrhh_vacaciones_movimientos (
  id uuid primary key default gen_random_uuid(),
  empleado_id uuid not null references public.ci_empleados (id) on delete cascade,
  estado text not null check (estado in ('programado', 'pagado')),
  dias numeric(8, 2) not null check (dias > 0),
  fecha_desde date,
  fecha_hasta date,
  monto_ves numeric(18, 2),
  notas text,
  created_at timestamptz not null default now()
);

-- Nóminas especiales: vacaciones, anticipo de utilidades, utilidades y liquidación.
create table if not exists public.rrhh_nominas_especiales (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('vacaciones', 'anticipo_utilidades', 'utilidades', 'liquidacion')),
  empleado_id uuid not null references public.ci_empleados (id) on delete cascade,
  entidad_id uuid references public.ci_entidades (id) on delete set null,
  grupo_id uuid references public.rrhh_grupos_nomina (id) on delete set null,
  fecha date not null,
  porcentaje_anticipo numeric(6, 2),
  modalidad text,
  monto_usd numeric(18, 4) not null default 0,
  monto_ves numeric(18, 2) not null default 0,
  tasa_bcv numeric(18, 6),
  detalle jsonb not null default '{}'::jsonb,
  estado text not null default 'borrador' check (estado in ('borrador', 'aprobado', 'pagado')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Asientos de anticipos de prestaciones: ampliar el origen permitido.
alter table public.rrhh_asientos_nomina drop constraint if exists rrhh_asientos_nomina_origen_check;
alter table public.rrhh_asientos_nomina add constraint rrhh_asientos_nomina_origen_check check (origen in ('obra', 'oficina', 'anticipo_prestaciones', 'nomina_especial'));

do $$
declare t text;
begin
  foreach t in array array['rrhh_concepto_asignaciones', 'rrhh_grupo_nomina_trabajadores', 'rrhh_prestaciones_anticipos', 'rrhh_vacaciones_movimientos', 'rrhh_nominas_especiales']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, public', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated, service_role', t);
    execute format('drop policy if exists %I on public.%I', t || '_auth', t);
    execute format('create policy %I on public.%I for all to authenticated using (true) with check (true)', t || '_auth', t);
  end loop;
end $$;
