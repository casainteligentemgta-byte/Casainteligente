-- Movimientos de kardex (101 internamiento): permitir anon como en global_inventory.
--
-- Preview: inventory_movements se creó fuera de migraciones en producción.
-- CREATE IF NOT EXISTS permite aplicar 136 en un proyecto vacío; en prod es no-op.

create table if not exists public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  material_id uuid references public.global_inventory(id),
  movement_type_code text not null,
  quantity numeric(15, 2) not null,
  previous_stock numeric(15, 2),
  new_stock numeric(15, 2),
  previous_cost numeric(15, 2),
  new_cost numeric(15, 2),
  reference_id uuid,
  user_id uuid,
  created_at timestamptz default now()
);

alter table public.inventory_movements enable row level security;

drop policy if exists "Allow authenticated Read" on public.inventory_movements;
drop policy if exists "Allow authenticated Insert" on public.inventory_movements;
drop policy if exists "Permitir leer inventory_movements" on public.inventory_movements;
drop policy if exists "Permitir insertar inventory_movements" on public.inventory_movements;

create policy "Permitir leer inventory_movements"
  on public.inventory_movements for select to anon using (true);
create policy "Permitir insertar inventory_movements"
  on public.inventory_movements for insert to anon with check (true);

create policy "Permitir leer inventory_movements authenticated"
  on public.inventory_movements for select to authenticated using (true);
create policy "Permitir insertar inventory_movements authenticated"
  on public.inventory_movements for insert to authenticated with check (true);
