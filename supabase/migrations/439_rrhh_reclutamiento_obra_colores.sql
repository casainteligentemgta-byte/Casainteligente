-- 439 · Reclutamiento por obra, categorías (obrero, obrero de confianza, empleado),
-- test de los 4 colores, borradores de test con IA, edición auditada de postulaciones
-- y contrato al aprobar.
--
-- Luis (25-12-2026): «El departamento de RRHH de cada obra debe poder crear link y
-- sistemas de compartir… reclutar obreros, obreros de confianza, empleados… test de los
-- 4 colores… RRHH poder revisarla y hasta modificarla… si reprueba… base de datos para
-- revisar al usuario en un futuro… si es aprobado se crea el contrato por paquete».
--
-- Idempotente. Defensivo en Preview vacío. RLS igual que 435/438 (solo service role).

-- Enlaces: obra y categoría
alter table public.rrhh_postulacion_enlaces add column if not exists proyecto_id uuid;
alter table public.rrhh_postulacion_enlaces add column if not exists categoria text;

do $$
declare c record;
begin
  if to_regclass('public.rrhh_postulacion_enlaces') is null then return; end if;
  for c in
    select conname from pg_constraint
    where conrelid = 'public.rrhh_postulacion_enlaces'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%tipo_personal%'
  loop
    execute format('alter table public.rrhh_postulacion_enlaces drop constraint %I', c.conname);
  end loop;
  alter table public.rrhh_postulacion_enlaces
    add constraint rrhh_postulacion_enlaces_tipo_personal_chk
    check (tipo_personal is null or tipo_personal in ('obrero', 'obrero_confianza', 'tecnico', 'oficina', 'empleado'));
  if not exists (select 1 from pg_constraint where conname = 'rrhh_postulacion_enlaces_categoria_chk'
                 and conrelid = 'public.rrhh_postulacion_enlaces'::regclass) then
    alter table public.rrhh_postulacion_enlaces
      add constraint rrhh_postulacion_enlaces_categoria_chk
      check (categoria is null or categoria in ('obrero', 'obrero_confianza', 'tecnico', 'oficina', 'empleado'));
  end if;
  if to_regclass('public.ci_proyectos') is not null
     and not exists (select 1 from pg_constraint where conname = 'rrhh_postulacion_enlaces_proyecto_fkey'
                     and conrelid = 'public.rrhh_postulacion_enlaces'::regclass) then
    alter table public.rrhh_postulacion_enlaces
      add constraint rrhh_postulacion_enlaces_proyecto_fkey
      foreign key (proyecto_id) references public.ci_proyectos (id) on delete set null;
  end if;
end $$;

create index if not exists idx_rrhh_postulacion_enlaces_proyecto on public.rrhh_postulacion_enlaces (proyecto_id);

-- Postulaciones: obra, categoría, colores, edición, contrato
alter table public.rrhh_postulaciones add column if not exists proyecto_id uuid;
alter table public.rrhh_postulaciones add column if not exists categoria text;
alter table public.rrhh_postulaciones add column if not exists colores jsonb;
alter table public.rrhh_postulaciones add column if not exists colores_dominante text;
alter table public.rrhh_postulaciones add column if not exists editado_por uuid;
alter table public.rrhh_postulaciones add column if not exists editado_at timestamptz;
alter table public.rrhh_postulaciones add column if not exists contrato_id uuid;
alter table public.rrhh_postulaciones add column if not exists contrato_pdf_path text;
alter table public.rrhh_postulaciones add column if not exists motivo_rechazo text;

do $$
begin
  if to_regclass('public.ci_proyectos') is not null
     and not exists (select 1 from pg_constraint where conname = 'rrhh_postulaciones_proyecto_fkey'
                     and conrelid = 'public.rrhh_postulaciones'::regclass) then
    alter table public.rrhh_postulaciones
      add constraint rrhh_postulaciones_proyecto_fkey
      foreign key (proyecto_id) references public.ci_proyectos (id) on delete set null;
  end if;
end $$;

create index if not exists idx_rrhh_postulaciones_proyecto on public.rrhh_postulaciones (proyecto_id, created_at desc);

comment on column public.rrhh_postulaciones.colores is
  'Test de los 4 colores (perfil tipo DISC): puntajes rojo, amarillo, verde, azul y respuestas.';
comment on column public.rrhh_postulaciones.categoria is
  'obrero | obrero_confianza | tecnico | oficina | empleado. obrero_confianza se trata como obrero (hoja Gaceta fija).';

-- Auditoría de ediciones de RRHH
create table if not exists public.rrhh_postulacion_auditoria (
  id uuid primary key default gen_random_uuid(),
  postulacion_id uuid not null references public.rrhh_postulaciones (id) on delete cascade,
  actor_id uuid,
  accion text not null default 'editar',
  cambios jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_rrhh_postulacion_auditoria_post on public.rrhh_postulacion_auditoria (postulacion_id, created_at desc);

-- Borradores de test generados con IA (requieren aprobación de RRHH)
create table if not exists public.rrhh_test_borradores (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid,
  entidad_id uuid,
  familia text not null,
  oficio text,
  preguntas jsonb not null default '[]'::jsonb,
  estado text not null default 'borrador' check (estado in ('borrador', 'aprobado', 'descartado')),
  modelo text,
  created_by uuid,
  revisado_por uuid,
  revisado_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_rrhh_test_borradores_estado on public.rrhh_test_borradores (estado, created_at desc);

do $$
declare t text;
begin
  foreach t in array array['rrhh_postulacion_auditoria', 'rrhh_test_borradores'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke all on public.%I from authenticated', t);
    execute format('revoke all on public.%I from public', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;

notify pgrst, 'reload schema';

-- Selfie obligatoria (referencia para asistencia con reconocimiento facial) y consentimiento biométrico.
alter table public.rrhh_postulaciones add column if not exists selfie_path text;
alter table public.rrhh_postulaciones add column if not exists consentimiento_biometrico boolean not null default false;
alter table public.rrhh_postulaciones add column if not exists consentimiento_biometrico_at timestamptz;
alter table public.rrhh_postulaciones add column if not exists consentimiento_biometrico_texto text;

comment on column public.rrhh_postulaciones.selfie_path is
  'Selfie tomada con la cámara en la hoja de vida (bucket privado worker-docs). Referencia para asistencia con reconocimiento facial.';
comment on column public.rrhh_postulaciones.consentimiento_biometrico_at is
  'Momento en que el postulante autorizó el uso de su imagen facial para el control de asistencia.';
