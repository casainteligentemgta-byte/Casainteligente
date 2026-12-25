-- 450 · Asistencia en obra con reconocimiento facial + enlace de solo lectura para el sindicato
--
-- Tablas nuevas (todas con RLS activo y sin acceso para anon/authenticated: solo el
-- servidor, con service role, lee y escribe después de validar sesión+permiso o token):
--   rrhh_asistencia_kioscos            kiosco (tablet/teléfono) por obra, token hasheado
--   rrhh_asistencia_rostros            embedding facial de referencia por trabajador + consentimiento
--   rrhh_asistencia_pin                PIN de respaldo (hash) por trabajador
--   rrhh_asistencia_dispositivos       terminales Hikvision (secreto hasheado por equipo)
--   rrhh_asistencia_hik_mapa           employeeNo de la terminal → trabajador (si no coincide con la cédula)
--   rrhh_asistencia_marcajes           marcaciones crudas entrada/salida (facial, PIN, Hikvision, manual)
--   rrhh_asistencia_config             parámetros por obra (jornada, umbrales, redondeo)
--   rrhh_feriados                      feriados nacionales configurables
--   rrhh_asistencia_planillas          planilla semanal por obra (borrador / aprobada)
--   rrhh_asistencia_planilla_dias      celdas trabajador × día de la planilla
--   rrhh_asistencia_planilla_auditoria cambios de RRHH/capataz sobre la planilla
--   rrhh_sindicato_enlaces             enlaces revocables de solo lectura para el sindicato
--   rrhh_sindicato_accesos             registro de cada acceso al enlace del sindicato
--
-- Compatibilidad: NO toca tablas de postulación. El consentimiento biométrico se guarda
-- en rrhh_asistencia_rostros (propio de este módulo); si otra migración agrega una columna
-- de consentimiento en ci_empleados, se respeta también (ver lib/rrhh/asistenciaFacial).
--
-- Idempotente. Bucket privado para fotos de marcación y referencia.
-- NO APLICAR en producción desde este PR: solo el archivo.

create extension if not exists pgcrypto;

-- ── Bucket privado ───────────────────────────────────────────────────────
do $$
begin
  if to_regclass('storage.buckets') is null then
    raise notice '450: storage.buckets no existe; se omite bucket';
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('rrhh-asistencia-facial', 'rrhh-asistencia-facial', false, 2097152,
          array['image/jpeg', 'image/png', 'image/webp'])
  on conflict (id) do update set public = false;
end $$;

-- ── Kioscos ──────────────────────────────────────────────────────────────
create table if not exists public.rrhh_asistencia_kioscos (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references public.ci_proyectos (id) on delete cascade,
  obra_id uuid,
  nombre text not null default 'Kiosco',
  token_hash text not null unique,
  token_pista text,
  activo boolean not null default true,
  creado_por uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  ultimo_uso_at timestamptz,
  revocado_at timestamptz
);
create index if not exists idx_rrhh_asist_kioscos_proyecto on public.rrhh_asistencia_kioscos (proyecto_id);

-- ── Rostros de referencia ────────────────────────────────────────────────
create table if not exists public.rrhh_asistencia_rostros (
  id uuid primary key default gen_random_uuid(),
  empleado_id uuid not null references public.ci_empleados (id) on delete cascade,
  embedding jsonb not null,
  modelo text not null default 'human-faceres',
  dimension integer not null,
  foto_path text,
  origen text not null default 'rrhh_captura'
    check (origen in ('rrhh_captura', 'selfie_hoja_vida', 'foto_perfil')),
  consentimiento boolean not null default false,
  consentimiento_at timestamptz,
  consentimiento_medio text,
  activo boolean not null default true,
  registrado_por uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists uq_rrhh_asist_rostros_activo
  on public.rrhh_asistencia_rostros (empleado_id) where activo;
comment on table public.rrhh_asistencia_rostros is
  'Embedding facial (vector numérico) de referencia por trabajador. Dato biométrico: solo servidor. Solo se usa si consentimiento = true.';

-- ── PIN de respaldo ──────────────────────────────────────────────────────
create table if not exists public.rrhh_asistencia_pin (
  empleado_id uuid primary key references public.ci_empleados (id) on delete cascade,
  pin_hash text not null,
  intentos_fallidos integer not null default 0,
  bloqueado_hasta timestamptz,
  actualizado_por uuid,
  updated_at timestamptz not null default now()
);

-- ── Terminales Hikvision ─────────────────────────────────────────────────
create table if not exists public.rrhh_asistencia_dispositivos (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references public.ci_proyectos (id) on delete cascade,
  obra_id uuid,
  nombre text not null default 'Terminal Hikvision',
  modelo text,
  numero_serie text,
  secreto_hash text not null,
  activo boolean not null default true,
  -- 'auto': alterna entrada/salida según la última marcación del día; 'estado': usa attendanceStatus del evento
  modo_tipo text not null default 'auto' check (modo_tipo in ('auto', 'estado')),
  -- minutos de diferencia con UTC del equipo si envía la hora sin zona (Venezuela = -240)
  zona_minutos integer not null default -240,
  ultimo_evento_at timestamptz,
  ultimo_evento_resumen text,
  creado_por uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_rrhh_asist_disp_proyecto on public.rrhh_asistencia_dispositivos (proyecto_id);

create table if not exists public.rrhh_asistencia_hik_mapa (
  id uuid primary key default gen_random_uuid(),
  dispositivo_id uuid not null references public.rrhh_asistencia_dispositivos (id) on delete cascade,
  employee_no text not null,
  empleado_id uuid not null references public.ci_empleados (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (dispositivo_id, employee_no)
);

-- ── Marcaciones crudas ───────────────────────────────────────────────────
create table if not exists public.rrhh_asistencia_marcajes (
  id uuid primary key default gen_random_uuid(),
  client_uuid uuid not null unique,
  empleado_id uuid references public.ci_empleados (id) on delete set null,
  proyecto_id uuid not null references public.ci_proyectos (id) on delete cascade,
  obra_id uuid,
  kiosco_id uuid references public.rrhh_asistencia_kioscos (id) on delete set null,
  dispositivo_id uuid references public.rrhh_asistencia_dispositivos (id) on delete set null,
  tipo text not null check (tipo in ('entrada', 'salida')),
  marcado_en timestamptz not null,
  recibido_en timestamptz not null default now(),
  fecha_local date not null,
  lat double precision,
  lng double precision,
  precision_m double precision,
  confianza numeric(6,4),
  vivacidad_ok boolean,
  metodo text not null check (metodo in ('facial', 'pin_cedula', 'hikvision', 'manual_rrhh')),
  requiere_revision boolean not null default false,
  revision_estado text not null default 'no_aplica'
    check (revision_estado in ('no_aplica', 'pendiente', 'aprobado', 'rechazado')),
  revisado_por uuid,
  revisado_at timestamptz,
  motivo_revision text,
  foto_path text,
  sin_conexion boolean not null default false,
  anulado boolean not null default false,
  detalle jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_rrhh_asist_marcajes_sitio_fecha
  on public.rrhh_asistencia_marcajes (proyecto_id, fecha_local);
create index if not exists idx_rrhh_asist_marcajes_empleado_fecha
  on public.rrhh_asistencia_marcajes (empleado_id, fecha_local);
create index if not exists idx_rrhh_asist_marcajes_revision
  on public.rrhh_asistencia_marcajes (proyecto_id, revision_estado) where revision_estado = 'pendiente';

-- ── Configuración por obra ───────────────────────────────────────────────
create table if not exists public.rrhh_asistencia_config (
  proyecto_id uuid primary key references public.ci_proyectos (id) on delete cascade,
  -- null = usar horas_jornada_diaria de ci_config_nomina_legal (8 por defecto)
  horas_jornada numeric(4,2),
  -- minutos de descanso (almuerzo) que se descuentan si el trabajador no marcó salida/entrada de almuerzo
  minutos_descanso integer not null default 0,
  -- redondeo de horas extra hacia abajo, en minutos (0 = sin redondeo)
  redondeo_extra_min integer not null default 0,
  -- minutos mínimos después de la jornada para contar hora extra
  tolerancia_extra_min integer not null default 0,
  -- similitud mínima (0–1, escala de @vladmandic/human) para aceptar un rostro
  umbral_similitud numeric(4,3) not null default 0.55,
  -- margen mínimo frente al segundo candidato más parecido
  margen_similitud numeric(4,3) not null default 0.05,
  exigir_vivacidad boolean not null default true,
  updated_at timestamptz not null default now()
);

-- ── Feriados ─────────────────────────────────────────────────────────────
create table if not exists public.rrhh_feriados (
  fecha date primary key,
  nombre text not null,
  ambito text not null default 'nacional' check (ambito in ('nacional', 'regional', 'contractual')),
  activo boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.rrhh_feriados (fecha, nombre) values
  ('2026-01-01', 'Año Nuevo'),
  ('2026-02-16', 'Lunes de Carnaval'),
  ('2026-02-17', 'Martes de Carnaval'),
  ('2026-04-02', 'Jueves Santo'),
  ('2026-04-03', 'Viernes Santo'),
  ('2026-04-19', 'Declaración de la Independencia'),
  ('2026-05-01', 'Día del Trabajador'),
  ('2026-06-24', 'Batalla de Carabobo'),
  ('2026-07-05', 'Día de la Independencia'),
  ('2026-07-24', 'Natalicio del Libertador'),
  ('2026-10-12', 'Día de la Resistencia Indígena'),
  ('2026-12-24', 'Nochebuena'),
  ('2026-12-25', 'Navidad'),
  ('2026-12-31', 'Fin de Año'),
  ('2027-01-01', 'Año Nuevo'),
  ('2027-02-08', 'Lunes de Carnaval'),
  ('2027-02-09', 'Martes de Carnaval'),
  ('2027-03-25', 'Jueves Santo'),
  ('2027-03-26', 'Viernes Santo'),
  ('2027-04-19', 'Declaración de la Independencia'),
  ('2027-05-01', 'Día del Trabajador'),
  ('2027-06-24', 'Batalla de Carabobo'),
  ('2027-07-05', 'Día de la Independencia'),
  ('2027-07-24', 'Natalicio del Libertador'),
  ('2027-10-12', 'Día de la Resistencia Indígena'),
  ('2027-12-24', 'Nochebuena'),
  ('2027-12-25', 'Navidad'),
  ('2027-12-31', 'Fin de Año')
on conflict (fecha) do nothing;

-- ── Planilla semanal ─────────────────────────────────────────────────────
create table if not exists public.rrhh_asistencia_planillas (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references public.ci_proyectos (id) on delete cascade,
  obra_id uuid,
  semana_inicio date not null,
  estado text not null default 'borrador' check (estado in ('borrador', 'aprobada')),
  aprobada_por uuid,
  aprobada_at timestamptz,
  reabierta_por uuid,
  reabierta_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (proyecto_id, semana_inicio)
);

create table if not exists public.rrhh_asistencia_planilla_dias (
  id uuid primary key default gen_random_uuid(),
  planilla_id uuid not null references public.rrhh_asistencia_planillas (id) on delete cascade,
  empleado_id uuid not null references public.ci_empleados (id) on delete cascade,
  fecha date not null,
  estado text not null default 'ausente'
    check (estado in ('presente', 'ausente', 'permiso', 'reposo', 'falta_injustificada')),
  primera_entrada timestamptz,
  ultima_salida timestamptz,
  horas_trabajadas numeric(6,2) not null default 0,
  horas_normales numeric(6,2) not null default 0,
  horas_extra numeric(6,2) not null default 0,
  tipo_dia text not null default 'laborable'
    check (tipo_dia in ('laborable', 'sabado', 'domingo', 'feriado')),
  incompleto boolean not null default false,
  revisar boolean not null default false,
  editado boolean not null default false,
  nota text,
  updated_at timestamptz not null default now(),
  unique (planilla_id, empleado_id, fecha)
);

create table if not exists public.rrhh_asistencia_planilla_auditoria (
  id uuid primary key default gen_random_uuid(),
  planilla_id uuid not null references public.rrhh_asistencia_planillas (id) on delete cascade,
  empleado_id uuid,
  fecha date,
  accion text not null,
  antes jsonb,
  despues jsonb,
  motivo text,
  actor_id uuid,
  created_at timestamptz not null default now()
);
create index if not exists idx_rrhh_asist_plan_audit on public.rrhh_asistencia_planilla_auditoria (planilla_id, created_at);

-- ── Sindicato ────────────────────────────────────────────────────────────
create table if not exists public.rrhh_sindicato_enlaces (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references public.ci_proyectos (id) on delete cascade,
  obra_id uuid,
  etiqueta text,
  token_hash text not null unique,
  token_pista text,
  activo boolean not null default true,
  expira_at timestamptz,
  creado_por uuid,
  created_at timestamptz not null default now(),
  revocado_at timestamptz,
  ultimo_acceso_at timestamptz,
  accesos integer not null default 0
);
create index if not exists idx_rrhh_sindicato_enlaces_proyecto on public.rrhh_sindicato_enlaces (proyecto_id);

create table if not exists public.rrhh_sindicato_accesos (
  id uuid primary key default gen_random_uuid(),
  enlace_id uuid not null references public.rrhh_sindicato_enlaces (id) on delete cascade,
  accedido_at timestamptz not null default now(),
  ip text,
  user_agent text,
  semana date,
  resultado text not null default 'ok'
);

-- ── RLS: todo cerrado salvo service_role ─────────────────────────────────
do $$
declare
  t text;
begin
  foreach t in array array[
    'rrhh_asistencia_kioscos', 'rrhh_asistencia_rostros', 'rrhh_asistencia_pin',
    'rrhh_asistencia_dispositivos', 'rrhh_asistencia_hik_mapa', 'rrhh_asistencia_marcajes',
    'rrhh_asistencia_config', 'rrhh_feriados', 'rrhh_asistencia_planillas',
    'rrhh_asistencia_planilla_dias', 'rrhh_asistencia_planilla_auditoria',
    'rrhh_sindicato_enlaces', 'rrhh_sindicato_accesos'
  ]
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

notify pgrst, 'reload schema';
