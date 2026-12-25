/**
 * Tipos del libro histórico CCO (tabla Supabase `registros_gastos`).
 * Coincide con el CSV RANCHO / maestro V4.
 */

export type GastoRegistro = {
  id: number | string;
  /** Obra dueña del libro CSV (multi-obra). */
  proyecto_id?: string | null;
  clase: string | null;
  fecha: string | null;
  proveedor: string | null;
  tipo: string | null;
  capitulo: string | null;
  subcapitulo: string | null;
  descripcion: string | null;
  contrato_vinculado: string | null;
  moneda: string | null;
  tasa: number | null;
  monto_orig: number | null;
  monto_base_usd: number | null;
  monto_pagado: number | null;
  forma_pago: string | null;
  link_factura: string | null;
  link_comprobante: string | null;
  estado: string | null;
  honorarios: number | null;
  costo_total: number | null;
  porcentaje_admin: number | null;
  tasa_binance: number | null;
  tasa_usada: string | null;
  porcentaje_brecha_real: number | null;
  /** En el esquema live es numeric; puede venir vacío. */
  pool_asignado: number | null;
  avance_fisico: number | null;
  // Columnas CCO V10 (migración 437). Opcionales: solo vienen si se leen.
  rif_proveedor?: string | null;
  telefono_proveedor?: string | null;
  banco_ref_pago?: string | null;
  conciliado_ok?: boolean | null;
  monto_bs?: number | null;
  pagador?: string | null;
  estado_reembolso?: string | null;
  reglas_asignacion?: string | null;
  recipiente_vinculado?: string | null;
  firma_buzon_v10?: string | null;
  cco_row_uid?: string | null;
};

/** Payload de alta desde el formulario CCO. */
export type CreateGastoCcoInput = {
  proyecto_id?: string | null;
  clase?: string | null;
  fecha?: string | null;
  proveedor?: string | null;
  tipo?: string | null;
  capitulo?: string | null;
  subcapitulo?: string | null;
  descripcion?: string | null;
  contrato_vinculado?: string | null;
  moneda?: string | null;
  tasa?: number | null;
  monto_orig?: number | null;
  monto_base_usd?: number | null;
  monto_pagado?: number | null;
  forma_pago?: string | null;
  link_factura?: string | null;
  link_comprobante?: string | null;
  estado?: string | null;
  honorarios?: number | null;
  costo_total?: number | null;
  porcentaje_admin?: number | null;
  tasa_binance?: number | null;
  tasa_usada?: string | null;
  porcentaje_brecha_real?: number | null;
  pool_asignado?: number | null;
  avance_fisico?: number | null;
};

export type MetricasCco = {
  totalRegistros: number;
  sumaCostoTotal: number;
  sumaMontoPagado: number;
  sumaHonorarios: number;
  promedioAvanceFisico: number | null;
  /** Promedio de porcentaje_brecha_real por fila (excluye null). */
  promedioBrechaReal: number | null;
  sumaMontoBaseUsd: number;
  countGastos: number;
  countIngresos: number;
};

// ─────────────────────────────────────────────────────────────────────────────
// CCO V10 · CSV maestro de 35 columnas (app del suegro)
// ─────────────────────────────────────────────────────────────────────────────

/** Valores de CLASE admitidos por CCO V10. */
export type CcoV10Clase =
  | 'GASTO'
  | 'INGRESO'
  | 'CONTRATO'
  | 'PRESUPUESTO'
  | 'PRESUPUESTO_METADATA'
  | 'AUDITORIA';

export type CcoV10EstadoReembolso = 'NO APLICA' | 'PENDIENTE' | 'REEMBOLSADO';

/**
 * Una fila del libro CCO V10 con los nombres de columna de `registros_gastos`.
 * Las 35 columnas del CSV maestro V10 = las 25 de negocio V4 + las 10 nuevas.
 * `cco_row_uid` es la clave técnica del upsert (no forma parte de las 35).
 */
export type RegistroGastoCcoV10 = {
  clase: string | null;
  fecha: string | null;
  proveedor: string | null;
  tipo: string | null;
  capitulo: string | null;
  subcapitulo: string | null;
  descripcion: string | null;
  contrato_vinculado: string | null;
  moneda: string | null;
  tasa: number | null;
  tasa_binance: number | null;
  tasa_usada: string | null;
  porcentaje_brecha_real: number | null;
  monto_orig: number | null;
  monto_base_usd: number | null;
  monto_pagado: number | null;
  honorarios: number | null;
  costo_total: number | null;
  forma_pago: string | null;
  link_factura: string | null;
  link_comprobante: string | null;
  estado: string | null;
  porcentaje_admin: number | null;
  pool_asignado: number | null;
  avance_fisico: number | null;
  // Nuevas en V8/V9/V10
  rif_proveedor: string | null;
  telefono_proveedor: string | null;
  banco_ref_pago: string | null;
  conciliado_ok: boolean | null;
  monto_bs: number | null;
  pagador: string | null;
  estado_reembolso: string | null;
  reglas_asignacion: string | null;
  recipiente_vinculado: string | null;
  firma_buzon_v10: string | null;
  /** Clave técnica opcional para el upsert idempotente. */
  cco_row_uid?: string | null;
};
