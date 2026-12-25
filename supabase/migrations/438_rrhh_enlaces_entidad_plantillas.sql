-- 438 · Enlaces de postulación por entidad + tipo de personal, plantillas editables
-- (técnicos y oficina) y banco de preguntas propio por entidad.
--
-- Luis (25-12-2026): «debería existir una manera de ir programando la hoja de vida…
-- al enviar el link debe rellenar solo obrero.» «Todos los obreros de todas las entidades
-- deben tener el mismo formato de hoja de vida» (Gaceta Oficial / CCT construcción).
--
-- Cambios:
--   rrhh_postulacion_enlaces  + entidad_id, tipo_personal, vence_el; tipo admite 'entidad_tipo'
--   rrhh_postulaciones        + entidad_id, tipo_personal, formato, respuestas_plantilla, plantilla_snapshot
--   rrhh_hv_plantillas        plantilla de hoja de vida por entidad y tipo (tecnico | oficina)
--   rrhh_test_preguntas_entidad  preguntas propias de una entidad por familia (si no hay, se usa el banco global)
--
-- Seguridad: igual que la 435. RLS activo, sin acceso para anon/authenticated; solo el servidor
-- (service role) desde /api/postulacion/* (público con token) y /api/rrhh/postulaciones/* (equipo.gestionar).
--
-- Preparado para varios clientes a futuro: las tablas nuevas llevan cliente_id (null = Casa Inteligente).
--
-- Idempotente. Defensivo en Preview vacío.

-- ── Enlaces ──────────────────────────────────────────────────────────────
alter table public.rrhh_postulacion_enlaces add column if not exists entidad_id uuid;
alter table public.rrhh_postulacion_enlaces add column if not exists tipo_personal text;
alter table public.rrhh_postulacion_enlaces add column if not exists vence_el date;
alter table public.rrhh_postulacion_enlaces add column if not exists cliente_id uuid;

do $$
declare
  c record;
begin
  if to_regclass('public.rrhh_postulacion_enlaces') is null then
    return;
  end if;
  for c in
    select conname from pg_constraint
    where conrelid = 'public.rrhh_postulacion_enlaces'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%tipo%'
      and pg_get_constraintdef(oid) not ilike '%tipo_personal%'
  loop
    execute format('alter table public.rrhh_postulacion_enlaces drop constraint %I', c.conname);
  end loop;
  if not exists (select 1 from pg_constraint where conname = 'rrhh_postulacion_enlaces_tipo_chk'
                 and conrelid = 'public.rrhh_postulacion_enlaces'::regclass) then
    alter table public.rrhh_postulacion_enlaces
      add constraint rrhh_postulacion_enlaces_tipo_chk check (tipo in ('general', 'cargo', 'entidad_tipo'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'rrhh_postulacion_enlaces_tipo_personal_chk'
                 and conrelid = 'public.rrhh_postulacion_enlaces'::regclass) then
    alter table public.rrhh_postulacion_enlaces
      add constraint rrhh_postulacion_enlaces_tipo_personal_chk
      check (tipo_personal is null or tipo_personal in ('obrero', 'tecnico', 'oficina'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'rrhh_postulacion_enlaces_entidad_tipo_chk'
                 and conrelid = 'public.rrhh_postulacion_enlaces'::regclass) then
    alter table public.rrhh_postulacion_enlaces
      add constraint rrhh_postulacion_enlaces_entidad_tipo_chk
      check (tipo <> 'entidad_tipo' or (entidad_id is not null and tipo_personal is not null));
  end if;
  if to_regclass('public.ci_entidades') is not null
     and not exists (select 1 from pg_constraint where conname = 'rrhh_postulacion_enlaces_entidad_fkey'
                     and conrelid = 'public.rrhh_postulacion_enlaces'::regclass) then
    alter table public.rrhh_postulacion_enlaces
      add constraint rrhh_postulacion_enlaces_entidad_fkey
      foreign key (entidad_id) references public.ci_entidades (id) on delete cascade;
  end if;
end $$;

create index if not exists idx_rrhh_postulacion_enlaces_entidad
  on public.rrhh_postulacion_enlaces (entidad_id, tipo_personal);

comment on column public.rrhh_postulacion_enlaces.vence_el is
  'Último día (hora de Venezuela) en que el enlace acepta postulaciones. Null = sin vencimiento.';

-- ── Postulaciones ────────────────────────────────────────────────────────
alter table public.rrhh_postulaciones add column if not exists entidad_id uuid;
alter table public.rrhh_postulaciones add column if not exists tipo_personal text;
alter table public.rrhh_postulaciones add column if not exists formato text;
alter table public.rrhh_postulaciones add column if not exists respuestas_plantilla jsonb not null default '{}'::jsonb;
alter table public.rrhh_postulaciones add column if not exists plantilla_snapshot jsonb;
alter table public.rrhh_postulaciones add column if not exists cliente_id uuid;

do $$
begin
  if to_regclass('public.ci_entidades') is not null
     and not exists (select 1 from pg_constraint where conname = 'rrhh_postulaciones_entidad_fkey'
                     and conrelid = 'public.rrhh_postulaciones'::regclass) then
    alter table public.rrhh_postulaciones
      add constraint rrhh_postulaciones_entidad_fkey
      foreign key (entidad_id) references public.ci_entidades (id) on delete set null;
  end if;
end $$;

create index if not exists idx_rrhh_postulaciones_entidad on public.rrhh_postulaciones (entidad_id, created_at desc);

comment on column public.rrhh_postulaciones.formato is
  'gaceta = hoja de vida fija de obrero (Gaceta Oficial); plantilla = plantilla de técnico/oficina; estandar = formulario anterior.';
comment on column public.rrhh_postulaciones.respuestas_plantilla is
  'Respuestas a los campos propios de la plantilla (clave → valor). Los archivos van en archivos[].';
comment on column public.rrhh_postulaciones.plantilla_snapshot is
  'Copia de los campos de la plantilla al momento del envío, para mostrar etiquetas aunque luego se edite.';

-- ── Plantillas de hoja de vida (técnicos y oficina) ───────────────────────
create table if not exists public.rrhh_hv_plantillas (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid,
  entidad_id uuid not null,
  tipo_personal text not null check (tipo_personal in ('tecnico', 'oficina')),
  campos jsonb not null default '[]'::jsonb,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists uq_rrhh_hv_plantillas_entidad_tipo
  on public.rrhh_hv_plantillas (entidad_id, tipo_personal);

do $$
begin
  if to_regclass('public.ci_entidades') is not null
     and not exists (select 1 from pg_constraint where conname = 'rrhh_hv_plantillas_entidad_fkey'
                     and conrelid = 'public.rrhh_hv_plantillas'::regclass) then
    alter table public.rrhh_hv_plantillas
      add constraint rrhh_hv_plantillas_entidad_fkey
      foreign key (entidad_id) references public.ci_entidades (id) on delete cascade;
  end if;
end $$;

comment on table public.rrhh_hv_plantillas is
  'Plantilla editable de hoja de vida por entidad y tipo (técnico u oficina). La hoja de vida de obrero es fija (Gaceta) y no tiene plantilla.';

-- ── Banco de preguntas propio por entidad ────────────────────────────────
create table if not exists public.rrhh_test_preguntas_entidad (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid,
  entidad_id uuid not null,
  familia text not null,
  categoria text not null default 'tecnica' check (categoria in ('tecnica', 'seguridad', 'actitud')),
  enunciado text not null,
  opciones jsonb not null,
  correcta smallint not null default 0,
  orden integer not null default 0,
  activa boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_rrhh_test_preguntas_entidad_fam
  on public.rrhh_test_preguntas_entidad (entidad_id, familia, activa, orden);

do $$
begin
  if to_regclass('public.ci_entidades') is not null
     and not exists (select 1 from pg_constraint where conname = 'rrhh_test_preguntas_entidad_entidad_fkey'
                     and conrelid = 'public.rrhh_test_preguntas_entidad'::regclass) then
    alter table public.rrhh_test_preguntas_entidad
      add constraint rrhh_test_preguntas_entidad_entidad_fkey
      foreign key (entidad_id) references public.ci_entidades (id) on delete cascade;
  end if;
end $$;

comment on table public.rrhh_test_preguntas_entidad is
  'Preguntas propias de una entidad para una familia de cargo. Si la entidad tiene preguntas activas en la familia, reemplazan al banco global; si no, se usa el global.';

-- ── RLS (mismo criterio que la 435) ──────────────────────────────────────
do $$
declare
  t text;
begin
  foreach t in array array['rrhh_hv_plantillas', 'rrhh_test_preguntas_entidad'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke all on public.%I from authenticated', t);
    execute format('revoke all on public.%I from public', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;

notify pgrst, 'reload schema';
