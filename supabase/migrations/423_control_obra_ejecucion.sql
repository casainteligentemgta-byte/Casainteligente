-- Ejecución y Control de Obra (paso 1) + cimientos de «Muestra sin costo».
--
-- HALLAZGOS DE ESQUEMA (no destructivo):
-- * public.obras YA EXISTE en producción (legacy, 0 filas). Columnas:
--     id, nombre_obra, cliente_nombre, ubicacion_gps (point), presupuesto_total,
--     fecha_inicio, fecha_entrega_prometida, estatus_obra
--     CHECK (planificacion | ejecucion | finalizada | pausada).
--   No se DROP ni se renombra. Se AMPLÍA de forma aditiva. El módulo nuevo
--   lee/escribe `nombre` y `estado`; un trigger mantiene `nombre_obra` y
--   `estatus_obra` (mapeo ejecucion ↔ en_ejecucion) para no romper el legado.
-- * No hay referencias en la app a .from('obras') — tabla huérfana.
-- * public.ci_proyectos = proyectos CRM reales (FK de proyecto_id).
-- * public.proyectos + public.partidas = presupuesto Lulo (no se toca).
-- * public.ci_obras = vista/legado de Talento (no se toca).
--
-- NO APLICAR en producción desde este PR: solo el archivo de migración.
-- Idempotente. Notify pgrst al final.

create extension if not exists pgcrypto;

create schema if not exists private;
revoke all on schema private from public;

-- ═══════════════════════════════════════════════════════════════════════════
-- 1) public.obras — crear si no existe (instalación vacía) y ampliar legado
-- ═══════════════════════════════════════════════════════════════════════════

create table if not exists public.obras (
  id uuid primary key default gen_random_uuid(),
  nombre_obra text not null default '',
  cliente_nombre text,
  ubicacion_gps point,
  presupuesto_total numeric,
  fecha_inicio date,
  fecha_entrega_prometida date,
  estatus_obra text default 'planificacion',
  proyecto_id uuid,
  nombre text not null default '',
  ubicacion text,
  estado text not null default 'planificacion',
  porcentaje_retencion numeric(5, 2) not null default 0,
  porcentaje_anticipo numeric(5, 2) not null default 0,
  es_muestra boolean not null default false,
  token_publico uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.obras add column if not exists nombre_obra text;
alter table public.obras add column if not exists cliente_nombre text;
alter table public.obras add column if not exists ubicacion_gps point;
alter table public.obras add column if not exists presupuesto_total numeric;
alter table public.obras add column if not exists fecha_inicio date;
alter table public.obras add column if not exists fecha_entrega_prometida date;
alter table public.obras add column if not exists estatus_obra text;
alter table public.obras add column if not exists proyecto_id uuid;
alter table public.obras add column if not exists nombre text;
alter table public.obras add column if not exists ubicacion text;
alter table public.obras add column if not exists estado text;
alter table public.obras add column if not exists porcentaje_retencion numeric(5, 2);
alter table public.obras add column if not exists porcentaje_anticipo numeric(5, 2);
alter table public.obras add column if not exists es_muestra boolean;
alter table public.obras add column if not exists token_publico uuid;
alter table public.obras add column if not exists created_at timestamptz;
alter table public.obras add column if not exists updated_at timestamptz;

-- Defaults / not-null seguros sobre tabla vacía o con filas legado.
update public.obras
set
  nombre = coalesce(nullif(btrim(nombre), ''), nullif(btrim(nombre_obra), ''), 'Obra'),
  nombre_obra = coalesce(nullif(btrim(nombre_obra), ''), nullif(btrim(nombre), ''), 'Obra'),
  estado = coalesce(
    nullif(btrim(estado), ''),
    case
      when estatus_obra = 'ejecucion' then 'en_ejecucion'
      when estatus_obra in ('planificacion', 'pausada', 'finalizada') then estatus_obra
      else 'planificacion'
    end
  ),
  porcentaje_retencion = coalesce(porcentaje_retencion, 0),
  porcentaje_anticipo = coalesce(porcentaje_anticipo, 0),
  es_muestra = coalesce(es_muestra, false),
  token_publico = coalesce(token_publico, gen_random_uuid()),
  created_at = coalesce(created_at, now()),
  updated_at = coalesce(updated_at, now());

alter table public.obras alter column nombre set default '';
alter table public.obras alter column nombre set not null;
alter table public.obras alter column estado set default 'planificacion';
alter table public.obras alter column estado set not null;
alter table public.obras alter column porcentaje_retencion set default 0;
alter table public.obras alter column porcentaje_retencion set not null;
alter table public.obras alter column porcentaje_anticipo set default 0;
alter table public.obras alter column porcentaje_anticipo set not null;
alter table public.obras alter column es_muestra set default false;
alter table public.obras alter column es_muestra set not null;
alter table public.obras alter column token_publico set default gen_random_uuid();
alter table public.obras alter column token_publico set not null;
alter table public.obras alter column created_at set default now();
alter table public.obras alter column created_at set not null;
alter table public.obras alter column updated_at set default now();
alter table public.obras alter column updated_at set not null;

alter table public.obras drop constraint if exists obras_estado_check;
alter table public.obras
  add constraint obras_estado_check
  check (estado in ('planificacion', 'en_ejecucion', 'pausada', 'finalizada'));

alter table public.obras drop constraint if exists obras_porcentajes_rango_check;
alter table public.obras
  add constraint obras_porcentajes_rango_check
  check (
    porcentaje_retencion >= 0 and porcentaje_retencion <= 100
    and porcentaje_anticipo >= 0 and porcentaje_anticipo <= 100
    and (porcentaje_retencion + porcentaje_anticipo) <= 100
  );

-- FK a ci_proyectos si existe (proyectos CRM). Nullable: muestra sin costo puede no tener proyecto.
do $$
begin
  if to_regclass('public.ci_proyectos') is not null
     and not exists (
       select 1 from pg_constraint
       where conname = 'obras_proyecto_id_fkey' and conrelid = 'public.obras'::regclass
     ) then
    alter table public.obras
      add constraint obras_proyecto_id_fkey
      foreign key (proyecto_id) references public.ci_proyectos (id) on delete set null;
  end if;
end $$;

create unique index if not exists obras_token_publico_uidx on public.obras (token_publico);
create index if not exists obras_proyecto_id_idx on public.obras (proyecto_id);
create index if not exists obras_estado_idx on public.obras (estado);
create index if not exists obras_es_muestra_idx on public.obras (es_muestra) where es_muestra;

comment on table public.obras is
  'Ejecución y control de obra. Legado (nombre_obra, estatus_obra) se conserva; el módulo usa nombre/estado. es_muestra + token_publico = cimientos de «Muestra sin costo» y enlace público de solo lectura.';
comment on column public.obras.proyecto_id is
  'FK opcional a public.ci_proyectos (proyectos CRM). No apunta a public.proyectos (presupuesto Lulo).';
comment on column public.obras.es_muestra is
  'true = muestra / showroom sin costo (no entra a valuación neta de contrato).';
comment on column public.obras.token_publico is
  'UUID único para compartir la obra en solo lectura sin login. No usar SELECT anónimo sobre la tabla.';
comment on column public.obras.porcentaje_retencion is
  'Retención contractual (%) que se descuenta del avance bruto del día.';
comment on column public.obras.porcentaje_anticipo is
  'Amortización de anticipo (%) que se descuenta del avance bruto del día, junto con la retención.';

-- ═══════════════════════════════════════════════════════════════════════════
-- 2) Tablas hijas
-- ═══════════════════════════════════════════════════════════════════════════

create table if not exists public.partidas_obra (
  id uuid primary key default gen_random_uuid(),
  obra_id uuid not null references public.obras (id) on delete cascade,
  codigo text not null,
  descripcion text not null default '',
  unidad text not null default 'UND',
  cantidad_contratada numeric(14, 4) not null default 0,
  precio_unitario numeric(14, 4) not null default 0,
  cantidad_acumulada numeric(14, 4) not null default 0,
  activa boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint partidas_obra_unidad_check check (unidad in ('UND', 'ML', 'M2', 'PTO')),
  constraint partidas_obra_cantidades_check check (
    cantidad_contratada >= 0 and precio_unitario >= 0 and cantidad_acumulada >= 0
  ),
  constraint partidas_obra_obra_codigo_unique unique (obra_id, codigo)
);

create index if not exists partidas_obra_obra_id_idx on public.partidas_obra (obra_id);
create index if not exists partidas_obra_activa_idx on public.partidas_obra (obra_id) where activa;

comment on table public.partidas_obra is
  'Partidas de ejecución (distintas de public.partidas Lulo). cantidad_acumulada se sincroniza por trigger desde mediciones_diarias.';

create table if not exists public.mediciones_diarias (
  id uuid primary key default gen_random_uuid(),
  client_uuid uuid not null,
  obra_id uuid not null references public.obras (id) on delete cascade,
  partida_id uuid not null references public.partidas_obra (id) on delete cascade,
  fecha date not null,
  cantidad_medida numeric(14, 4) not null,
  observacion text not null default '',
  creado_por uuid,
  created_at timestamptz not null default now(),
  constraint mediciones_diarias_client_uuid_unique unique (client_uuid),
  constraint mediciones_diarias_cantidad_check check (cantidad_medida <> 0)
);

create index if not exists mediciones_diarias_obra_fecha_idx
  on public.mediciones_diarias (obra_id, fecha);
create index if not exists mediciones_diarias_partida_fecha_idx
  on public.mediciones_diarias (partida_id, fecha);
create index if not exists mediciones_diarias_creado_por_idx
  on public.mediciones_diarias (creado_por);

comment on table public.mediciones_diarias is
  'Mediciones de campo. client_uuid UNIQUE permite upsert idempotente desde la cola offline.';
comment on column public.mediciones_diarias.client_uuid is
  'UUID generado en el cliente (crypto.randomUUID) para reintentos offline sin duplicar.';

create table if not exists public.fotos_medicion (
  id uuid primary key default gen_random_uuid(),
  medicion_id uuid not null references public.mediciones_diarias (id) on delete cascade,
  storage_path text not null,
  comentario text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists fotos_medicion_medicion_id_idx on public.fotos_medicion (medicion_id);

comment on table public.fotos_medicion is
  'Evidencia fotográfica de una medición. storage_path relativo al bucket fotos-medicion.';

create table if not exists public.partes_diarios (
  id uuid primary key default gen_random_uuid(),
  obra_id uuid not null references public.obras (id) on delete cascade,
  fecha date not null,
  resumen_tecnico text not null default '',
  incidencias text not null default '',
  estado text not null default 'borrador',
  cerrado_por uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint partes_diarios_estado_check check (estado in ('borrador', 'enviado', 'aprobado')),
  constraint partes_diarios_obra_fecha_unique unique (obra_id, fecha)
);

create index if not exists partes_diarios_obra_fecha_idx on public.partes_diarios (obra_id, fecha desc);
create index if not exists partes_diarios_estado_idx on public.partes_diarios (estado);

comment on table public.partes_diarios is
  'Parte diario de obra: un registro por obra y fecha civil.';

-- ═══════════════════════════════════════════════════════════════════════════
-- 3) Funciones de cálculo (misma aritmética que lib/control-obra/calcularAvance.ts)
-- ═══════════════════════════════════════════════════════════════════════════

create or replace function public.control_obra_saldo_disponible(
  p_cantidad_contratada numeric,
  p_cantidad_acumulada numeric
)
returns numeric
language sql
immutable
security invoker
set search_path = public
as $$
  select round(coalesce(p_cantidad_contratada, 0) - coalesce(p_cantidad_acumulada, 0), 4);
$$;

create or replace function public.control_obra_porcentaje_contrato(
  p_cantidad_contratada numeric,
  p_cantidad_acumulada numeric
)
returns numeric
language sql
immutable
security invoker
set search_path = public
as $$
  select case
    when coalesce(p_cantidad_contratada, 0) > 0
      then round((coalesce(p_cantidad_acumulada, 0) / p_cantidad_contratada) * 100, 4)
    else 0
  end;
$$;

create or replace function public.control_obra_avance_bruto(
  p_cantidad_medida numeric,
  p_precio_unitario numeric
)
returns numeric
language sql
immutable
security invoker
set search_path = public
as $$
  select round(coalesce(p_cantidad_medida, 0) * coalesce(p_precio_unitario, 0), 4);
$$;

create or replace function public.control_obra_avance_neto_dia(
  p_avance_bruto_dia numeric,
  p_porcentaje_retencion numeric,
  p_porcentaje_anticipo numeric
)
returns numeric
language sql
immutable
security invoker
set search_path = public
as $$
  select round(
    coalesce(p_avance_bruto_dia, 0)
      * (1 - (coalesce(p_porcentaje_retencion, 0) + coalesce(p_porcentaje_anticipo, 0)) / 100),
    4
  );
$$;

revoke all on function public.control_obra_saldo_disponible(numeric, numeric) from public;
revoke all on function public.control_obra_porcentaje_contrato(numeric, numeric) from public;
revoke all on function public.control_obra_avance_bruto(numeric, numeric) from public;
revoke all on function public.control_obra_avance_neto_dia(numeric, numeric, numeric) from public;
grant execute on function public.control_obra_saldo_disponible(numeric, numeric) to authenticated, service_role;
grant execute on function public.control_obra_porcentaje_contrato(numeric, numeric) to authenticated, service_role;
grant execute on function public.control_obra_avance_bruto(numeric, numeric) to authenticated, service_role;
grant execute on function public.control_obra_avance_neto_dia(numeric, numeric, numeric) to authenticated, service_role;

comment on function public.control_obra_saldo_disponible(numeric, numeric) is
  'saldo_disponible = cantidad_contratada - cantidad_acumulada. Paridad con calcularAvance.ts.';
comment on function public.control_obra_porcentaje_contrato(numeric, numeric) is
  '% contrato = (acumulada / contratada) * 100 si contratada > 0, si no 0.';
comment on function public.control_obra_avance_bruto(numeric, numeric) is
  'cantidad_medida * precio_unitario. El bruto del día es SUM de esta función.';
comment on function public.control_obra_avance_neto_dia(numeric, numeric, numeric) is
  'avance_neto_dia = bruto * (1 - (retencion + anticipo) / 100). Deducciones: retención + anticipo.';

-- ═══════════════════════════════════════════════════════════════════════════
-- 4) Vista v_partidas_resumen (security_invoker: respeta RLS de las tablas)
-- ═══════════════════════════════════════════════════════════════════════════

create or replace view public.v_partidas_resumen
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

-- ═══════════════════════════════════════════════════════════════════════════
-- 5) Triggers: updated_at, nombre/estado legado, cantidad_acumulada
-- ═══════════════════════════════════════════════════════════════════════════

create or replace function private.touch_updated_at()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists obras_touch_updated_at on public.obras;
create trigger obras_touch_updated_at
  before update on public.obras
  for each row execute function private.touch_updated_at();

drop trigger if exists partidas_obra_touch_updated_at on public.partidas_obra;
create trigger partidas_obra_touch_updated_at
  before update on public.partidas_obra
  for each row execute function private.touch_updated_at();

drop trigger if exists partes_diarios_touch_updated_at on public.partes_diarios;
create trigger partes_diarios_touch_updated_at
  before update on public.partes_diarios
  for each row execute function private.touch_updated_at();

create or replace function private.obras_sync_legado()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_nombre text;
  v_estado text;
begin
  v_nombre := coalesce(nullif(btrim(new.nombre), ''), nullif(btrim(new.nombre_obra), ''), 'Obra');
  new.nombre := v_nombre;
  new.nombre_obra := v_nombre;

  v_estado := coalesce(nullif(btrim(new.estado), ''), 'planificacion');
  if v_estado not in ('planificacion', 'en_ejecucion', 'pausada', 'finalizada') then
    v_estado := case new.estatus_obra
      when 'ejecucion' then 'en_ejecucion'
      when 'planificacion' then 'planificacion'
      when 'pausada' then 'pausada'
      when 'finalizada' then 'finalizada'
      else 'planificacion'
    end;
  end if;
  new.estado := v_estado;
  new.estatus_obra := case v_estado
    when 'en_ejecucion' then 'ejecucion'
    else v_estado
  end;
  return new;
end;
$$;

drop trigger if exists obras_sync_legado on public.obras;
create trigger obras_sync_legado
  before insert or update on public.obras
  for each row execute function private.obras_sync_legado();

create or replace function private.sync_cantidad_acumulada()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old uuid;
  v_new uuid;
begin
  v_old := case when tg_op in ('UPDATE', 'DELETE') then old.partida_id else null end;
  v_new := case when tg_op in ('INSERT', 'UPDATE') then new.partida_id else null end;

  if v_old is not null then
    update public.partidas_obra p
    set cantidad_acumulada = coalesce((
      select sum(m.cantidad_medida) from public.mediciones_diarias m where m.partida_id = v_old
    ), 0)
    where p.id = v_old;
  end if;

  if v_new is not null and v_new is distinct from v_old then
    update public.partidas_obra p
    set cantidad_acumulada = coalesce((
      select sum(m.cantidad_medida) from public.mediciones_diarias m where m.partida_id = v_new
    ), 0)
    where p.id = v_new;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists mediciones_sync_acumulada on public.mediciones_diarias;
create trigger mediciones_sync_acumulada
  after insert or update of partida_id, cantidad_medida or delete
  on public.mediciones_diarias
  for each row execute function private.sync_cantidad_acumulada();

-- ═══════════════════════════════════════════════════════════════════════════
-- 6) Lectura pública por token (sin exponer todas las filas a anon)
-- ═══════════════════════════════════════════════════════════════════════════

create or replace function private.control_obra_por_token(p_token uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_obra public.obras%rowtype;
  v_partidas jsonb;
begin
  if p_token is null then
    return null;
  end if;

  select * into v_obra from public.obras where token_publico = p_token;
  if not found then
    return null;
  end if;

  select coalesce(jsonb_agg(to_jsonb(r) order by r.codigo), '[]'::jsonb)
  into v_partidas
  from public.v_partidas_resumen r
  where r.obra_id = v_obra.id;

  return jsonb_build_object(
    'obra', jsonb_build_object(
      'id', v_obra.id,
      'nombre', v_obra.nombre,
      'ubicacion', v_obra.ubicacion,
      'estado', v_obra.estado,
      'porcentaje_retencion', v_obra.porcentaje_retencion,
      'porcentaje_anticipo', v_obra.porcentaje_anticipo,
      'es_muestra', v_obra.es_muestra,
      'token_publico', v_obra.token_publico
    ),
    'partidas', v_partidas
  );
end;
$$;

revoke all on function private.control_obra_por_token(uuid) from public;

create or replace function public.control_obra_por_token(p_token uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select private.control_obra_por_token(p_token);
$$;

revoke all on function public.control_obra_por_token(uuid) from public;
grant execute on function public.control_obra_por_token(uuid) to anon, authenticated, service_role;

comment on function public.control_obra_por_token(uuid) is
  'Solo lectura de UNA obra por token_publico. Anon no tiene SELECT sobre public.obras.';

-- ═══════════════════════════════════════════════════════════════════════════
-- 7) RLS — TO authenticated; USING + WITH CHECK en UPDATE; anon sin filas
-- ═══════════════════════════════════════════════════════════════════════════

alter table public.obras enable row level security;
alter table public.partidas_obra enable row level security;
alter table public.mediciones_diarias enable row level security;
alter table public.fotos_medicion enable row level security;
alter table public.partes_diarios enable row level security;

-- obras
drop policy if exists obras_select_auth on public.obras;
drop policy if exists obras_insert_auth on public.obras;
drop policy if exists obras_update_auth on public.obras;
drop policy if exists obras_delete_auth on public.obras;
drop policy if exists obras_select_anon on public.obras;
drop policy if exists obras_insert_anon on public.obras;
drop policy if exists obras_update_anon on public.obras;
drop policy if exists obras_delete_anon on public.obras;

create policy obras_select_auth on public.obras
  for select to authenticated
  using (true);

create policy obras_insert_auth on public.obras
  for insert to authenticated
  with check (true);

create policy obras_update_auth on public.obras
  for update to authenticated
  using (true)
  with check (true);

create policy obras_delete_auth on public.obras
  for delete to authenticated
  using (true);

-- partidas_obra (alcance = obras visibles por RLS)
drop policy if exists partidas_obra_select_auth on public.partidas_obra;
drop policy if exists partidas_obra_insert_auth on public.partidas_obra;
drop policy if exists partidas_obra_update_auth on public.partidas_obra;
drop policy if exists partidas_obra_delete_auth on public.partidas_obra;

create policy partidas_obra_select_auth on public.partidas_obra
  for select to authenticated
  using (exists (select 1 from public.obras o where o.id = partidas_obra.obra_id));

create policy partidas_obra_insert_auth on public.partidas_obra
  for insert to authenticated
  with check (exists (select 1 from public.obras o where o.id = partidas_obra.obra_id));

create policy partidas_obra_update_auth on public.partidas_obra
  for update to authenticated
  using (exists (select 1 from public.obras o where o.id = partidas_obra.obra_id))
  with check (exists (select 1 from public.obras o where o.id = partidas_obra.obra_id));

create policy partidas_obra_delete_auth on public.partidas_obra
  for delete to authenticated
  using (exists (select 1 from public.obras o where o.id = partidas_obra.obra_id));

-- mediciones_diarias
drop policy if exists mediciones_diarias_select_auth on public.mediciones_diarias;
drop policy if exists mediciones_diarias_insert_auth on public.mediciones_diarias;
drop policy if exists mediciones_diarias_update_auth on public.mediciones_diarias;
drop policy if exists mediciones_diarias_delete_auth on public.mediciones_diarias;

create policy mediciones_diarias_select_auth on public.mediciones_diarias
  for select to authenticated
  using (exists (select 1 from public.obras o where o.id = mediciones_diarias.obra_id));

create policy mediciones_diarias_insert_auth on public.mediciones_diarias
  for insert to authenticated
  with check (
    exists (select 1 from public.obras o where o.id = mediciones_diarias.obra_id)
    and exists (
      select 1 from public.partidas_obra p
      where p.id = mediciones_diarias.partida_id and p.obra_id = mediciones_diarias.obra_id
    )
  );

create policy mediciones_diarias_update_auth on public.mediciones_diarias
  for update to authenticated
  using (exists (select 1 from public.obras o where o.id = mediciones_diarias.obra_id))
  with check (
    exists (select 1 from public.obras o where o.id = mediciones_diarias.obra_id)
    and exists (
      select 1 from public.partidas_obra p
      where p.id = mediciones_diarias.partida_id and p.obra_id = mediciones_diarias.obra_id
    )
  );

create policy mediciones_diarias_delete_auth on public.mediciones_diarias
  for delete to authenticated
  using (exists (select 1 from public.obras o where o.id = mediciones_diarias.obra_id));

-- fotos_medicion
drop policy if exists fotos_medicion_select_auth on public.fotos_medicion;
drop policy if exists fotos_medicion_insert_auth on public.fotos_medicion;
drop policy if exists fotos_medicion_update_auth on public.fotos_medicion;
drop policy if exists fotos_medicion_delete_auth on public.fotos_medicion;

create policy fotos_medicion_select_auth on public.fotos_medicion
  for select to authenticated
  using (
    exists (
      select 1
      from public.mediciones_diarias m
      join public.obras o on o.id = m.obra_id
      where m.id = fotos_medicion.medicion_id
    )
  );

create policy fotos_medicion_insert_auth on public.fotos_medicion
  for insert to authenticated
  with check (
    exists (
      select 1
      from public.mediciones_diarias m
      join public.obras o on o.id = m.obra_id
      where m.id = fotos_medicion.medicion_id
    )
  );

create policy fotos_medicion_update_auth on public.fotos_medicion
  for update to authenticated
  using (
    exists (
      select 1
      from public.mediciones_diarias m
      join public.obras o on o.id = m.obra_id
      where m.id = fotos_medicion.medicion_id
    )
  )
  with check (
    exists (
      select 1
      from public.mediciones_diarias m
      join public.obras o on o.id = m.obra_id
      where m.id = fotos_medicion.medicion_id
    )
  );

create policy fotos_medicion_delete_auth on public.fotos_medicion
  for delete to authenticated
  using (
    exists (
      select 1
      from public.mediciones_diarias m
      join public.obras o on o.id = m.obra_id
      where m.id = fotos_medicion.medicion_id
    )
  );

-- partes_diarios
drop policy if exists partes_diarios_select_auth on public.partes_diarios;
drop policy if exists partes_diarios_insert_auth on public.partes_diarios;
drop policy if exists partes_diarios_update_auth on public.partes_diarios;
drop policy if exists partes_diarios_delete_auth on public.partes_diarios;

create policy partes_diarios_select_auth on public.partes_diarios
  for select to authenticated
  using (exists (select 1 from public.obras o where o.id = partes_diarios.obra_id));

create policy partes_diarios_insert_auth on public.partes_diarios
  for insert to authenticated
  with check (exists (select 1 from public.obras o where o.id = partes_diarios.obra_id));

create policy partes_diarios_update_auth on public.partes_diarios
  for update to authenticated
  using (exists (select 1 from public.obras o where o.id = partes_diarios.obra_id))
  with check (exists (select 1 from public.obras o where o.id = partes_diarios.obra_id));

create policy partes_diarios_delete_auth on public.partes_diarios
  for delete to authenticated
  using (exists (select 1 from public.obras o where o.id = partes_diarios.obra_id));

-- Grants: autenticados + service_role. Anon NO lee tablas (solo RPC por token).
revoke all on table public.obras from anon, public;
revoke all on table public.partidas_obra from anon, public;
revoke all on table public.mediciones_diarias from anon, public;
revoke all on table public.fotos_medicion from anon, public;
revoke all on table public.partes_diarios from anon, public;
revoke all on table public.v_partidas_resumen from anon, public;

grant select, insert, update, delete on table public.obras to authenticated, service_role;
grant select, insert, update, delete on table public.partidas_obra to authenticated, service_role;
grant select, insert, update, delete on table public.mediciones_diarias to authenticated, service_role;
grant select, insert, update, delete on table public.fotos_medicion to authenticated, service_role;
grant select, insert, update, delete on table public.partes_diarios to authenticated, service_role;
grant select on table public.v_partidas_resumen to authenticated, service_role;

-- ═══════════════════════════════════════════════════════════════════════════
-- 8) Storage: evidencias de medición (privado; upsert = insert+select+update)
-- ═══════════════════════════════════════════════════════════════════════════

insert into storage.buckets (id, name, public, file_size_limit)
values ('fotos-medicion', 'fotos-medicion', false, 10485760)
on conflict (id) do nothing;

drop policy if exists fotos_medicion_storage_select on storage.objects;
create policy fotos_medicion_storage_select
  on storage.objects for select to authenticated
  using (bucket_id = 'fotos-medicion');

drop policy if exists fotos_medicion_storage_insert on storage.objects;
create policy fotos_medicion_storage_insert
  on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos-medicion');

drop policy if exists fotos_medicion_storage_update on storage.objects;
create policy fotos_medicion_storage_update
  on storage.objects for update to authenticated
  using (bucket_id = 'fotos-medicion')
  with check (bucket_id = 'fotos-medicion');

drop policy if exists fotos_medicion_storage_delete on storage.objects;
create policy fotos_medicion_storage_delete
  on storage.objects for delete to authenticated
  using (bucket_id = 'fotos-medicion');

notify pgrst, 'reload schema';
