-- 463: asiento contable de cada nómina aprobada y plan de cuentas configurable por entidad.
-- Idempotente.

create table if not exists public.rrhh_plan_cuentas_nomina (
  entidad_id uuid not null references public.ci_entidades (id) on delete cascade,
  clave text not null check (clave in (
    'sueldos_salarios', 'cestaticket', 'gasto_ivss', 'gasto_rpe', 'gasto_faov', 'gasto_inces', 'gasto_pensiones',
    'gasto_lopcymat', 'gasto_prestaciones', 'gasto_utilidades', 'gasto_vacaciones',
    'nomina_por_pagar', 'retencion_ivss', 'retencion_rpe', 'retencion_faov', 'retencion_islr',
    'aportes_patronales_por_pagar', 'provision_prestaciones', 'provision_utilidades', 'provision_vacaciones',
    'aportes_patronales_gasto', 'retenciones_por_pagar', 'ivss_por_pagar', 'paro_forzoso_por_pagar',
    'faov_por_pagar', 'inces_por_pagar', 'pensiones_por_pagar', 'lopcymat_por_pagar', 'bancos'
  )),
  codigo text not null,
  nombre text not null,
  updated_at timestamptz not null default now(),
  primary key (entidad_id, clave)
);

comment on table public.rrhh_plan_cuentas_nomina is
  'Plan de cuentas de la nómina por entidad. Si una clave no está configurada se usa la cuenta por defecto del sistema.';

create table if not exists public.rrhh_asientos_nomina (
  id uuid primary key default gen_random_uuid(),
  -- obra = ci_nomina_obra_periodos; oficina = rrhh_nomina_oficina_periodos
  origen text not null check (origen in ('obra', 'oficina')),
  periodo_id uuid not null,
  entidad_id uuid references public.ci_entidades (id) on delete set null,
  numero integer,
  fecha date not null,
  descripcion text not null default '',
  estado_nomina text,
  total_debe_ves numeric(18, 2) not null default 0,
  total_haber_ves numeric(18, 2) not null default 0,
  -- [{ clave, cuenta, nombre, descripcion, debe, haber }]
  lineas jsonb not null default '[]'::jsonb,
  generado_por uuid,
  generado_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (origen, periodo_id)
);

comment on table public.rrhh_asientos_nomina is
  'Asiento contable de cada nómina aprobada o pagada (obra u oficina). Se regenera si la nómina se reabre y se vuelve a aprobar.';

create index if not exists idx_rrhh_asientos_nomina_fecha on public.rrhh_asientos_nomina (fecha desc);
create index if not exists idx_rrhh_asientos_nomina_entidad on public.rrhh_asientos_nomina (entidad_id, fecha desc);

alter table public.rrhh_plan_cuentas_nomina enable row level security;
alter table public.rrhh_asientos_nomina enable row level security;
revoke all on public.rrhh_plan_cuentas_nomina from anon, public;
revoke all on public.rrhh_asientos_nomina from anon, public;
grant select, insert, update, delete on public.rrhh_plan_cuentas_nomina to authenticated, service_role;
grant select, insert, update, delete on public.rrhh_asientos_nomina to authenticated, service_role;
drop policy if exists rrhh_plan_cuentas_nomina_auth on public.rrhh_plan_cuentas_nomina;
create policy rrhh_plan_cuentas_nomina_auth on public.rrhh_plan_cuentas_nomina for all to authenticated using (true) with check (true);
drop policy if exists rrhh_asientos_nomina_auth on public.rrhh_asientos_nomina;
create policy rrhh_asientos_nomina_auth on public.rrhh_asientos_nomina for all to authenticated using (true) with check (true);

-- Tipo de asiento: aprobacion (al aprobar la nómina) o pago (al registrar el pago).
alter table public.rrhh_asientos_nomina add column if not exists tipo text not null default 'aprobacion';
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'rrhh_asientos_nomina_tipo_chk'
      and conrelid = 'public.rrhh_asientos_nomina'::regclass
  ) then
    alter table public.rrhh_asientos_nomina add constraint rrhh_asientos_nomina_tipo_chk check (tipo in ('aprobacion', 'pago'));
  end if;
end $$;
alter table public.rrhh_asientos_nomina drop constraint if exists rrhh_asientos_nomina_origen_periodo_id_key;
create unique index if not exists uq_rrhh_asientos_nomina_origen_periodo_tipo
  on public.rrhh_asientos_nomina (origen, periodo_id, tipo);

-- Registro del pago de la nómina: fecha, instrumento (cuenta bancaria) y referencia.
create table if not exists public.rrhh_pagos_nomina (
  id uuid primary key default gen_random_uuid(),
  origen text not null check (origen in ('obra', 'oficina')),
  periodo_id uuid not null,
  entidad_id uuid references public.ci_entidades (id) on delete set null,
  fecha_pago date not null,
  instrumento text not null default '',
  referencia text,
  monto_ves numeric(18, 2) not null default 0,
  registrado_por uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (origen, periodo_id)
);

comment on table public.rrhh_pagos_nomina is
  'Pago registrado de una nómina aprobada: fecha, instrumento (banco / cuenta) y referencia. Genera el asiento de pago (Debe nómina por pagar, Haber bancos).';

-- Grupos de nómina: frecuencia, moneda y cuenta de nómina por pagar.
create table if not exists public.rrhh_grupos_nomina (
  id uuid primary key default gen_random_uuid(),
  entidad_id uuid references public.ci_entidades (id) on delete cascade,
  nombre text not null,
  frecuencia text not null default 'semanal' check (frecuencia in ('semanal', 'quincenal', 'mensual')),
  moneda text not null default 'VES' check (moneda in ('VES', 'USD')),
  cuenta_nomina_por_pagar text not null default '2.4.01',
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.rrhh_grupos_nomina is
  'Grupos de nómina por entidad: frecuencia, moneda y cuenta contable de nómina por pagar (por defecto 2.4.01).';

alter table public.rrhh_pagos_nomina enable row level security;
alter table public.rrhh_grupos_nomina enable row level security;
revoke all on public.rrhh_pagos_nomina from anon, public;
revoke all on public.rrhh_grupos_nomina from anon, public;
grant select, insert, update, delete on public.rrhh_pagos_nomina to authenticated, service_role;
grant select, insert, update, delete on public.rrhh_grupos_nomina to authenticated, service_role;
drop policy if exists rrhh_pagos_nomina_auth on public.rrhh_pagos_nomina;
create policy rrhh_pagos_nomina_auth on public.rrhh_pagos_nomina for all to authenticated using (true) with check (true);
drop policy if exists rrhh_grupos_nomina_auth on public.rrhh_grupos_nomina;
create policy rrhh_grupos_nomina_auth on public.rrhh_grupos_nomina for all to authenticated using (true) with check (true);
