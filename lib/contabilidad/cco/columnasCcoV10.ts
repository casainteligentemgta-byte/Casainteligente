/**
 * CCO V10 · Mapeo 1:1 entre las 35 columnas del CSV maestro V10 (app del suegro)
 * y las columnas snake_case de `public.registros_gastos` (migración 437).
 *
 * Funciones puras, sin Supabase, para poder probarlas y reutilizarlas en:
 *   - el endpoint POST /api/externo/cco-suegro/sincronizar (PR 2),
 *   - el botón Importar/Exportar CSV V10 de /contabilidad/cco (PR 3).
 */

import type { RegistroGastoCcoV10 } from '@/types/gastos';

export type CcoV10ColumnaDb = Exclude<keyof RegistroGastoCcoV10, 'cco_row_uid'>;
export type CcoV10TipoColumna = 'texto' | 'numero' | 'fecha' | 'booleano';

export type CcoV10Columna = {
  /** Encabezado exacto en el CSV maestro V10. */
  csv: string;
  /** Columna en public.registros_gastos. */
  db: CcoV10ColumnaDb;
  tipo: CcoV10TipoColumna;
};

/**
 * Orden de referencia: las 25 columnas de negocio V4 y luego las 10 nuevas V8/V9/V10.
 * El orden real del CSV del suegro se confirmará con un archivo de muestra; la lectura
 * se hace por nombre de encabezado, así que el orden no afecta la importación.
 */
export const CCO_V10_COLUMNAS: readonly CcoV10Columna[] = [
  { csv: 'CLASE', db: 'clase', tipo: 'texto' },
  { csv: 'FECHA', db: 'fecha', tipo: 'fecha' },
  { csv: 'PROVEEDOR', db: 'proveedor', tipo: 'texto' },
  { csv: 'TIPO', db: 'tipo', tipo: 'texto' },
  { csv: 'CAPITULO', db: 'capitulo', tipo: 'texto' },
  { csv: 'SUBCAPITULO', db: 'subcapitulo', tipo: 'texto' },
  { csv: 'DESCRIPCION', db: 'descripcion', tipo: 'texto' },
  { csv: 'CONTRATO_VINCULADO', db: 'contrato_vinculado', tipo: 'texto' },
  { csv: 'MONEDA', db: 'moneda', tipo: 'texto' },
  { csv: 'TASA', db: 'tasa', tipo: 'numero' },
  { csv: 'TASA BINANCE', db: 'tasa_binance', tipo: 'numero' },
  { csv: 'TASA USADA', db: 'tasa_usada', tipo: 'texto' },
  { csv: '% BRECHA REAL', db: 'porcentaje_brecha_real', tipo: 'numero' },
  { csv: 'MONTO ORIG', db: 'monto_orig', tipo: 'numero' },
  { csv: 'MONTO BASE USD', db: 'monto_base_usd', tipo: 'numero' },
  { csv: 'MONTO PAGADO', db: 'monto_pagado', tipo: 'numero' },
  { csv: 'HONORARIOS', db: 'honorarios', tipo: 'numero' },
  { csv: 'COSTO TOTAL', db: 'costo_total', tipo: 'numero' },
  { csv: 'FORMA PAGO', db: 'forma_pago', tipo: 'texto' },
  { csv: 'LINK FACTURA', db: 'link_factura', tipo: 'texto' },
  { csv: 'LINK COMPROBANTE', db: 'link_comprobante', tipo: 'texto' },
  { csv: 'ESTADO', db: 'estado', tipo: 'texto' },
  { csv: '% ADMIN', db: 'porcentaje_admin', tipo: 'numero' },
  { csv: 'POOL_ASIGNADO', db: 'pool_asignado', tipo: 'numero' },
  { csv: 'AVANCE_FISICO', db: 'avance_fisico', tipo: 'numero' },
  { csv: 'RIF PROVEEDOR', db: 'rif_proveedor', tipo: 'texto' },
  { csv: 'TELEFONO PROVEEDOR', db: 'telefono_proveedor', tipo: 'texto' },
  { csv: 'BANCO / REF PAGO', db: 'banco_ref_pago', tipo: 'texto' },
  { csv: 'CONCILIADO_OK', db: 'conciliado_ok', tipo: 'booleano' },
  { csv: 'MONTO BS', db: 'monto_bs', tipo: 'numero' },
  { csv: 'PAGADOR', db: 'pagador', tipo: 'texto' },
  { csv: 'ESTADO REEMBOLSO', db: 'estado_reembolso', tipo: 'texto' },
  { csv: 'REGLAS_ASIGNACION', db: 'reglas_asignacion', tipo: 'texto' },
  { csv: 'RECIPIENTE_VINCULADO', db: 'recipiente_vinculado', tipo: 'texto' },
  { csv: 'FIRMA_BUZON_V10', db: 'firma_buzon_v10', tipo: 'texto' },
];

export const CCO_V10_ENCABEZADOS_CSV: readonly string[] = CCO_V10_COLUMNAS.map((c) => c.csv);

export const CCO_V10_CLASES = [
  'GASTO',
  'INGRESO',
  'CONTRATO',
  'PRESUPUESTO',
  'PRESUPUESTO_METADATA',
  'AUDITORIA',
] as const;

export const CCO_V10_ESTADOS_REEMBOLSO = ['NO APLICA', 'PENDIENTE', 'REEMBOLSADO'] as const;

/** Clave técnica opcional (no es una de las 35 columnas del CSV). */
export const CCO_V10_COLUMNA_UID = 'cco_row_uid';

/**
 * Normaliza un encabezado para compararlo: sin BOM, sin acentos, mayúsculas y
 * sin espacios, guiones ni guiones bajos. Conserva '%', '/' .
 * "Tasa Binance", "TASA_BINANCE" y "tasa binance" quedan iguales.
 */
export function normalizarEncabezadoCcoV10(h: unknown): string {
  return String(h ?? '')
    .replace(/^\uFEFF/, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[\s_\-]+/g, '')
    .trim();
}

const POR_ENCABEZADO = new Map<string, CcoV10Columna>();
for (const c of CCO_V10_COLUMNAS) {
  POR_ENCABEZADO.set(normalizarEncabezadoCcoV10(c.csv), c);
  POR_ENCABEZADO.set(normalizarEncabezadoCcoV10(c.db), c);
}
// Variantes conocidas de exportaciones anteriores (V4).
const ALIAS: Record<string, CcoV10ColumnaDb> = {
  COSTETOTAL: 'costo_total',
  'MONTO(BS)': 'monto_bs',
  'MONTOBASE(USD)': 'monto_base_usd',
  PORCENTAJEADMIN: 'porcentaje_admin',
  PORCENTAJEBRECHAREAL: 'porcentaje_brecha_real',
};
for (const [alias, db] of Object.entries(ALIAS)) {
  const col = CCO_V10_COLUMNAS.find((c) => c.db === db);
  if (col) POR_ENCABEZADO.set(alias, col);
}

/** Encabezado CSV (o nombre snake_case) → columna de registros_gastos; null si no se reconoce. */
export function encabezadoCsvV10AColumnaDb(h: unknown): CcoV10ColumnaDb | null {
  if (normalizarEncabezadoCcoV10(h) === normalizarEncabezadoCcoV10(CCO_V10_COLUMNA_UID)) return null;
  return POR_ENCABEZADO.get(normalizarEncabezadoCcoV10(h))?.db ?? null;
}

/** Columna de registros_gastos → encabezado exacto del CSV V10. */
export function columnaDbAEncabezadoCsvV10(db: string): string | null {
  return CCO_V10_COLUMNAS.find((c) => c.db === db)?.csv ?? null;
}

function textoONull(v: unknown): string | null {
  if (v == null) return null;
  const s = String(v).trim();
  return s ? s : null;
}

/**
 * Número tolerante: acepta number, "1234.56", "1.234,56", "1,234.56", "15%", "Bs 10".
 * Devuelve null si está vacío o no es número.
 */
export function numeroCcoV10(v: unknown): number | null {
  if (v == null) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let s = String(v).trim();
  if (!s) return null;
  s = s.replace(/[%\s]/g, '').replace(/[^0-9.,\-+eE]/g, '');
  if (!s) return null;
  const tieneComa = s.includes(',');
  const tienePunto = s.includes('.');
  if (tieneComa && tienePunto) {
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (tieneComa) {
    // Una sola coma se toma como decimal (formato venezolano); varias, como miles.
    s = s.split(',').length === 2 ? s.replace(',', '.') : s.replace(/,/g, '');
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Booleano tolerante: true/false, SI/NO, 1/0, X, OK. null si vacío o desconocido. */
export function booleanoCcoV10(v: unknown): boolean | null {
  if (v == null) return null;
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v === 1 ? true : v === 0 ? false : null;
  const s = String(v)
    .trim()
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (!s) return null;
  if (['TRUE', 'T', 'SI', 'S', '1', 'YES', 'Y', 'OK', 'X', 'VERDADERO'].includes(s)) return true;
  if (['FALSE', 'F', 'NO', 'N', '0', 'FALSO'].includes(s)) return false;
  return null;
}

export type FilaCsvCcoV10 = Record<string, unknown>;

export type ResultadoFilaCcoV10 = {
  registro: RegistroGastoCcoV10;
  /** Encabezados de la fila que no corresponden a ninguna columna V10. */
  columnasDesconocidas: string[];
};

/**
 * Fila leída del CSV V10 (claves = encabezados) o del JSON del endpoint
 * (claves snake_case) → registro con nombres de registros_gastos.
 */
export function filaCsvV10ARegistro(fila: FilaCsvCcoV10): ResultadoFilaCcoV10 {
  const registro = {} as Record<string, unknown>;
  for (const c of CCO_V10_COLUMNAS) registro[c.db] = null;
  const desconocidas: string[] = [];
  let uid: string | null = null;

  for (const [clave, valor] of Object.entries(fila ?? {})) {
    if (normalizarEncabezadoCcoV10(clave) === normalizarEncabezadoCcoV10(CCO_V10_COLUMNA_UID)) {
      uid = textoONull(valor);
      continue;
    }
    const col = POR_ENCABEZADO.get(normalizarEncabezadoCcoV10(clave));
    if (!col) {
      desconocidas.push(clave);
      continue;
    }
    if (col.tipo === 'numero') registro[col.db] = numeroCcoV10(valor);
    else if (col.tipo === 'booleano') registro[col.db] = booleanoCcoV10(valor);
    else registro[col.db] = textoONull(valor);
  }

  if (typeof registro.clase === 'string') registro.clase = registro.clase.toUpperCase();
  if (typeof registro.estado_reembolso === 'string') {
    registro.estado_reembolso = registro.estado_reembolso.toUpperCase();
  }
  const out = registro as unknown as RegistroGastoCcoV10;
  if (uid != null) out.cco_row_uid = uid;
  return { registro: out, columnasDesconocidas: desconocidas };
}

function celdaCsv(v: unknown): string {
  if (v == null) return '';
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  return String(v);
}

/** Registro → objeto con las 35 claves del CSV V10, en el orden de referencia. */
export function registroAFilaCsvV10(r: Partial<RegistroGastoCcoV10>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const c of CCO_V10_COLUMNAS) out[c.csv] = celdaCsv(r[c.db]);
  return out;
}

function escaparCsv(s: string, sep: string): string {
  return s.includes(sep) || /["\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Exporta registros como CSV con las 35 columnas del CSV maestro V10. */
export function registrosACsvV10(
  registros: Partial<RegistroGastoCcoV10>[],
  opts?: { separador?: ',' | ';'; incluirUid?: boolean },
): string {
  const sep = opts?.separador ?? ',';
  const encabezados = [...CCO_V10_ENCABEZADOS_CSV, ...(opts?.incluirUid ? [CCO_V10_COLUMNA_UID] : [])];
  const lineas = [encabezados.map((h) => escaparCsv(h, sep)).join(sep)];
  for (const r of registros) {
    const fila = registroAFilaCsvV10(r);
    const celdas = CCO_V10_ENCABEZADOS_CSV.map((h) => escaparCsv(fila[h] ?? '', sep));
    if (opts?.incluirUid) celdas.push(escaparCsv(celdaCsv(r.cco_row_uid), sep));
    lineas.push(celdas.join(sep));
  }
  return lineas.join('\r\n') + '\r\n';
}

/** Revisa encabezados de un CSV: cuáles faltan de las 35 y cuáles sobran. */
export function revisarEncabezadosCsvV10(encabezados: unknown[]): {
  faltantes: string[];
  desconocidos: string[];
  tieneUid: boolean;
} {
  const vistos = new Set<CcoV10ColumnaDb>();
  const desconocidos: string[] = [];
  let tieneUid = false;
  for (const h of encabezados) {
    if (normalizarEncabezadoCcoV10(h) === normalizarEncabezadoCcoV10(CCO_V10_COLUMNA_UID)) {
      tieneUid = true;
      continue;
    }
    const db = encabezadoCsvV10AColumnaDb(h);
    if (db) vistos.add(db);
    else if (String(h ?? '').trim()) desconocidos.push(String(h));
  }
  return {
    faltantes: CCO_V10_COLUMNAS.filter((c) => !vistos.has(c.db)).map((c) => c.csv),
    desconocidos,
    tieneUid,
  };
}

/** UUID de la factura de Casa Inteligente enlazada por FIRMA_BUZON_V10 = "CI_FACTURA:<uuid>". */
export function facturaIdDesdeFirmaBuzonV10(firma: unknown): string | null {
  const m = /^CI_FACTURA:\s*([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\s*$/i.exec(
    String(firma ?? '').trim(),
  );
  return m ? m[1].toLowerCase() : null;
}
