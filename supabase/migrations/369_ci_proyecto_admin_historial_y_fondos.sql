-- Historial del porcentaje de administración (con vigencia).
create table if not exists public.ci_proyecto_admin_historial (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references public.ci_proyectos(id) on delete cascade,
  porcentaje numeric not null check (porcentaje >= 0 and porcentaje <= 100),
  vigente_desde date not null,
  creado_por text,
  created_at timestamptz not null default now()
);
create index if not exists ci_proyecto_admin_historial_proy_idx
  on public.ci_proyecto_admin_historial (proyecto_id, vigente_desde desc);

-- Fondos que el propietario envía para la obra administrada (nombre distinto a ci_proyecto_fondos, que ya existe).
create table if not exists public.ci_obra_fondos_propietario (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references public.ci_proyectos(id) on delete cascade,
  fecha date not null,
  monto numeric not null check (monto > 0),
  moneda text not null default 'USD' check (moneda in ('USD','VES')),
  referencia text,
  created_at timestamptz not null default now()
);
create index if not exists ci_obra_fondos_propietario_proy_idx
  on public.ci_obra_fondos_propietario (proyecto_id, fecha);

-- Preview: en prod existe fecha_inicio; en cadena vacía está obra_fecha_inicio (086).
alter table public.ci_proyectos add column if not exists fecha_inicio date;

-- Carga inicial: el % actual de cada obra queda vigente desde su inicio (o hoy si no tiene fecha).
insert into public.ci_proyecto_admin_historial (proyecto_id, porcentaje, vigente_desde, creado_por)
select p.id, p.porcentaje_admin, coalesce(p.fecha_inicio, p.obra_fecha_inicio, current_date), 'migracion_369'
from public.ci_proyectos p
where p.porcentaje_admin is not null
  and not exists (
    select 1 from public.ci_proyecto_admin_historial h
    where h.proyecto_id = p.id and h.creado_por = 'migracion_369'
  );

alter table public.ci_proyecto_admin_historial enable row level security;
alter table public.ci_obra_fondos_propietario enable row level security;

drop policy if exists "authenticated all admin_historial" on public.ci_proyecto_admin_historial;
create policy "authenticated all admin_historial" on public.ci_proyecto_admin_historial
  for all to authenticated using (true) with check (true);

drop policy if exists "authenticated all fondos_propietario" on public.ci_obra_fondos_propietario;
create policy "authenticated all fondos_propietario" on public.ci_obra_fondos_propietario
  for all to authenticated using (true) with check (true);

notify pgrst, 'reload schema';
