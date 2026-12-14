-- 416 · Control de camiones a granel (FASE 1).
--
-- Camiones de proveedores (NO flota propia). Cada viaje crea una recepción de campo
-- con una línea en M3 vía ci_registrar_ingreso_manual_campo (stock una sola vez).
-- Vincular una factura a N viajes posteriores NO debe volver a sumar stock:
-- usar lib/camiones-granel/vincularFacturaViajesGranel.ts (FASE 2: UI de conciliación).

-- ── Catálogo: materiales a granel faltantes (M3), idempotente ─────────────────
insert into public.ci_catalogo_base (
  codigo, categoria, categoria_orden, grupo, nombre, unidad, palabras_clave, orden
)
values
  ('AGR-014', 'Arena, piedra y agregados', 2, 'Materiales', 'Arena integral', 'M3',
    'arena integral granel', 14),
  ('AGR-015', 'Arena, piedra y agregados', 2, 'Materiales', 'Piedra bruta de cantera', 'M3',
    'piedra bruta cantera granel', 15),
  ('AGR-016', 'Arena, piedra y agregados', 2, 'Materiales', 'Piedra bruta de Guarame', 'M3',
    'piedra bruta guarame granel', 16)
on conflict (codigo) do nothing;

-- ── Maestro de camiones de proveedor ─────────────────────────────────────────
create table if not exists public.ci_camiones_granel (
  id uuid primary key default gen_random_uuid(),
  placa text not null,
  capacidad_habitual_m3 numeric(12, 3),
  proveedor_sugerido text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ci_camiones_granel_placa_norm
    check (placa = upper(placa) and placa ~ '^[A-Z0-9]{4,12}$'),
  constraint ci_camiones_granel_capacidad_chk
    check (capacidad_habitual_m3 is null or capacidad_habitual_m3 > 0)
);

create unique index if not exists uq_ci_camiones_granel_placa
  on public.ci_camiones_granel (placa);

comment on table public.ci_camiones_granel is
  'Camiones de proveedores a granel (placa normalizada). No es flota propia (ci_flota_vehiculos). Migración 416.';
comment on column public.ci_camiones_granel.placa is
  'Placa venezolana normalizada: mayúsculas, solo A-Z0-9, 4–12 caracteres.';
comment on column public.ci_camiones_granel.capacidad_habitual_m3 is
  'Capacidad típica del viaje en m³; se ofrece como default al registrar.';

-- ── Viajes ───────────────────────────────────────────────────────────────────
create table if not exists public.ci_viajes_granel (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references public.ci_proyectos (id) on delete restrict,
  ubicacion_id uuid not null references public.inv_ubicaciones (id) on delete restrict,
  camion_id uuid references public.ci_camiones_granel (id) on delete set null,
  placa text not null,
  material_id uuid not null references public.global_inventory (id) on delete restrict,
  material_nombre text not null default '',
  m3 numeric(12, 3) not null,
  proveedor_nombre text not null default '',
  proveedor_id uuid,
  foto_placa_path text not null,
  foto_camion_path text not null,
  foto_material_path text not null,
  recepcion_campo_id uuid references public.ci_recepciones_campo (id) on delete set null,
  contabilidad_compra_id uuid references public.contabilidad_compras (id) on delete set null,
  factura_vinculada_id uuid references public.contabilidad_compras (id) on delete set null,
  stock_aplicado boolean not null default true,
  override_duplicado boolean not null default false,
  created_by text,
  idempotency_key uuid not null,
  created_at timestamptz not null default now(),
  constraint ci_viajes_granel_m3_chk check (m3 > 0),
  constraint ci_viajes_granel_placa_norm
    check (placa = upper(placa) and placa ~ '^[A-Z0-9]{4,12}$')
);

create unique index if not exists uq_ci_viajes_granel_idempotency
  on public.ci_viajes_granel (idempotency_key);

create index if not exists idx_ci_viajes_granel_proyecto_fecha
  on public.ci_viajes_granel (proyecto_id, created_at desc);

create index if not exists idx_ci_viajes_granel_placa_fecha
  on public.ci_viajes_granel (placa, created_at desc);

create index if not exists idx_ci_viajes_granel_material
  on public.ci_viajes_granel (material_id, created_at desc);

create index if not exists idx_ci_viajes_granel_proveedor
  on public.ci_viajes_granel (proveedor_nombre, created_at desc);

create index if not exists idx_ci_viajes_granel_recepcion
  on public.ci_viajes_granel (recepcion_campo_id)
  where recepcion_campo_id is not null;

create index if not exists idx_ci_viajes_granel_dedup
  on public.ci_viajes_granel (proyecto_id, placa, material_id, created_at desc);

comment on table public.ci_viajes_granel is
  'Viaje de camión a granel: 3 fotos, 1 recepción de campo (1 línea M3) y compra provisional. Stock solo en el alta.';
comment on column public.ci_viajes_granel.foto_placa_path is
  'Ruta en bucket procurement-documents (prefijo camiones-granel/).';
comment on column public.ci_viajes_granel.foto_camion_path is
  'Ruta en bucket procurement-documents (prefijo camiones-granel/).';
comment on column public.ci_viajes_granel.foto_material_path is
  'Ruta en bucket procurement-documents (prefijo camiones-granel/).';
comment on column public.ci_viajes_granel.stock_aplicado is
  'true si el stock ya se aplicó vía ci_registrar_ingreso_manual_campo. Una factura posterior se vincula sin sumar stock.';
comment on column public.ci_viajes_granel.factura_vinculada_id is
  'FASE 2: compra/factura real enlazada a uno o más viajes. No dispara stock.';
comment on column public.ci_viajes_granel.idempotency_key is
  'Clave del flujo Telegram; el RPC de recepción usa la misma UUID.';

-- ── RLS: lectura con sesión; escritura solo service_role (bot) ───────────────
alter table public.ci_camiones_granel enable row level security;
alter table public.ci_viajes_granel enable row level security;

drop policy if exists ci_camiones_granel_select_auth on public.ci_camiones_granel;
create policy ci_camiones_granel_select_auth on public.ci_camiones_granel
  for select to authenticated using (true);

drop policy if exists ci_viajes_granel_select_auth on public.ci_viajes_granel;
create policy ci_viajes_granel_select_auth on public.ci_viajes_granel
  for select to authenticated using (true);

revoke all on public.ci_camiones_granel from anon;
revoke all on public.ci_viajes_granel from anon;
grant select on public.ci_camiones_granel to authenticated;
grant select on public.ci_viajes_granel to authenticated;
grant all on public.ci_camiones_granel to service_role;
grant all on public.ci_viajes_granel to service_role;

notify pgrst, 'reload schema';
