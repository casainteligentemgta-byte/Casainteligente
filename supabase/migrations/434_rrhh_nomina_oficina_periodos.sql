-- 434: nómina del personal de oficina (LOTTT), semanal con pago los viernes.
-- Guarda borradores, aprobación (cierre) y pago, con el detalle por trabajador.
-- Idempotente. RLS igual que las tablas de nómina de obra (333): authenticated con acceso completo; anon sin acceso.

create table if not exists public.rrhh_nomina_oficina_periodos (
  id uuid primary key default gen_random_uuid(),
  -- null = todas las entidades
  entidad_id uuid references public.ci_entidades (id) on delete restrict,
  frecuencia text not null default 'semanal' check (frecuencia in ('semanal', 'quincenal', 'mensual')),
  periodo_inicio date not null,
  periodo_fin date not null,
  fecha_pago date not null,
  clave text not null,
  tasa_bcv_pago numeric(18, 6) not null check (tasa_bcv_pago > 0),
  tasa_bcv_fecha date,
  estado text not null default 'borrador' check (estado in ('borrador', 'calculado', 'aprobado', 'pagado')),
  totales jsonb not null default '{}'::jsonb,
  contexto jsonb not null default '{}'::jsonb,
  notas text,
  guardado_por uuid,
  guardado_at timestamptz,
  aprobado_por uuid,
  aprobado_at timestamptz,
  pagado_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.rrhh_nomina_oficina_periodos is
  'Nómina del personal de oficina (LOTTT). Semanal con pago el viernes por defecto. borrador/calculado → aprobado (montos congelados) → pagado. Reabrir vuelve a calculado.';

-- Un período por entidad (o "todas"), frecuencia e inicio.
create unique index if not exists uq_rrhh_nomina_oficina_periodo
  on public.rrhh_nomina_oficina_periodos (coalesce(entidad_id, '00000000-0000-0000-0000-000000000000'::uuid), frecuencia, periodo_inicio);

create index if not exists idx_rrhh_nomina_oficina_periodos_inicio
  on public.rrhh_nomina_oficina_periodos (periodo_inicio desc);

create table if not exists public.rrhh_nomina_oficina_items (
  id uuid primary key default gen_random_uuid(),
  periodo_id uuid not null references public.rrhh_nomina_oficina_periodos (id) on delete cascade,
  empleado_id uuid not null references public.ci_empleados (id) on delete restrict,
  nombre text not null default '',
  cedula text not null default '',
  cargo text not null default '',
  salario_mensual_ves numeric(16, 2) not null default 0,
  salario_periodo_ves numeric(16, 2) not null default 0,
  cestaticket_ves numeric(16, 2) not null default 0,
  complemento_ves numeric(16, 2) not null default 0,
  bruto_ves numeric(16, 2) not null default 0,
  deducciones_ves numeric(16, 2) not null default 0,
  neto_ves numeric(16, 2) not null default 0,
  neto_usd numeric(14, 2) not null default 0,
  aportes_patronales_ves numeric(16, 2) not null default 0,
  snapshot jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (periodo_id, empleado_id)
);

comment on table public.rrhh_nomina_oficina_items is
  'Detalle por trabajador de una nómina de oficina guardada (snapshot = fila completa del cálculo).';

create index if not exists idx_rrhh_nomina_oficina_items_empleado
  on public.rrhh_nomina_oficina_items (empleado_id);

alter table public.rrhh_nomina_oficina_periodos enable row level security;
alter table public.rrhh_nomina_oficina_items enable row level security;
revoke all on public.rrhh_nomina_oficina_periodos from anon, public;
revoke all on public.rrhh_nomina_oficina_items from anon, public;
grant select, insert, update, delete on public.rrhh_nomina_oficina_periodos to authenticated, service_role;
grant select, insert, update, delete on public.rrhh_nomina_oficina_items to authenticated, service_role;

drop policy if exists rrhh_nomina_oficina_periodos_all_auth on public.rrhh_nomina_oficina_periodos;
create policy rrhh_nomina_oficina_periodos_all_auth
  on public.rrhh_nomina_oficina_periodos
  for all to authenticated
  using (true)
  with check (true);

drop policy if exists rrhh_nomina_oficina_items_all_auth on public.rrhh_nomina_oficina_items;
create policy rrhh_nomina_oficina_items_all_auth
  on public.rrhh_nomina_oficina_items
  for all to authenticated
  using (true)
  with check (true);
