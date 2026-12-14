-- Líneas de factura: descripción del artículo comprado (no solo FK a inventario previo).
--
-- Preview: purchase_invoices / purchase_details / quality_inspections se crearon
-- fuera de migraciones en producción. CREATE IF NOT EXISTS permite aplicar 132+
-- en un proyecto vacío; en prod es no-op (las tablas ya existen).

create table if not exists public.purchase_invoices (
  id uuid primary key default gen_random_uuid(),
  invoice_number text not null,
  supplier_rif text not null,
  supplier_name text not null,
  date date not null,
  total_amount numeric(15, 2) not null,
  status text default 'PENDIENTE',
  created_at timestamptz default now()
);

create table if not exists public.purchase_details (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid references public.purchase_invoices(id) on delete cascade,
  material_id uuid references public.global_inventory(id),
  quantity numeric(15, 2) not null,
  unit_price numeric(15, 2) not null,
  total_price numeric(15, 2) not null,
  created_at timestamptz default now()
);

create table if not exists public.quality_inspections (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid references public.purchase_invoices(id),
  material_id uuid references public.global_inventory(id),
  quantity numeric(15, 2) not null,
  status text default 'PENDIENTE',
  remarks text,
  purchase_detail_id uuid references public.purchase_details(id),
  created_at timestamptz default now(),
  inspected_at timestamptz,
  inspector_id uuid
);

alter table public.purchase_details
  add column if not exists description text,
  add column if not exists item_code text;

comment on column public.purchase_details.description is 'Descripción del artículo según la factura de compra.';
comment on column public.purchase_details.item_code is 'Código o referencia del proveedor en la factura.';

alter table public.quality_inspections
  add column if not exists line_description text;

comment on column public.quality_inspections.line_description is 'Copia de la descripción de la línea de factura para cuarentena.';
