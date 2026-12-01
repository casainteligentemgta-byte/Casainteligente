-- PROPUESTO — NO EJECUTAR hasta que Luis lo revise.
-- Corrección de emergencias 30-11-2026 (Rancho Flamboyant / José Luis):
--  1) Compra EMG-S/N 1.440 USD de DIMAGUINAS que era un PRÉSTAMO (48 sacos desde Juan Griego).
--  2) Recepciones de campo (Las Antillas, Valderrama, etc.) sin compra por choque S/N + S/R.
--
-- Este archivo solo identifica y propone. No aplica cambios.

-- ═══════════════════════════════════════════════════════════════════════════
-- A) SELECT — identificar la compra EMG-S/N de DIMAGUINAS / DIMAQUINAS
-- ═══════════════════════════════════════════════════════════════════════════

select
  cc.id as compra_id,
  cc.fecha,
  cc.invoice_number,
  cc.supplier_name,
  cc.supplier_rif,
  cc.total_amount,
  cc.monto_usd,
  cc.origen,
  cc.proyecto_id,
  p.nombre as obra,
  cc.purchase_invoice_id,
  cc.ingresado_almacen_at,
  cc.cco_estado
from public.contabilidad_compras cc
left join public.ci_proyectos p on p.id = cc.proyecto_id
where coalesce(p.nombre, '') ilike '%flamboyant%'
  and (
    upper(regexp_replace(coalesce(cc.invoice_number, ''), '[^A-Za-z0-9]', '', 'g')) in ('EMGSN', 'SN')
    or cc.invoice_number ilike 'EMG-S/N%'
  )
  and upper(regexp_replace(coalesce(cc.supplier_name, ''), '[^A-Za-z0-9]', '', 'g'))
      like '%DIMA%GUIN%'
order by cc.created_at desc;

-- Recepciones de campo ligadas a esa compra o al mismo proveedor + S/N
select
  r.id as recepcion_id,
  r.created_at,
  r.tipo,
  r.num_doc,
  r.proveedor_nombre,
  r.contabilidad_compra_id,
  r.contabilidad_sync_pendiente,
  r.contabilidad_sync_error,
  r.observaciones,
  p.nombre as obra
from public.ci_recepciones_campo r
left join public.ci_proyectos p on p.id = r.proyecto_id
where coalesce(p.nombre, '') ilike '%flamboyant%'
  and (
    r.proveedor_nombre ilike '%dimaguin%'
    or r.proveedor_nombre ilike '%dimaquin%'
    or r.num_doc ilike '%S/N%'
    or r.num_doc in ('Si', 'Sí', 'SI', 'S/N', 'SN')
  )
order by r.created_at desc;

-- ═══════════════════════════════════════════════════════════════════════════
-- B) SELECT — 11 (o más) recepciones de campo sin compra contable
-- ═══════════════════════════════════════════════════════════════════════════

select
  r.id as recepcion_id,
  r.created_at,
  r.tipo,
  r.num_doc,
  r.proveedor_nombre,
  r.contabilidad_compra_id,
  r.contabilidad_sync_pendiente,
  r.contabilidad_sync_error,
  r.observaciones,
  p.nombre as obra,
  (select count(*) from public.ci_recepciones_campo_lineas l where l.recepcion_id = r.id) as n_lineas
from public.ci_recepciones_campo r
left join public.ci_proyectos p on p.id = r.proyecto_id
where r.estado = 'registrado'
  and r.tipo in ('nota_entrega', 'emergencia')
  and r.contabilidad_compra_id is null
order by r.created_at desc;

-- Confirmar el choque histórico S/R + EMG-S/N / S/N en purchase_invoices
select
  id,
  invoice_number,
  supplier_rif,
  supplier_name,
  date,
  proyecto_id,
  status
from public.purchase_invoices
where upper(regexp_replace(coalesce(supplier_rif, ''), '[^A-Za-z0-9]', '', 'g')) in ('SR', '')
  and upper(regexp_replace(coalesce(invoice_number, ''), '[^A-Za-z0-9]', '', 'g')) in ('EMGSN', 'SN', 'SI', 'EMGSI')
order by created_at desc;

-- ═══════════════════════════════════════════════════════════════════════════
-- C) PROPUESTO — convertir la compra DIMAGUINAS 1.440 USD en préstamo
--    (revisar IDs del SELECT A antes de descomentar)
-- ═══════════════════════════════════════════════════════════════════════════
--
-- Idea: no borrar el kardex de entrada. Marcar la recepción como préstamo,
-- anular/excluir la compra del gasto de obra, y dejar la salida de Juan Griego
-- pendiente (origen externo).
--
-- begin;
--
-- -- 1) Recepción → tipo préstamo, origen texto libre
-- update public.ci_recepciones_campo r
--    set tipo = 'prestamo',
--        origen_prestamo_texto = 'Juan Griego',
--        salida_origen_pendiente = true,
--        observaciones = concat_ws(E'\n', nullif(trim(r.observaciones), ''),
--          'Préstamo / transferencia desde Juan Griego',
--          'Corrección 30-11-2026: no era compra DIMAGUINAS. Salida en origen pendiente.'),
--        updated_at = now()
--  where r.id = '<RECEPCION_ID_DEL_SELECT_A>';
--
-- -- 2) Desvincular compra (la recepción ya no debe arrastrar gasto)
-- update public.ci_recepciones_campo
--    set contabilidad_compra_id = null,
--        contabilidad_sync_pendiente = false,
--        updated_at = now()
--  where id = '<RECEPCION_ID_DEL_SELECT_A>';
--
-- -- 3) Excluir la compra del CCO/KPI (anular, no borrar historial)
-- update public.contabilidad_compras
--    set cco_estado = 'ANULADO',
--        origen = 'FRM_PRESTAMO',
--        notas = concat_ws(E'\n', nullif(trim(notas), ''),
--          'ANULADA: era préstamo desde Juan Griego, no compra DIMAGUINAS (1.440 USD).'),
--        updated_at = now()
--  where id = '<COMPRA_ID_DEL_SELECT_A>';
--
-- -- 4) Kardex: anotar el movimiento de entrada como préstamo (si hay filas)
-- update public.inv_movimientos
--    set notas = concat_ws(' · ', nullif(trim(notas), ''),
--          'Préstamo / transferencia desde Juan Griego')
--  where referencia_tipo = 'ci_recepciones_campo'
--    and referencia_id = '<RECEPCION_ID_DEL_SELECT_A>';
--
-- commit;

-- ═══════════════════════════════════════════════════════════════════════════
-- D) PROPUESTO — crear compra provisional para FRM sin compra
--    (después de aplicar migración 410, para que el número interno no choque)
-- ═══════════════════════════════════════════════════════════════════════════
--
-- No se puede generar el correlativo EMG-<obra>-<fecha>-<seq> solo con SQL
-- estático: hágalo desde la app (reintento
-- POST /api/almacen/recepcion/<id>/reintentar-contabilidad) o, por cada fila
-- del SELECT B, con un número único a mano:
--
-- update public.ci_recepciones_campo
--    set num_doc_usuario = num_doc,
--        num_doc = 'EMG-RF-YYYYMMDD-00N',  -- N correlativo del día, distinto por fila
--        documento_interno = true,
--        updated_at = now()
--  where id = '<RECEPCION_ID_SELECT_B>';
--
-- Luego: reintentar sync contable (no duplica stock; la RPC de ingreso ya corrió).
--
-- Alternativa si el reintento falla: insertar purchase_invoices + contabilidad_compras
-- con invoice_number = num_doc interno, supplier_rif distinto por proveedor
-- (no usar S/R genérico para todos), origen = FRM_EMERGENCIA, y enlazar
-- ci_recepciones_campo.contabilidad_compra_id.
--
-- Las de Las Antillas y Valderrama deben quedar como compras provisionales
-- (sí son compras de emergencia) y conciliar cuando llegue la factura real.
