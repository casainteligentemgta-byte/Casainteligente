-- 437 · CCO V10: ampliar registros_gastos al CSV maestro V10 y RPC de sincronización por lotes
--
-- ADITIVA: solo agrega columnas, índices, una tabla de control y una función.
-- No borra ni modifica datos existentes. No cambia los CHECK de ci_inyecciones_capital
-- ni de cco_snapshots. No toca suegro_db, lectura_suegro ni suegro_lectura.
--
-- Pensada para el endpoint del PR 2: POST /api/externo/cco-suegro/sincronizar
-- (token propio CCO_SUEGRO_SYNC_TOKEN), que llamará a la RPC con service_role.

-- ── 1. registros_gastos: 10 columnas nuevas del CSV V10 + cco_row_uid + control de snapshot ──
alter table public.registros_gastos
  add column if not exists rif_proveedor text,
  add column if not exists telefono_proveedor text,
  add column if not exists banco_ref_pago text,
  add column if not exists conciliado_ok boolean,
  add column if not exists monto_bs numeric,
  add column if not exists pagador text,
  add column if not exists estado_reembolso text,
  add column if not exists reglas_asignacion text,
  add column if not exists recipiente_vinculado text,
  add column if not exists firma_buzon_v10 text,
  add column if not exists cco_row_uid text,
  add column if not exists cco_sync_id text,
  add column if not exists cco_sync_at timestamptz;

comment on column public.registros_gastos.firma_buzon_v10 is
  'CCO V10 · FIRMA_BUZON_V10. Ej.: CI_FACTURA:<uuid de contabilidad_compras> enlaza el gasto con la factura de Casa Inteligente para no sumarla dos veces.';
comment on column public.registros_gastos.cco_row_uid is
  'CCO V10 · identificador estable de la fila en la app del suegro. Único por proyecto_id; clave del upsert idempotente.';
comment on column public.registros_gastos.cco_sync_id is
  'CCO V10 · sync_id de la última publicación que escribió esta fila (control de snapshot_obra).';

-- estado_reembolso: solo se valida en filas nuevas o modificadas (NOT VALID no revisa las existentes).
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.registros_gastos'::regclass
      and conname = 'registros_gastos_estado_reembolso_chk'
  ) then
    alter table public.registros_gastos
      add constraint registros_gastos_estado_reembolso_chk
      check (estado_reembolso is null or estado_reembolso in ('NO APLICA', 'PENDIENTE', 'REEMBOLSADO'))
      not valid;
  end if;
end $$;

create unique index if not exists uq_registros_gastos_proyecto_cco_row_uid
  on public.registros_gastos (proyecto_id, cco_row_uid)
  where cco_row_uid is not null;

create index if not exists idx_registros_gastos_firma_buzon_v10
  on public.registros_gastos (firma_buzon_v10)
  where firma_buzon_v10 is not null;

create index if not exists idx_registros_gastos_proyecto_sync
  on public.registros_gastos (proyecto_id, cco_sync_id)
  where cco_row_uid is not null;

-- ── 2. registros_gastos_staging: mismas columnas para no desalinear la importación por staging ──
alter table public.registros_gastos_staging
  add column if not exists rif_proveedor text,
  add column if not exists telefono_proveedor text,
  add column if not exists banco_ref_pago text,
  add column if not exists conciliado_ok boolean,
  add column if not exists monto_bs numeric,
  add column if not exists pagador text,
  add column if not exists estado_reembolso text,
  add column if not exists reglas_asignacion text,
  add column if not exists recipiente_vinculado text,
  add column if not exists firma_buzon_v10 text,
  add column if not exists cco_row_uid text,
  add column if not exists cco_sync_id text,
  add column if not exists cco_sync_at timestamptz;

-- ── 3. ci_inyecciones_capital: clave de idempotencia para los INGRESO de CCO V10 ──
alter table public.ci_inyecciones_capital
  add column if not exists cco_row_uid text;

comment on column public.ci_inyecciones_capital.cco_row_uid is
  'CCO V10 · cco_row_uid de la fila INGRESO de registros_gastos que originó esta inyección. Único por proyecto_id.';

create unique index if not exists uq_ci_inyecciones_proyecto_cco_row_uid
  on public.ci_inyecciones_capital (proyecto_id, cco_row_uid)
  where cco_row_uid is not null;

-- ── 4. Control de publicaciones por lotes (sync_id) ──
create table if not exists public.cco_v10_sync_sesiones (
  proyecto_id uuid not null references public.ci_proyectos (id) on delete cascade,
  sync_id text not null,
  modo text not null check (modo in ('snapshot_obra', 'upsert_lote')),
  total_esperado integer,
  lotes_recibidos integer not null default 0,
  filas_recibidas integer not null default 0,
  estado text not null default 'abierta' check (estado in ('abierta', 'cerrada', 'rechazada')),
  snapshot_id uuid,
  detalle jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (proyecto_id, sync_id)
);

comment on table public.cco_v10_sync_sesiones is
  'CCO V10 · publicaciones por lotes desde la app del suegro. En snapshot_obra solo el último lote puede retirar filas, y solo si llegaron todas.';

alter table public.cco_v10_sync_sesiones enable row level security;
revoke all on public.cco_v10_sync_sesiones from public, anon, authenticated;
grant select, insert, update, delete on public.cco_v10_sync_sesiones to service_role;

-- ── 5. RPC transaccional ──
create or replace function public.ci_upsert_cco_v10_lote(
  p_proyecto_id uuid,
  p_registros jsonb,
  p_modo text default 'upsert_lote',
  p_sync_id text default null,
  p_lote_numero integer default 1,
  p_es_ultimo_lote boolean default true,
  p_total_esperado integer default null,
  p_dry_run boolean default false,
  p_confirmar_reduccion boolean default false,
  p_admin_pct_global numeric default null,
  p_metadatos jsonb default '{}'::jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_modo text := lower(coalesce(nullif(trim(p_modo), ''), 'upsert_lote'));
  v_sync text := nullif(trim(coalesce(p_sync_id, '')), '');
  v_n integer;
  v_errores jsonb := '[]'::jsonb;
  v_advertencias jsonb := '[]'::jsonb;
  v_insertados integer := 0;
  v_actualizados integer := 0;
  v_eliminados integer := 0;
  v_iny_ins integer := 0;
  v_iny_upd integer := 0;
  v_iny_omit integer := 0;
  v_enlazadas integer := 0;
  v_sesion public.cco_v10_sync_sesiones%rowtype;
  v_recibidas_sync integer := 0;
  v_candidatas integer := 0;
  v_v10_actuales integer := 0;
  v_snapshot_id uuid;
  v_payload jsonb;
  v_cierre text := null;
  v_resultado jsonb;
  r record;
  v_iny_id uuid;
  v_metodo text;
  v_moneda_rec text;
  v_tasa numeric;
  v_recibido numeric;
begin
  -- Validaciones de cabecera
  if p_proyecto_id is null then
    raise exception using errcode = '22023', message = 'CCO_V10|PAYLOAD_INVALIDO|Falta proyecto_id.';
  end if;
  if not exists (select 1 from public.ci_proyectos where id = p_proyecto_id) then
    raise exception using errcode = 'P0002', message = 'CCO_V10|OBRA_NO_ENCONTRADA|La obra indicada no existe.';
  end if;
  if v_modo not in ('snapshot_obra', 'upsert_lote') then
    raise exception using errcode = '22023', message = 'CCO_V10|PAYLOAD_INVALIDO|modo debe ser snapshot_obra o upsert_lote.';
  end if;
  if p_registros is null or jsonb_typeof(p_registros) <> 'array' then
    raise exception using errcode = '22023', message = 'CCO_V10|PAYLOAD_INVALIDO|registros debe ser una lista.';
  end if;
  v_n := jsonb_array_length(p_registros);
  if v_n > 500 then
    raise exception using errcode = '54000', message = 'CCO_V10|LOTE_EXCEDIDO|Máximo 500 filas por petición.';
  end if;
  if v_modo = 'snapshot_obra' and v_sync is null then
    raise exception using errcode = '22023', message = 'CCO_V10|PAYLOAD_INVALIDO|snapshot_obra requiere sync_id.';
  end if;
  if v_sync is not null and length(v_sync) > 120 then
    raise exception using errcode = '22023', message = 'CCO_V10|PAYLOAD_INVALIDO|sync_id demasiado largo.';
  end if;

  -- Una publicación por obra a la vez
  perform pg_advisory_xact_lock(hashtextextended('cco_v10:' || p_proyecto_id::text, 0));

  -- Normalizar filas (acepta snake_case o el encabezado del CSV V10)
  drop table if exists pg_temp.cco_v10_lote;
  create temp table cco_v10_lote on commit drop as
  with src as (
    select (e.ord - 1)::int as idx, e.val as j
    from jsonb_array_elements(p_registros) with ordinality as e(val, ord)
  ), k as (
    select idx, j,
      case when jsonb_typeof(j) = 'object' then (
        select jsonb_object_agg(
          case regexp_replace(upper(translate(key, 'ÁÉÍÓÚáéíóú', 'AEIOUaeiou')), '[^A-Z0-9%]', '', 'g')
            when 'CLASE' then 'clase'
            when 'FECHA' then 'fecha'
            when 'PROVEEDOR' then 'proveedor'
            when 'RIFPROVEEDOR' then 'rif_proveedor'
            when 'TELEFONOPROVEEDOR' then 'telefono_proveedor'
            when 'TIPO' then 'tipo'
            when 'CAPITULO' then 'capitulo'
            when 'SUBCAPITULO' then 'subcapitulo'
            when 'DESCRIPCION' then 'descripcion'
            when 'CONTRATOVINCULADO' then 'contrato_vinculado'
            when 'MONEDA' then 'moneda'
            when 'TASA' then 'tasa'
            when 'TASABINANCE' then 'tasa_binance'
            when 'TASAUSADA' then 'tasa_usada'
            when '%BRECHAREAL' then 'porcentaje_brecha_real'
            when 'PORCENTAJEBRECHAREAL' then 'porcentaje_brecha_real'
            when 'MONTOORIG' then 'monto_orig'
            when 'MONTOBS' then 'monto_bs'
            when 'MONTOBASEUSD' then 'monto_base_usd'
            when 'MONTOPAGADO' then 'monto_pagado'
            when 'HONORARIOS' then 'honorarios'
            when 'COSTOTOTAL' then 'costo_total'
            when 'FORMAPAGO' then 'forma_pago'
            when 'BANCOREFPAGO' then 'banco_ref_pago'
            when 'LINKFACTURA' then 'link_factura'
            when 'LINKCOMPROBANTE' then 'link_comprobante'
            when 'ESTADO' then 'estado'
            when '%ADMIN' then 'porcentaje_admin'
            when 'PORCENTAJEADMIN' then 'porcentaje_admin'
            when 'POOLASIGNADO' then 'pool_asignado'
            when 'AVANCEFISICO' then 'avance_fisico'
            when 'CONCILIADOOK' then 'conciliado_ok'
            when 'PAGADOR' then 'pagador'
            when 'ESTADOREEMBOLSO' then 'estado_reembolso'
            when 'REGLASASIGNACION' then 'reglas_asignacion'
            when 'RECIPIENTEVINCULADO' then 'recipiente_vinculado'
            when 'FIRMABUZONV10' then 'firma_buzon_v10'
            when 'CCOROWUID' then 'cco_row_uid'
            else lower(key)
          end,
          value)
        from jsonb_each(j)
      ) end as m
    from src
  )
  select
    idx,
    jsonb_typeof(j) = 'object' as es_objeto,
    nullif(trim(m->>'cco_row_uid'), '') as cco_row_uid,
    nullif(upper(trim(m->>'clase')), '') as clase,
    nullif(trim(m->>'fecha'), '') as fecha_txt,
    nullif(trim(m->>'proveedor'), '') as proveedor,
    nullif(trim(m->>'rif_proveedor'), '') as rif_proveedor,
    nullif(trim(m->>'telefono_proveedor'), '') as telefono_proveedor,
    nullif(trim(m->>'tipo'), '') as tipo,
    nullif(trim(m->>'capitulo'), '') as capitulo,
    nullif(trim(m->>'subcapitulo'), '') as subcapitulo,
    nullif(trim(m->>'descripcion'), '') as descripcion,
    nullif(trim(m->>'contrato_vinculado'), '') as contrato_vinculado,
    nullif(trim(m->>'moneda'), '') as moneda,
    nullif(trim(m->>'tasa'), '') as tasa,
    nullif(trim(m->>'tasa_binance'), '') as tasa_binance,
    nullif(trim(m->>'tasa_usada'), '') as tasa_usada,
    nullif(trim(m->>'porcentaje_brecha_real'), '') as porcentaje_brecha_real,
    nullif(trim(m->>'monto_orig'), '') as monto_orig,
    nullif(trim(m->>'monto_bs'), '') as monto_bs,
    nullif(trim(m->>'monto_base_usd'), '') as monto_base_usd,
    nullif(trim(m->>'monto_pagado'), '') as monto_pagado,
    nullif(trim(m->>'honorarios'), '') as honorarios,
    nullif(trim(m->>'costo_total'), '') as costo_total,
    nullif(trim(m->>'forma_pago'), '') as forma_pago,
    nullif(trim(m->>'banco_ref_pago'), '') as banco_ref_pago,
    nullif(trim(m->>'link_factura'), '') as link_factura,
    nullif(trim(m->>'link_comprobante'), '') as link_comprobante,
    nullif(upper(trim(m->>'estado')), '') as estado,
    nullif(trim(m->>'porcentaje_admin'), '') as porcentaje_admin,
    nullif(trim(m->>'pool_asignado'), '') as pool_asignado,
    nullif(trim(m->>'avance_fisico'), '') as avance_fisico,
    nullif(trim(m->>'conciliado_ok'), '') as conciliado_ok,
    nullif(trim(m->>'pagador'), '') as pagador,
    nullif(upper(trim(m->>'estado_reembolso')), '') as estado_reembolso,
    nullif(trim(m->>'reglas_asignacion'), '') as reglas_asignacion,
    nullif(trim(m->>'recipiente_vinculado'), '') as recipiente_vinculado,
    nullif(trim(m->>'firma_buzon_v10'), '') as firma_buzon_v10
  from k;

  -- Validar filas
  select coalesce(jsonb_agg(jsonb_build_object('indice', idx, 'campo', campo, 'mensaje', msg) order by idx), '[]'::jsonb)
  into v_errores
  from (
    select idx, 'fila' as campo, 'Debe ser un objeto.' as msg from cco_v10_lote where not es_objeto
    union all
    select idx, 'cco_row_uid', 'Requerido.' from cco_v10_lote where es_objeto and cco_row_uid is null
    union all
    select idx, 'cco_row_uid', 'Repetido dentro del mismo lote.' from cco_v10_lote l
      where cco_row_uid is not null and exists (
        select 1 from cco_v10_lote o where o.cco_row_uid = l.cco_row_uid and o.idx < l.idx)
    union all
    select idx, 'clase', 'Debe ser GASTO, INGRESO, CONTRATO, PRESUPUESTO, PRESUPUESTO_METADATA o AUDITORIA.'
      from cco_v10_lote where es_objeto and (clase is null or clase not in
        ('GASTO', 'INGRESO', 'CONTRATO', 'PRESUPUESTO', 'PRESUPUESTO_METADATA', 'AUDITORIA'))
    union all
    select idx, 'estado_reembolso', 'Debe ser NO APLICA, PENDIENTE o REEMBOLSADO.'
      from cco_v10_lote where estado_reembolso is not null
        and estado_reembolso not in ('NO APLICA', 'PENDIENTE', 'REEMBOLSADO')
    union all
    select idx, 'fecha', 'Fecha inválida.' from cco_v10_lote
      where fecha_txt is not null and not pg_input_is_valid(fecha_txt, 'timestamptz')
    union all
    select idx, 'conciliado_ok', 'Debe ser verdadero o falso.' from cco_v10_lote
      where conciliado_ok is not null and upper(conciliado_ok) not in
        ('TRUE', 'FALSE', 'T', 'F', 'SI', 'SÍ', 'NO', 'S', 'N', '1', '0', 'YES', 'OK', 'X')
    union all
    select l.idx, c.campo, 'Debe ser un número.'
      from cco_v10_lote l
      cross join lateral (values
        ('tasa', l.tasa), ('tasa_binance', l.tasa_binance),
        ('porcentaje_brecha_real', l.porcentaje_brecha_real), ('monto_orig', l.monto_orig),
        ('monto_bs', l.monto_bs), ('monto_base_usd', l.monto_base_usd),
        ('monto_pagado', l.monto_pagado), ('honorarios', l.honorarios),
        ('costo_total', l.costo_total), ('porcentaje_admin', l.porcentaje_admin),
        ('pool_asignado', l.pool_asignado), ('avance_fisico', l.avance_fisico)
      ) as c(campo, valor)
      where c.valor is not null and not pg_input_is_valid(c.valor, 'numeric')
  ) e;

  if jsonb_array_length(v_errores) > 0 then
    raise exception using errcode = '22023',
      message = 'CCO_V10|VALIDACION_FILAS|Hay filas con errores.',
      detail = v_errores::text;
  end if;

  -- Sesión de publicación
  if v_sync is not null then
    select * into v_sesion from public.cco_v10_sync_sesiones
      where proyecto_id = p_proyecto_id and sync_id = v_sync;
    if found and v_sesion.estado <> 'abierta' then
      raise exception using errcode = '40001',
        message = 'CCO_V10|SYNC_CERRADA|Ese sync_id ya se cerró; usa uno nuevo.';
    end if;
    if found and v_sesion.modo <> v_modo then
      raise exception using errcode = '22023',
        message = 'CCO_V10|PAYLOAD_INVALIDO|El sync_id ya se usó con otro modo.';
    end if;
    insert into public.cco_v10_sync_sesiones (proyecto_id, sync_id, modo, total_esperado)
    values (p_proyecto_id, v_sync, v_modo, p_total_esperado)
    on conflict (proyecto_id, sync_id) do update
      set total_esperado = coalesce(public.cco_v10_sync_sesiones.total_esperado, excluded.total_esperado),
          updated_at = now();
  end if;

  -- Upsert en registros_gastos
  with datos as (
    select
      l.*,
      case when l.fecha_txt is null then null else l.fecha_txt::timestamptz end as fecha,
      case
        when l.conciliado_ok is null then null
        when upper(l.conciliado_ok) in ('TRUE', 'T', 'SI', 'SÍ', 'S', '1', 'YES', 'OK', 'X') then true
        else false
      end as conciliado_bool
    from cco_v10_lote l
  ), up as (
    insert into public.registros_gastos as rg (
      proyecto_id, clase, fecha, proveedor, tipo, capitulo, subcapitulo, descripcion,
      contrato_vinculado, moneda, tasa, monto_orig, monto_base_usd, monto_pagado,
      forma_pago, link_factura, link_comprobante, estado, honorarios, costo_total,
      porcentaje_admin, tasa_binance, tasa_usada, porcentaje_brecha_real,
      pool_asignado, avance_fisico,
      rif_proveedor, telefono_proveedor, banco_ref_pago, conciliado_ok, monto_bs,
      pagador, estado_reembolso, reglas_asignacion, recipiente_vinculado,
      firma_buzon_v10, cco_row_uid, cco_sync_id, cco_sync_at
    )
    select
      p_proyecto_id, d.clase, d.fecha, d.proveedor, d.tipo, d.capitulo, d.subcapitulo, d.descripcion,
      d.contrato_vinculado, d.moneda, d.tasa::numeric, d.monto_orig::numeric, d.monto_base_usd::numeric,
      d.monto_pagado::numeric, d.forma_pago, d.link_factura, d.link_comprobante, d.estado,
      d.honorarios::numeric, d.costo_total::numeric, d.porcentaje_admin::numeric,
      d.tasa_binance::numeric, d.tasa_usada, d.porcentaje_brecha_real::numeric,
      d.pool_asignado::numeric, d.avance_fisico::numeric,
      d.rif_proveedor, d.telefono_proveedor, d.banco_ref_pago, d.conciliado_bool, d.monto_bs::numeric,
      d.pagador, d.estado_reembolso, d.reglas_asignacion, d.recipiente_vinculado,
      d.firma_buzon_v10, d.cco_row_uid, v_sync, now()
    from datos d
    on conflict (proyecto_id, cco_row_uid) where cco_row_uid is not null
    do update set
      clase = excluded.clase,
      fecha = excluded.fecha,
      proveedor = excluded.proveedor,
      tipo = excluded.tipo,
      capitulo = excluded.capitulo,
      subcapitulo = excluded.subcapitulo,
      descripcion = excluded.descripcion,
      contrato_vinculado = excluded.contrato_vinculado,
      moneda = excluded.moneda,
      tasa = excluded.tasa,
      monto_orig = excluded.monto_orig,
      monto_base_usd = excluded.monto_base_usd,
      monto_pagado = excluded.monto_pagado,
      forma_pago = excluded.forma_pago,
      link_factura = excluded.link_factura,
      link_comprobante = excluded.link_comprobante,
      estado = excluded.estado,
      honorarios = excluded.honorarios,
      costo_total = excluded.costo_total,
      porcentaje_admin = excluded.porcentaje_admin,
      tasa_binance = excluded.tasa_binance,
      tasa_usada = excluded.tasa_usada,
      porcentaje_brecha_real = excluded.porcentaje_brecha_real,
      pool_asignado = excluded.pool_asignado,
      avance_fisico = excluded.avance_fisico,
      rif_proveedor = excluded.rif_proveedor,
      telefono_proveedor = excluded.telefono_proveedor,
      banco_ref_pago = excluded.banco_ref_pago,
      conciliado_ok = excluded.conciliado_ok,
      monto_bs = excluded.monto_bs,
      pagador = excluded.pagador,
      estado_reembolso = excluded.estado_reembolso,
      reglas_asignacion = excluded.reglas_asignacion,
      recipiente_vinculado = excluded.recipiente_vinculado,
      firma_buzon_v10 = excluded.firma_buzon_v10,
      cco_sync_id = coalesce(excluded.cco_sync_id, rg.cco_sync_id),
      cco_sync_at = now()
    returning (xmax = 0) as insertado
  )
  select count(*) filter (where insertado), count(*) filter (where not insertado)
  into v_insertados, v_actualizados
  from up;

  select count(*) into v_enlazadas from cco_v10_lote where firma_buzon_v10 ilike 'CI_FACTURA:%';

  -- INGRESO → ci_inyecciones_capital (idempotente por proyecto_id + cco_row_uid)
  for r in
    select * from cco_v10_lote where clase = 'INGRESO'
  loop
    v_moneda_rec := case
      when upper(coalesce(r.moneda, 'USD')) in ('VES', 'BS', 'BS.', 'BSF', 'VED', 'BOLIVARES', 'BOLÍVARES') then 'VES'
      else 'USD' end;
    v_tasa := coalesce(nullif(r.tasa::numeric, 0), nullif(r.tasa_binance::numeric, 0));
    if v_tasa is null or v_tasa <= 0 then
      if v_moneda_rec = 'USD' then
        v_tasa := 1;
      else
        v_iny_omit := v_iny_omit + 1;
        v_advertencias := v_advertencias || jsonb_build_object('indice', r.idx, 'cco_row_uid', r.cco_row_uid,
          'mensaje', 'INGRESO en bolívares sin tasa: no se copió a inyecciones de capital.');
        continue;
      end if;
    end if;
    v_recibido := case when v_moneda_rec = 'VES'
      then coalesce(nullif(r.monto_bs::numeric, 0), nullif(r.monto_orig::numeric, 0))
      else coalesce(nullif(r.monto_orig::numeric, 0), nullif(r.monto_base_usd::numeric, 0)) end;
    if v_recibido is null or v_recibido <= 0 then
      v_iny_omit := v_iny_omit + 1;
      v_advertencias := v_advertencias || jsonb_build_object('indice', r.idx, 'cco_row_uid', r.cco_row_uid,
        'mensaje', 'INGRESO sin monto mayor que cero: no se copió a inyecciones de capital.');
      continue;
    end if;
    v_metodo := case when upper(coalesce(r.forma_pago, '')) ~ '(EFECTIVO|CASH|CONTADO)' then 'EFECTIVO' else 'TRANSFERENCIA' end;

    select id into v_iny_id from public.ci_inyecciones_capital
      where proyecto_id = p_proyecto_id and cco_row_uid = r.cco_row_uid;

    if v_iny_id is null then
      insert into public.ci_inyecciones_capital (
        proyecto_id, origen_fondo, monto_usd, monto_ves, tasa_bcv, tasa_aplicada, tipo_tasa,
        metodo_pago, banco_origen, referencia_bancaria, creado_por, monto_recibido, moneda_recibida,
        fecha_ingreso, porcentaje_brecha_real, tasa_binance, cco_row_uid
      ) values (
        p_proyecto_id,
        coalesce(r.pagador, r.proveedor, 'CCO V10'),
        greatest(coalesce(r.monto_base_usd::numeric, case when v_moneda_rec = 'USD' then v_recibido else v_recibido / v_tasa end), 0),
        greatest(coalesce(r.monto_bs::numeric, case when v_moneda_rec = 'VES' then v_recibido else 0 end), 0),
        v_tasa, v_tasa,
        case when upper(coalesce(r.tasa_usada, '')) like '%BCV%' then 'BCV' else 'PERSONALIZADA' end,
        v_metodo, r.banco_ref_pago, r.banco_ref_pago, 'cco_v10_sync',
        v_recibido, v_moneda_rec,
        coalesce(r.fecha_txt::timestamptz::date, current_date),
        r.porcentaje_brecha_real::numeric, r.tasa_binance::numeric, r.cco_row_uid
      );
      v_iny_ins := v_iny_ins + 1;
    else
      update public.ci_inyecciones_capital set
        origen_fondo = coalesce(r.pagador, r.proveedor, 'CCO V10'),
        monto_usd = greatest(coalesce(r.monto_base_usd::numeric, case when v_moneda_rec = 'USD' then v_recibido else v_recibido / v_tasa end), 0),
        monto_ves = greatest(coalesce(r.monto_bs::numeric, case when v_moneda_rec = 'VES' then v_recibido else 0 end), 0),
        tasa_bcv = v_tasa,
        tasa_aplicada = v_tasa,
        tipo_tasa = case when upper(coalesce(r.tasa_usada, '')) like '%BCV%' then 'BCV' else 'PERSONALIZADA' end,
        metodo_pago = v_metodo,
        banco_origen = r.banco_ref_pago,
        referencia_bancaria = r.banco_ref_pago,
        monto_recibido = v_recibido,
        moneda_recibida = v_moneda_rec,
        fecha_ingreso = coalesce(r.fecha_txt::timestamptz::date, fecha_ingreso),
        porcentaje_brecha_real = r.porcentaje_brecha_real::numeric,
        tasa_binance = r.tasa_binance::numeric,
        actualizado_al = now()
      where id = v_iny_id;
      v_iny_upd := v_iny_upd + 1;
    end if;
  end loop;

  -- Cierre de snapshot_obra: solo en el último lote y solo si llegaron todas las filas
  if v_sync is not null then
    update public.cco_v10_sync_sesiones
      set lotes_recibidos = lotes_recibidos + 1,
          filas_recibidas = filas_recibidas + v_n,
          updated_at = now()
      where proyecto_id = p_proyecto_id and sync_id = v_sync;
  end if;

  if v_modo = 'snapshot_obra' and coalesce(p_es_ultimo_lote, false) then
    select count(*) into v_recibidas_sync
      from public.registros_gastos
      where proyecto_id = p_proyecto_id and cco_row_uid is not null and cco_sync_id = v_sync;

    select count(*) into v_v10_actuales
      from public.registros_gastos
      where proyecto_id = p_proyecto_id and cco_row_uid is not null;

    select count(*) into v_candidatas
      from public.registros_gastos
      where proyecto_id = p_proyecto_id and cco_row_uid is not null
        and cco_sync_id is distinct from v_sync;

    if p_total_esperado is null then
      select total_esperado into p_total_esperado from public.cco_v10_sync_sesiones
        where proyecto_id = p_proyecto_id and sync_id = v_sync;
    end if;

    if p_total_esperado is null or p_total_esperado <> v_recibidas_sync then
      v_cierre := 'incompleto';
      v_advertencias := v_advertencias || jsonb_build_object('mensaje',
        format('Snapshot no cerrado: se esperaban %s filas y llegaron %s. No se retiró ninguna fila.',
               coalesce(p_total_esperado::text, '(sin total_esperado)'), v_recibidas_sync));
      -- La publicación sigue abierta: pueden llegar los lotes que faltan y reintentar el cierre.
      update public.cco_v10_sync_sesiones set updated_at = now()
        where proyecto_id = p_proyecto_id and sync_id = v_sync;
    elsif v_candidatas > 0 and v_candidatas * 2 > v_v10_actuales and not coalesce(p_confirmar_reduccion, false) then
      v_cierre := 'bloqueado_reduccion';
      v_advertencias := v_advertencias || jsonb_build_object('mensaje',
        format('Snapshot bloqueado: retiraría %s de %s filas V10 (más de la mitad). Reenviar con confirmar_reduccion = true.',
               v_candidatas, v_v10_actuales));
      update public.cco_v10_sync_sesiones set estado = 'rechazada', updated_at = now()
        where proyecto_id = p_proyecto_id and sync_id = v_sync;
    else
      if v_candidatas > 0 then
        select jsonb_build_object(
          'origen', 'cco_v10_snapshot',
          'sync_id', v_sync,
          'registros_gastos', coalesce((select jsonb_agg(to_jsonb(g)) from public.registros_gastos g
                                        where g.proyecto_id = p_proyecto_id), '[]'::jsonb),
          'inyecciones_cco_v10', coalesce((select jsonb_agg(to_jsonb(i)) from public.ci_inyecciones_capital i
                                        where i.proyecto_id = p_proyecto_id and i.cco_row_uid is not null), '[]'::jsonb)
        ) into v_payload;

        insert into public.cco_snapshots (proyecto_id, label, motivo, creado_por, resumen, payload, bytes_aprox)
        values (
          p_proyecto_id,
          'Antes de snapshot CCO V10 ' || v_sync,
          'pre_import',
          'cco_v10_sync',
          jsonb_build_object('sync_id', v_sync, 'filas_a_retirar', v_candidatas, 'filas_v10', v_v10_actuales),
          v_payload,
          length(v_payload::text)
        ) returning id into v_snapshot_id;

        delete from public.ci_inyecciones_capital i
          where i.proyecto_id = p_proyecto_id
            and i.cco_row_uid is not null
            and exists (
              select 1 from public.registros_gastos g
              where g.proyecto_id = p_proyecto_id and g.cco_row_uid = i.cco_row_uid
                and g.cco_sync_id is distinct from v_sync);

        delete from public.registros_gastos
          where proyecto_id = p_proyecto_id and cco_row_uid is not null
            and cco_sync_id is distinct from v_sync;
        get diagnostics v_eliminados = row_count;
      end if;
      v_cierre := 'cerrado';
      update public.cco_v10_sync_sesiones
        set estado = 'cerrada', snapshot_id = v_snapshot_id, updated_at = now()
        where proyecto_id = p_proyecto_id and sync_id = v_sync;
    end if;
  end if;

  v_resultado := jsonb_build_object(
    'ok', true,
    'proyecto_id', p_proyecto_id,
    'modo', v_modo,
    'sync_id', v_sync,
    'lote_numero', p_lote_numero,
    'es_ultimo_lote', coalesce(p_es_ultimo_lote, false),
    'dry_run', coalesce(p_dry_run, false),
    'cierre_snapshot', v_cierre,
    'snapshot_id', v_snapshot_id,
    'resumen', jsonb_build_object(
      'recibidos', v_n,
      'insertados', v_insertados,
      'actualizados', v_actualizados,
      'eliminados', v_eliminados,
      'inyecciones_insertadas', v_iny_ins,
      'inyecciones_actualizadas', v_iny_upd,
      'inyecciones_omitidas', v_iny_omit,
      'facturas_enlazadas_ci', v_enlazadas
    ),
    'advertencias', v_advertencias
  );

  if coalesce(p_dry_run, false) then
    -- Deshace todo lo escrito en esta llamada y devuelve lo que habría pasado.
    raise exception using errcode = 'CC010', message = 'CCO_V10_DRY_RUN', detail = v_resultado::text;
  end if;

  return v_resultado;
exception
  when sqlstate 'CC010' then
    return jsonb_set(v_resultado, '{dry_run}', 'true'::jsonb);
end;
$$;

comment on function public.ci_upsert_cco_v10_lote(uuid, jsonb, text, text, integer, boolean, integer, boolean, boolean, numeric, jsonb) is
  'CCO V10 · upsert transaccional por (proyecto_id, cco_row_uid) de un lote (máx. 500 filas) desde la app del suegro. Solo service_role. Nunca borra por lote; snapshot_obra solo retira filas V10 ausentes al cerrar el último lote completo, con respaldo previo en cco_snapshots.';

revoke all on function public.ci_upsert_cco_v10_lote(uuid, jsonb, text, text, integer, boolean, integer, boolean, boolean, numeric, jsonb) from public;
revoke all on function public.ci_upsert_cco_v10_lote(uuid, jsonb, text, text, integer, boolean, integer, boolean, boolean, numeric, jsonb) from anon;
revoke all on function public.ci_upsert_cco_v10_lote(uuid, jsonb, text, text, integer, boolean, integer, boolean, boolean, numeric, jsonb) from authenticated;
grant execute on function public.ci_upsert_cco_v10_lote(uuid, jsonb, text, text, integer, boolean, integer, boolean, boolean, numeric, jsonb) to service_role;

notify pgrst, 'reload schema';
