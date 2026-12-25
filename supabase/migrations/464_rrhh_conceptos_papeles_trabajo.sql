-- 464: conceptos de nómina propios por entidad y papeles de trabajo mensuales (pago de aportes con planilla y soporte).
-- Idempotente.

create table if not exists public.rrhh_conceptos_nomina (
  id uuid primary key default gen_random_uuid(),
  entidad_id uuid references public.ci_entidades (id) on delete cascade,
  codigo text not null,
  nombre text not null,
  tipo text not null check (tipo in ('asignacion', 'deduccion', 'patronal')),
  salarial boolean not null default true,
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists uq_rrhh_conceptos_nomina_entidad_codigo
  on public.rrhh_conceptos_nomina (coalesce(entidad_id, '00000000-0000-0000-0000-000000000000'::uuid), codigo);

comment on table public.rrhh_conceptos_nomina is
  'Conceptos de nómina propios de cada entidad (ej. BONOTR, bono de transporte). Los conceptos del sistema (001, 002, 005, 020–030) están en el código.';

-- Papeles de trabajo: pago mensual de cada aporte, con número de planilla y soporte PDF.
create table if not exists public.rrhh_papeles_trabajo_pagos (
  id uuid primary key default gen_random_uuid(),
  entidad_id uuid references public.ci_entidades (id) on delete cascade,
  mes text not null check (mes ~ '^[0-9]{4}-[0-9]{2}$'),
  tipo text not null check (tipo in ('seguro_social', 'paro_forzoso', 'faov', 'inces', 'pensiones', 'islr_sueldos')),
  fecha_pago date,
  numero_planilla text,
  monto_ves numeric(18, 2),
  soporte_url text,
  soporte_nombre text,
  notas text,
  registrado_por uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists uq_rrhh_papeles_trabajo_pagos
  on public.rrhh_papeles_trabajo_pagos (coalesce(entidad_id, '00000000-0000-0000-0000-000000000000'::uuid), mes, tipo);

comment on table public.rrhh_papeles_trabajo_pagos is
  'Papeles de trabajo de nómina: pago mensual de IVSS, paro forzoso, FAOV, INCES, pensiones e ISLR de sueldos, con número de planilla y soporte PDF.';

-- Bucket privado para los soportes PDF de los papeles de trabajo.
insert into storage.buckets (id, name, public)
values ('rrhh-papeles-trabajo', 'rrhh-papeles-trabajo', false)
on conflict (id) do nothing;

alter table public.rrhh_conceptos_nomina enable row level security;
alter table public.rrhh_papeles_trabajo_pagos enable row level security;
revoke all on public.rrhh_conceptos_nomina from anon, public;
revoke all on public.rrhh_papeles_trabajo_pagos from anon, public;
grant select, insert, update, delete on public.rrhh_conceptos_nomina to authenticated, service_role;
grant select, insert, update, delete on public.rrhh_papeles_trabajo_pagos to authenticated, service_role;
drop policy if exists rrhh_conceptos_nomina_auth on public.rrhh_conceptos_nomina;
create policy rrhh_conceptos_nomina_auth on public.rrhh_conceptos_nomina for all to authenticated using (true) with check (true);
drop policy if exists rrhh_papeles_trabajo_pagos_auth on public.rrhh_papeles_trabajo_pagos;
create policy rrhh_papeles_trabajo_pagos_auth on public.rrhh_papeles_trabajo_pagos for all to authenticated using (true) with check (true);
