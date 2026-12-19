-- Ejecución y Control de Obra (paso 2): lead magnet «Muestra sin costo»
-- + columnas de enlace a presupuesto y disciplina de partida.
--
-- NO APLICAR en producción desde este PR: solo el archivo de migración.
-- Idempotente. Notify pgrst al final.

create extension if not exists pgcrypto;

-- ═══════════════════════════════════════════════════════════════════════════
-- 1) obras.presupuesto_id  ·  partidas_obra.disciplina
-- ═══════════════════════════════════════════════════════════════════════════

alter table public.obras add column if not exists presupuesto_id uuid;

do $$
begin
  if to_regclass('public.budgets') is not null
     and not exists (
       select 1 from pg_constraint
       where conname = 'obras_presupuesto_id_fkey' and conrelid = 'public.obras'::regclass
     ) then
    alter table public.obras
      add constraint obras_presupuesto_id_fkey
      foreign key (presupuesto_id) references public.budgets (id) on delete set null;
  end if;
end $$;

create index if not exists obras_presupuesto_id_idx on public.obras (presupuesto_id);

comment on column public.obras.presupuesto_id is
  'FK opcional a public.budgets (presupuesto aprobado). Independiente de ci_proyectos.';

alter table public.partidas_obra add column if not exists disciplina text;
update public.partidas_obra set disciplina = coalesce(disciplina, '') where disciplina is null;
alter table public.partidas_obra alter column disciplina set default '';
alter table public.partidas_obra alter column disciplina set not null;

comment on column public.partidas_obra.disciplina is
  'Disciplina de instalación (CCTV, cerco, acceso, domótica). Vacío si no aplica.';

-- CREATE OR REPLACE no puede insertar columnas en medio (42P16: obra_nombre → disciplina).
drop view if exists public.v_partidas_resumen;

create view public.v_partidas_resumen
with (security_invoker = true) as
select
  p.id as partida_id,
  p.obra_id,
  p.codigo,
  p.descripcion,
  p.unidad,
  p.cantidad_contratada,
  p.precio_unitario,
  p.cantidad_acumulada,
  p.activa,
  p.disciplina,
  o.nombre as obra_nombre,
  o.porcentaje_retencion,
  o.porcentaje_anticipo,
  o.es_muestra,
  o.estado as obra_estado,
  public.control_obra_saldo_disponible(p.cantidad_contratada, p.cantidad_acumulada) as saldo_disponible,
  public.control_obra_porcentaje_contrato(p.cantidad_contratada, p.cantidad_acumulada) as porcentaje_contrato,
  coalesce(hoy.cantidad_medida, 0) as cantidad_medida_hoy,
  public.control_obra_avance_bruto(coalesce(hoy.cantidad_medida, 0), p.precio_unitario) as avance_bruto_dia,
  public.control_obra_avance_neto_dia(
    public.control_obra_avance_bruto(coalesce(hoy.cantidad_medida, 0), p.precio_unitario),
    o.porcentaje_retencion,
    o.porcentaje_anticipo
  ) as avance_neto_dia
from public.partidas_obra p
join public.obras o on o.id = p.obra_id
left join lateral (
  select sum(m.cantidad_medida) as cantidad_medida
  from public.mediciones_diarias m
  where m.partida_id = p.id
    and m.fecha = (timezone('America/Caracas', now()))::date
) hoy on true;

comment on view public.v_partidas_resumen is
  'Fuente de verdad por partida: saldo_disponible, % contrato, avance bruto/neto del día (Caracas). security_invoker = true.';

grant select on table public.v_partidas_resumen to authenticated, service_role;
revoke all on table public.v_partidas_resumen from anon, public;

-- ═══════════════════════════════════════════════════════════════════════════
-- 2) Solicitudes públicas de muestra (lead magnet)
-- ═══════════════════════════════════════════════════════════════════════════

create table if not exists public.control_obra_muestra_solicitudes (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  nombre_contacto text not null,
  telefono text not null default '',
  email text not null default '',
  nombre_proyecto text not null,
  ubicacion text not null default '',
  notas text not null default '',
  foto_storage_path text,
  partidas jsonb not null default '[]'::jsonb,
  estado text not null default 'pendiente',
  obra_id uuid references public.obras (id) on delete set null,
  constraint control_obra_muestra_solicitudes_estado_check
    check (estado in ('pendiente', 'convertida', 'archivada')),
  constraint control_obra_muestra_solicitudes_contacto_check
    check (length(btrim(nombre_contacto)) >= 2),
  constraint control_obra_muestra_solicitudes_proyecto_check
    check (length(btrim(nombre_proyecto)) >= 2)
);

create index if not exists control_obra_muestra_solicitudes_estado_idx
  on public.control_obra_muestra_solicitudes (estado, created_at desc);
create index if not exists control_obra_muestra_solicitudes_obra_id_idx
  on public.control_obra_muestra_solicitudes (obra_id);

comment on table public.control_obra_muestra_solicitudes is
  'Lead magnet «Muestra sin costo»: el prospecto sube foto de valuación o pega 2–3 partidas. Anon INSERT; staff SELECT/UPDATE.';

drop trigger if exists control_obra_muestra_solicitudes_touch_updated_at
  on public.control_obra_muestra_solicitudes;
create trigger control_obra_muestra_solicitudes_touch_updated_at
  before update on public.control_obra_muestra_solicitudes
  for each row execute function private.touch_updated_at();

alter table public.control_obra_muestra_solicitudes enable row level security;

drop policy if exists muestra_solicitudes_insert_anon on public.control_obra_muestra_solicitudes;
drop policy if exists muestra_solicitudes_select_auth on public.control_obra_muestra_solicitudes;
drop policy if exists muestra_solicitudes_insert_auth on public.control_obra_muestra_solicitudes;
drop policy if exists muestra_solicitudes_update_auth on public.control_obra_muestra_solicitudes;
drop policy if exists muestra_solicitudes_delete_auth on public.control_obra_muestra_solicitudes;

create policy muestra_solicitudes_insert_anon on public.control_obra_muestra_solicitudes
  for insert to anon
  with check (estado = 'pendiente' and obra_id is null);

create policy muestra_solicitudes_insert_auth on public.control_obra_muestra_solicitudes
  for insert to authenticated
  with check (true);

create policy muestra_solicitudes_select_auth on public.control_obra_muestra_solicitudes
  for select to authenticated
  using (true);

create policy muestra_solicitudes_update_auth on public.control_obra_muestra_solicitudes
  for update to authenticated
  using (true)
  with check (true);

create policy muestra_solicitudes_delete_auth on public.control_obra_muestra_solicitudes
  for delete to authenticated
  using (true);

revoke all on table public.control_obra_muestra_solicitudes from public;
grant insert on table public.control_obra_muestra_solicitudes to anon;
grant select, insert, update, delete on table public.control_obra_muestra_solicitudes
  to authenticated, service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 3) Storage: foto de la hoja de valuación del prospecto
-- ═══════════════════════════════════════════════════════════════════════════

insert into storage.buckets (id, name, public, file_size_limit)
values ('muestra-control-obra', 'muestra-control-obra', false, 10485760)
on conflict (id) do nothing;

drop policy if exists muestra_control_obra_storage_select on storage.objects;
create policy muestra_control_obra_storage_select
  on storage.objects for select to authenticated
  using (bucket_id = 'muestra-control-obra');

drop policy if exists muestra_control_obra_storage_insert_anon on storage.objects;
create policy muestra_control_obra_storage_insert_anon
  on storage.objects for insert to anon
  with check (bucket_id = 'muestra-control-obra');

drop policy if exists muestra_control_obra_storage_insert_auth on storage.objects;
create policy muestra_control_obra_storage_insert_auth
  on storage.objects for insert to authenticated
  with check (bucket_id = 'muestra-control-obra');

drop policy if exists muestra_control_obra_storage_update on storage.objects;
create policy muestra_control_obra_storage_update
  on storage.objects for update to authenticated
  using (bucket_id = 'muestra-control-obra')
  with check (bucket_id = 'muestra-control-obra');

drop policy if exists muestra_control_obra_storage_delete on storage.objects;
create policy muestra_control_obra_storage_delete
  on storage.objects for delete to authenticated
  using (bucket_id = 'muestra-control-obra');

notify pgrst, 'reload schema';
