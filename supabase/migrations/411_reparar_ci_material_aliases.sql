-- 411 · Reparar ci_material_aliases (242 quedó registrada sin ejecutarse).
--
-- El 03-10-2026 el script `sql_editor_nuclear_realinear_schema_migrations.sql`
-- reescribió supabase_migrations.schema_migrations sin correr el SQL, así que la
-- 242 figura aplicada pero la tabla no existe en producción. La conciliación
-- nota/emergencia ↔ factura (ci_conciliar_frm_con_factura_canal) la lee y fallaba con
--   relation "public.ci_material_aliases" does not exist
--
-- Idempotente: solo crea lo que falte. No toca datos existentes.

create table if not exists public.ci_material_aliases (
  id uuid primary key default gen_random_uuid(),
  entidad_id uuid not null references public.ci_entidades (id) on delete cascade,
  alias_norm text not null,
  material_id uuid not null references public.global_inventory (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint ci_material_aliases_entidad_alias_unique unique (entidad_id, alias_norm)
);

comment on table public.ci_material_aliases is
  'Alias normalizados de materiales por patrono (typos, jerga). Usado en búsqueda inteligente Telegram/app y en la conciliación FRM.';
comment on column public.ci_material_aliases.alias_norm is
  'Texto normalizado (minúsculas, sin tildes). Ej.: kabilla, caviya.';

create index if not exists idx_ci_material_aliases_lookup
  on public.ci_material_aliases (entidad_id, alias_norm);

create index if not exists idx_ci_material_aliases_material
  on public.ci_material_aliases (material_id);

alter table public.ci_material_aliases enable row level security;

drop policy if exists "ci_material_aliases_select_anon" on public.ci_material_aliases;
drop policy if exists "ci_material_aliases_select_auth" on public.ci_material_aliases;
drop policy if exists "ci_material_aliases_all_service" on public.ci_material_aliases;

-- Lectura solo con sesión (desde 342 el inventario no se expone a anon).
create policy "ci_material_aliases_select_auth"
  on public.ci_material_aliases for select to authenticated using (true);

create policy "ci_material_aliases_all_service"
  on public.ci_material_aliases for all to service_role using (true) with check (true);

revoke all on table public.ci_material_aliases from anon;
grant select on table public.ci_material_aliases to authenticated;
grant all on table public.ci_material_aliases to service_role;

-- Normalización alineada con lib/almacen/normalizarTextoMaterial.ts
create or replace function public.ci_normalizar_alias_material(p_text text)
returns text
language sql
immutable
as $$
  select trim(
    regexp_replace(
      regexp_replace(
        lower(
          translate(
            coalesce(p_text, ''),
            'áàäâãéèëêíìïîóòöôõúùüûñÁÀÄÂÃÉÈËÊÍÌÏÎÓÒÖÔÕÚÙÜÛÑ',
            'aaaaaeeeeiiiiooooouuuunAAAAAEEEEIIIIOOOOOUUUUN'
          )
        ),
        '[^a-z0-9 ]',
        ' ',
        'g'
      ),
      '\s+',
      ' ',
      'g'
    )
  );
$$;

comment on function public.ci_normalizar_alias_material(text) is
  'Normaliza alias de material para búsqueda (minúsculas, sin tildes, espacios simples).';

notify pgrst, 'reload schema';
