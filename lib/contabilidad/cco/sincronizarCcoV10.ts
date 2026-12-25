/**
 * CCO V10 · Preparación de un lote para POST /api/externo/cco-suegro/sincronizar.
 *
 * Acepta filas con los encabezados reales del CSV V10 (44 columnas, p. ej. "MONTO BASE USD",
 * "% ADMIN", "MES_AÑO", "BANCO / REF PAGO") o con los nombres snake_case de registros_gastos,
 * y las normaliza a snake_case antes de llamar a la RPC ci_upsert_cco_v10_lote.
 *
 * Reglas confirmadas por el suegro (25-12-2026):
 *   - FECHA puede venir "2026-02-13", "2026-08-14 00:00:00.000000" o con hora → se toman los
 *     primeros 10 caracteres YYYY-MM-DD.
 *   - CONCILIADO_OK es texto libre (vacío, "APROBADO_EXCEL", "True", "False") → se guarda tal cual.
 *   - CCO_ROW_UID es un UUIDv4 estable por fila, obligatorio para el upsert idempotente.
 *   - CLASE: GASTO, INGRESO, CONTRATO, PRESUPUESTO_METADATA, AUDITORIA (y PRESUPUESTO por compatibilidad).
 *   - FECHA_INICIO_OBRA viene como texto DD/MM/YYYY → se guarda como texto.
 */

export const CCO_V10_MAX_FILAS = 500;
export const CCO_V10_MAX_BYTES = 2 * 1024 * 1024;

export type CcoV10TipoCampo = 'texto' | 'numero' | 'fecha' | 'texto_libre';

export type CcoV10Campo44 = { csv: string; db: string; tipo: CcoV10TipoCampo };

/** Las 44 columnas reales del CSV V10, en el orden en que las exporta la app del suegro. */
export const CCO_V10_COLUMNAS_44: readonly CcoV10Campo44[] = [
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
  { csv: 'MONTO ORIG', db: 'monto_orig', tipo: 'numero' },
  { csv: 'MONTO BASE USD', db: 'monto_base_usd', tipo: 'numero' },
  { csv: 'MONTO PAGADO', db: 'monto_pagado', tipo: 'numero' },
  { csv: 'FORMA PAGO', db: 'forma_pago', tipo: 'texto' },
  { csv: 'LINK FACTURA', db: 'link_factura', tipo: 'texto' },
  { csv: 'LINK COMPROBANTE', db: 'link_comprobante', tipo: 'texto' },
  { csv: 'ESTADO', db: 'estado', tipo: 'texto' },
  { csv: 'HONORARIOS', db: 'honorarios', tipo: 'numero' },
  { csv: 'COSTO TOTAL', db: 'costo_total', tipo: 'numero' },
  { csv: '% ADMIN', db: 'porcentaje_admin', tipo: 'numero' },
  { csv: 'TASA BINANCE', db: 'tasa_binance', tipo: 'numero' },
  { csv: 'TASA USADA', db: 'tasa_usada', tipo: 'texto' },
  { csv: '% BRECHA REAL', db: 'porcentaje_brecha_real', tipo: 'numero' },
  { csv: 'POOL_ASIGNADO', db: 'pool_asignado', tipo: 'numero' },
  { csv: 'AVANCE_FISICO', db: 'avance_fisico', tipo: 'numero' },
  { csv: 'CONCILIADO_OK', db: 'conciliado_ok', tipo: 'texto_libre' },
  { csv: 'EMPRESA', db: 'empresa', tipo: 'texto' },
  { csv: 'OBRA', db: 'obra', tipo: 'texto' },
  { csv: 'MES_AÑO', db: 'mes_anio', tipo: 'texto' },
  { csv: 'MONTO_FACTURA_ORIG', db: 'monto_factura_orig', tipo: 'numero' },
  { csv: 'PORCENTAJE_DIST_REAL', db: 'porcentaje_dist_real', tipo: 'numero' },
  { csv: 'PAGADOR', db: 'pagador', tipo: 'texto' },
  { csv: 'ESTADO REEMBOLSO', db: 'estado_reembolso', tipo: 'texto' },
  { csv: 'MONTO BS', db: 'monto_bs', tipo: 'numero' },
  { csv: 'ADMINISTRADORA', db: 'administradora', tipo: 'texto' },
  { csv: 'FECHA_INICIO_OBRA', db: 'fecha_inicio_obra', tipo: 'texto' },
  { csv: 'ADMIN_PCT_GLOBAL', db: 'admin_pct_global', tipo: 'numero' },
  { csv: 'REGLAS_ASIGNACION', db: 'reglas_asignacion', tipo: 'texto' },
  { csv: 'RECIPIENTE_VINCULADO', db: 'recipiente_vinculado', tipo: 'texto' },
  { csv: 'RIF PROVEEDOR', db: 'rif_proveedor', tipo: 'texto' },
  { csv: 'TELEFONO PROVEEDOR', db: 'telefono_proveedor', tipo: 'texto' },
  { csv: 'BANCO / REF PAGO', db: 'banco_ref_pago', tipo: 'texto' },
  { csv: 'FIRMA_BUZON_V10', db: 'firma_buzon_v10', tipo: 'texto' },
  { csv: 'CCO_ROW_UID', db: 'cco_row_uid', tipo: 'texto' },
];

export const CCO_V10_CLASES_ACEPTADAS = [
  'GASTO',
  'INGRESO',
  'CONTRATO',
  'PRESUPUESTO',
  'PRESUPUESTO_METADATA',
  'AUDITORIA',
] as const;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Encabezado comparable: sin BOM, sin acentos (Ñ→N), mayúsculas, sin espacios/guiones/guiones bajos. */
export function claveEncabezadoV10(h: unknown): string {
  return String(h ?? '')
    .replace(/^\uFEFF/, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[\s_\-]+/g, '')
    .trim();
}

const CAMPO_POR_CLAVE = new Map<string, CcoV10Campo44>();
for (const c of CCO_V10_COLUMNAS_44) {
  CAMPO_POR_CLAVE.set(claveEncabezadoV10(c.csv), c);
  CAMPO_POR_CLAVE.set(claveEncabezadoV10(c.db), c);
}
CAMPO_POR_CLAVE.set('COSTETOTAL', CCO_V10_COLUMNAS_44.find((c) => c.db === 'costo_total')!);

export function campoV10DesdeClave(k: unknown): CcoV10Campo44 | null {
  return CAMPO_POR_CLAVE.get(claveEncabezadoV10(k)) ?? null;
}

/** Lector CSV RFC-4180 (comillas dobles, comas y saltos de línea dentro de comillas, BOM). */
export function leerCsvV10(texto: string): string[][] {
  const s = texto.replace(/^\uFEFF/, '');
  const filas: string[][] = [];
  let fila: string[] = [];
  let celda = '';
  let enComillas = false;
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i];
    if (enComillas) {
      if (ch === '"') {
        if (s[i + 1] === '"') {
          celda += '"';
          i += 1;
        } else {
          enComillas = false;
        }
      } else {
        celda += ch;
      }
      continue;
    }
    if (ch === '"') {
      enComillas = true;
    } else if (ch === ',') {
      fila.push(celda);
      celda = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i += 1;
      fila.push(celda);
      celda = '';
      if (fila.some((c) => c !== '')) filas.push(fila);
      fila = [];
    } else {
      celda += ch;
    }
  }
  fila.push(celda);
  if (fila.some((c) => c !== '')) filas.push(fila);
  return filas;
}

/** CSV V10 → filas como objetos { encabezado: valor } (igual que vendrían en el JSON). */
export function csvV10AObjetos(texto: string): { encabezados: string[]; filas: Record<string, string>[] } {
  const tabla = leerCsvV10(texto);
  if (tabla.length === 0) return { encabezados: [], filas: [] };
  const encabezados = tabla[0].map((h) => h.replace(/^\uFEFF/, '').trim());
  const filas = tabla.slice(1).map((f) => {
    const o: Record<string, string> = {};
    encabezados.forEach((h, i) => {
      o[h] = f[i] ?? '';
    });
    return o;
  });
  return { encabezados, filas };
}

export type FilaNormalizadaV10 = Record<string, string | number | null>;

export type ErrorFilaV10 = { indice: number; campo: string; mensaje: string; cco_row_uid?: string | null };

export type ResultadoNormalizacionV10 = {
  filas: FilaNormalizadaV10[];
  errores: ErrorFilaV10[];
  advertencias: { indice?: number; mensaje: string }[];
};

function textoONull(v: unknown): string | null {
  if (v == null) return null;
  const s = String(v).trim();
  if (!s || s.toLowerCase() === 'nan' || s.toLowerCase() === 'none' || s.toLowerCase() === 'null') return null;
  return s;
}

/** Número del CSV V10: punto decimal. Acepta number o texto; null si vacío/NaN. undefined si inválido. */
export function numeroV10(v: unknown): number | null | undefined {
  if (v == null) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  const s = String(v).trim();
  if (!s || s.toLowerCase() === 'nan' || s.toLowerCase() === 'none' || s.toLowerCase() === 'null') return null;
  if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s)) return undefined;
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
}

/** FECHA V10 → YYYY-MM-DD (primeros 10 caracteres si empieza por ISO) o null si vacía; undefined si inválida. */
export function fechaV10(v: unknown): string | null | undefined {
  const s = textoONull(v);
  if (s == null) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (!m) return undefined;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return undefined;
  return m[0];
}

/** Normaliza y valida las filas del lote. No toca la base de datos. */
export function normalizarLoteV10(registros: unknown[]): ResultadoNormalizacionV10 {
  const filas: FilaNormalizadaV10[] = [];
  const errores: ErrorFilaV10[] = [];
  const advertencias: { indice?: number; mensaje: string }[] = [];
  const vistos = new Map<string, number>();
  const desconocidas = new Set<string>();

  registros.forEach((raw, indice) => {
    if (raw == null || typeof raw !== 'object' || Array.isArray(raw)) {
      errores.push({ indice, campo: 'fila', mensaje: 'Debe ser un objeto.' });
      filas.push({});
      return;
    }
    const fila: FilaNormalizadaV10 = {};
    for (const c of CCO_V10_COLUMNAS_44) fila[c.db] = null;

    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      const campo = campoV10DesdeClave(k);
      if (!campo) {
        desconocidas.add(k);
        continue;
      }
      if (campo.tipo === 'numero') {
        const n = numeroV10(v);
        if (n === undefined) {
          errores.push({ indice, campo: campo.csv, mensaje: 'Debe ser un número con punto decimal.' });
          continue;
        }
        fila[campo.db] = n;
      } else if (campo.tipo === 'fecha') {
        const f = fechaV10(v);
        if (f === undefined) {
          errores.push({ indice, campo: campo.csv, mensaje: 'Fecha inválida; se espera YYYY-MM-DD.' });
          continue;
        }
        fila[campo.db] = f;
      } else if (campo.tipo === 'texto_libre') {
        // CONCILIADO_OK: se conserva tal cual (texto), solo se pasa a texto si llega booleano.
        fila[campo.db] = v == null ? null : typeof v === 'boolean' ? (v ? 'True' : 'False') : textoONull(v);
      } else {
        fila[campo.db] = typeof v === 'number' ? String(v) : textoONull(v);
      }
    }

    const uid = fila.cco_row_uid == null ? null : String(fila.cco_row_uid).toLowerCase();
    if (!uid) {
      errores.push({ indice, campo: 'CCO_ROW_UID', mensaje: 'Requerido.' });
    } else if (!UUID_RE.test(uid)) {
      errores.push({ indice, campo: 'CCO_ROW_UID', mensaje: 'Debe ser un UUID.', cco_row_uid: uid });
    } else if (vistos.has(uid)) {
      errores.push({
        indice,
        campo: 'CCO_ROW_UID',
        mensaje: 'Repetido dentro del mismo lote (primera vez en la fila ' + vistos.get(uid) + ').',
        cco_row_uid: uid,
      });
    } else {
      vistos.set(uid, indice);
    }
    fila.cco_row_uid = uid;

    const clase = fila.clase == null ? null : String(fila.clase).toUpperCase();
    if (!clase || !(CCO_V10_CLASES_ACEPTADAS as readonly string[]).includes(clase)) {
      errores.push({
        indice,
        campo: 'CLASE',
        mensaje: 'Debe ser GASTO, INGRESO, CONTRATO, PRESUPUESTO_METADATA o AUDITORIA.',
        cco_row_uid: uid,
      });
    }
    fila.clase = clase;

    if (fila.estado != null) fila.estado = String(fila.estado).toUpperCase();
    if (fila.estado_reembolso != null) {
      const er = String(fila.estado_reembolso).toUpperCase();
      if (!['NO APLICA', 'PENDIENTE', 'REEMBOLSADO'].includes(er)) {
        errores.push({
          indice,
          campo: 'ESTADO REEMBOLSO',
          mensaje: 'Debe ser NO APLICA, PENDIENTE o REEMBOLSADO.',
          cco_row_uid: uid,
        });
      }
      fila.estado_reembolso = er;
    }
    filas.push(fila);
  });

  if (desconocidas.size > 0) {
    advertencias.push({
      mensaje: 'Columnas no reconocidas (se ignoraron): ' + Array.from(desconocidas).slice(0, 20).join(', '),
    });
  }
  const auditoria = filas.filter((f) => f.clase === 'AUDITORIA').length;
  if (auditoria > 0) {
    advertencias.push({
      mensaje: auditoria + ' fila(s) AUDITORIA guardadas como bitácora; no entran en los indicadores.',
    });
  }
  return { filas, errores, advertencias };
}
