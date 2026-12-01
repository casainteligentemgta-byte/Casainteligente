/**
 * Reglas únicas del «Cuadro de compras» (web, PDF, Excel/CSV/TSV y totales):
 *
 * 1. Las compras anuladas o que en realidad fueron préstamos no aparecen ni suman.
 * 2. Un documento sin moneda indicada no se trata en silencio como bolívares: se
 *    supone USD o Bs solo cuando la magnitud no deja dudas, y la fila queda marcada.
 *    Si no se puede suponer, la fila queda «moneda sin definir» y no suma.
 * 3. Los documentos que aún no se confirman (Telegram en «extraído», etc.) se
 *    marcan y se totalizan aparte de las compras confirmadas.
 * 4. Cada monto se muestra en su propia moneda: P.U. USD, P.U. Bs, Subtotal USD,
 *    Subtotal Bs. Un precio en USD nunca se rotula como Bs ni se vuelve a dividir
 *    por la tasa.
 */

import type { MonedaOrigen } from '@/lib/finanzas/currency-converter';
import { monedaExtractedConfirmada, normalizarMonedaExtracted } from '@/lib/contabilidad/extractedCanal';

export type EstadoMonedaCompra = 'definida' | 'supuesta' | 'sin_definir';

/** Por debajo de 1 USD (total < tasa) un documento en Bs no es creíble: se supone USD. */
export const UMBRAL_SUPONER_USD_EN_TASAS = 1;
/** Desde 20 × tasa un documento en USD no es creíble: se supone Bs. */
export const UMBRAL_SUPONER_VES_EN_TASAS = 20;

function txt(v: unknown): string {
  return String(v ?? '').trim();
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

export type CompraEstadoCuadro = {
  estado?: string | null;
  origen?: string | null;
  cco_estado?: string | null;
  notas?: string | null;
};

/**
 * true si la compra está anulada o fue un préstamo / transferencia entre almacenes
 * (no es gasto). Cubre `cco_estado = ANULADO`, `estado = ANULADA`, `origen = FRM_PRESTAMO`
 * y la marca «ANULADA:» al inicio de las notas.
 */
export function esCompraAnuladaOPrestamo(c: CompraEstadoCuadro): boolean {
  if (/^ANULAD[AO]$/i.test(txt(c.cco_estado))) return true;
  if (/^ANULAD[AO]$/i.test(txt(c.estado))) return true;
  if (/PRESTAMO|PRÉSTAMO|TRANSFERENCIA/i.test(txt(c.origen))) return true;
  if (/^ANULAD[AO]\b/i.test(txt(c.notas))) return true;
  return false;
}

const ESTADOS_SIN_CONFIRMAR = new Set([
  'PENDIENTE_CONFIRMACION',
  'PROCESANDO_OCR',
  'ERROR_EXTRACCION',
  'PENDIENTE',
  'EXTRAIDO',
  'PROCESANDO',
  'ERROR',
  'ERROR_OCR',
]);

export type CompraConfirmacionCuadro = {
  id?: string | null;
  estado?: string | null;
  canal_estado?: string | null;
};

/** true si el documento aún no fue confirmado por el usuario (no es compra registrada). */
export function esCompraSinConfirmar(c: CompraConfirmacionCuadro): boolean {
  if (ESTADOS_SIN_CONFIRMAR.has(txt(c.estado).toUpperCase())) return true;
  if (txt(c.id).startsWith('canal-') && txt(c.canal_estado).toLowerCase() !== 'confirmado') {
    return true;
  }
  return false;
}

/**
 * Moneda probable de un documento sin moneda indicada, por magnitud frente a la tasa BCV.
 * null = no se puede suponer con seguridad.
 */
export function inferirMonedaSinDefinir(
  total: number | null | undefined,
  tasa: number | null | undefined,
): MonedaOrigen | null {
  const t = Number(tasa);
  const m = Number(total);
  if (!Number.isFinite(t) || t <= 1 || !Number.isFinite(m) || m <= 0) return null;
  if (m < UMBRAL_SUPONER_USD_EN_TASAS * t) return 'USD';
  if (m >= UMBRAL_SUPONER_VES_EN_TASAS * t) return 'VES';
  return null;
}

export type CompraMonedaCuadro = {
  total_amount: number | null;
  total_amount_usd?: number | null;
  monto_usd?: number | null;
  monto_ves?: number | null;
  moneda?: string | null;
  moneda_original?: string | null;
  /** true cuando el documento (p. ej. Telegram) no trae moneda. */
  moneda_sin_definir?: boolean | null;
};

/** true si ni la compra ni su lectura indicaron Bs o USD. */
export function compraSinMonedaDefinida(c: CompraMonedaCuadro): boolean {
  if (c.moneda_sin_definir === true) return true;
  return !monedaExtractedConfirmada(c.moneda_original) && !monedaExtractedConfirmada(c.moneda);
}

/**
 * Devuelve la compra con la moneda efectiva para el cuadro y su estado.
 * - definida: se respeta la moneda guardada.
 * - supuesta: se fija USD/VES por magnitud y se ajustan los montos nominales.
 * - sin_definir: se deja tal cual; el cuadro no la convierte ni la suma.
 */
export function resolverMonedaCompraCuadro<T extends CompraMonedaCuadro>(
  c: T,
  tasa: number | null | undefined,
): { compra: T; estadoMoneda: EstadoMonedaCompra; moneda: MonedaOrigen | null } {
  if (!compraSinMonedaDefinida(c)) {
    const moneda = normalizarMonedaExtracted(c.moneda_original ?? c.moneda);
    if (moneda === 'USD') {
      const usd = c.monto_usd ?? c.total_amount_usd;
      // Documento en USD sin monto USD propio: el total nominal ya es USD (no Bs).
      if (usd == null && c.monto_ves == null) {
        const total = Number(c.total_amount) || 0;
        return {
          compra: { ...c, monto_usd: total, total_amount_usd: total },
          estadoMoneda: 'definida',
          moneda,
        };
      }
    }
    return { compra: c, estadoMoneda: 'definida', moneda };
  }

  const total = Number(c.total_amount) || 0;
  const supuesta = inferirMonedaSinDefinir(total, tasa);
  if (supuesta === 'USD') {
    return {
      compra: {
        ...c,
        moneda: 'USD',
        moneda_original: 'USD',
        monto_usd: total,
        total_amount_usd: total,
        monto_ves: null,
      },
      estadoMoneda: 'supuesta',
      moneda: 'USD',
    };
  }
  if (supuesta === 'VES') {
    return {
      compra: {
        ...c,
        moneda: 'VES',
        moneda_original: 'VES',
        monto_ves: total,
        monto_usd: null,
        total_amount_usd: null,
      },
      estadoMoneda: 'supuesta',
      moneda: 'VES',
    };
  }
  return { compra: c, estadoMoneda: 'sin_definir', moneda: null };
}

/** Fila mínima del cuadro para calcular sus montos por moneda. */
export type FilaMontosCuadroInput = {
  esLinea: boolean;
  cantidad: number;
  precioUnitario: number;
  montoBs: number;
  montoUsd?: number | null;
  monedaOriginal?: MonedaOrigen | string | null;
  estadoMoneda?: EstadoMonedaCompra | null;
  tasaBcv?: number | null;
  subtotalBsLinea?: number;
  subtotalUsdLinea?: number | null;
};

export type MontosFilaCuadro = {
  /** null = moneda sin definir. */
  moneda: MonedaOrigen | null;
  estadoMoneda: EstadoMonedaCompra;
  puUsd: number | null;
  puBs: number | null;
  subtotalUsd: number | null;
  subtotalBs: number | null;
  /** Monto impreso en el documento (moneda desconocida si sin_definir). */
  puNominal: number | null;
  subtotalNominal: number;
};

function tasaValida(t: number | null | undefined): number | null {
  const n = Number(t);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Montos de una fila del cuadro, cada uno en su moneda. */
export function montosFilaCuadro(row: FilaMontosCuadroInput): MontosFilaCuadro {
  const estadoMoneda: EstadoMonedaCompra = row.estadoMoneda ?? 'definida';
  const cantidad = Number(row.cantidad) || 0;
  const puNominal = row.esLinea ? Number(row.precioUnitario) || 0 : null;
  const subtotalNominal = row.esLinea ? round2(cantidad * (puNominal ?? 0)) : Number(row.montoBs) || 0;
  const tasa = tasaValida(row.tasaBcv);

  if (estadoMoneda === 'sin_definir') {
    return {
      moneda: null,
      estadoMoneda,
      puUsd: null,
      puBs: null,
      subtotalUsd: null,
      subtotalBs: null,
      puNominal,
      subtotalNominal,
    };
  }

  const moneda = normalizarMonedaExtracted(row.monedaOriginal);

  if (moneda === 'USD') {
    let subtotalUsd: number | null;
    if (row.esLinea) {
      subtotalUsd =
        row.subtotalUsdLinea != null && Number.isFinite(row.subtotalUsdLinea)
          ? row.subtotalUsdLinea
          : subtotalNominal;
    } else {
      subtotalUsd = row.montoUsd ?? row.subtotalUsdLinea ?? null;
    }
    let subtotalBs: number | null = null;
    const bsLinea = row.esLinea ? row.subtotalBsLinea : row.montoBs;
    if (bsLinea != null && Number.isFinite(bsLinea) && bsLinea > 0 && tasa != null) {
      subtotalBs = bsLinea;
    } else if (subtotalUsd != null && tasa != null) {
      subtotalBs = round2(subtotalUsd * tasa);
    }
    const puUsd = row.esLinea ? puNominal : null;
    const puBs =
      row.esLinea && subtotalBs != null && cantidad > 0
        ? round4(subtotalBs / cantidad)
        : row.esLinea && puUsd != null && tasa != null
          ? round4(puUsd * tasa)
          : null;
    return { moneda, estadoMoneda, puUsd, puBs, subtotalUsd, subtotalBs, puNominal, subtotalNominal };
  }

  // Bolívares
  let subtotalBs: number;
  if (row.esLinea) {
    subtotalBs =
      row.subtotalBsLinea != null && Number.isFinite(row.subtotalBsLinea)
        ? row.subtotalBsLinea
        : subtotalNominal;
  } else {
    subtotalBs = Number(row.montoBs) || 0;
  }
  let subtotalUsd: number | null = null;
  if (row.esLinea && row.subtotalUsdLinea != null && Number.isFinite(row.subtotalUsdLinea)) {
    subtotalUsd = row.subtotalUsdLinea;
  } else if (!row.esLinea && row.montoUsd != null) {
    subtotalUsd = row.montoUsd;
  } else if (tasa != null) {
    subtotalUsd = round2(subtotalBs / tasa);
  }
  const puBs = row.esLinea ? puNominal : null;
  const puUsd =
    row.esLinea && subtotalUsd != null && cantidad > 0
      ? round4(subtotalUsd / cantidad)
      : row.esLinea && puBs != null && tasa != null
        ? round4(puBs / tasa)
        : null;
  return { moneda, estadoMoneda, puUsd, puBs, subtotalUsd, subtotalBs, puNominal, subtotalNominal };
}

/** Texto de la columna «Moneda». */
export function etiquetaMonedaCuadro(m: Pick<MontosFilaCuadro, 'moneda' | 'estadoMoneda'>): string {
  if (m.estadoMoneda === 'sin_definir' || m.moneda == null) return 'Sin definir';
  const base = m.moneda === 'USD' ? 'USD' : 'Bs';
  return m.estadoMoneda === 'supuesta' ? `${base} (supuesta)` : base;
}

/** Texto de la columna «Estado». */
export function etiquetaEstadoCuadro(sinConfirmar: boolean | null | undefined): string {
  return sinConfirmar ? 'Sin confirmar' : 'Confirmada';
}

export type CompraTotalCuadro = CompraMonedaCuadro &
  CompraEstadoCuadro &
  CompraConfirmacionCuadro & { fecha?: string | null; tasa_bcv_ves_por_usd?: number | null };

export type GrupoTotalCuadro = { usd: number; bs: number; documentos: number };

export type TotalesCuadroCompras = {
  confirmadas: GrupoTotalCuadro;
  sinConfirmar: GrupoTotalCuadro;
  /** Confirmadas + sin confirmar (sin las de moneda indefinida). */
  general: GrupoTotalCuadro;
  monedaSinDefinir: { documentos: number; nominal: number };
  monedaSupuesta: number;
  excluidasAnuladas: number;
};

function vacio(): GrupoTotalCuadro {
  return { usd: 0, bs: 0, documentos: 0 };
}

/**
 * Totales por documento: USD y Bs en su moneda (USD × tasa → Bs; Bs ÷ tasa → USD).
 * `montos` resuelve Bs/USD de una compra ya normalizada (la misma función que la lista).
 */
export function calcularTotalesCuadroCompras<T extends CompraTotalCuadro>(
  compras: T[],
  tasaResolver: (c: T) => number | null,
  montos: (c: T, tasa: number | null) => { bs: number; usd: number | null },
): TotalesCuadroCompras {
  const confirmadas = vacio();
  const sinConfirmar = vacio();
  const monedaSinDefinir = { documentos: 0, nominal: 0 };
  let monedaSupuesta = 0;
  let excluidasAnuladas = 0;

  for (const c of compras) {
    if (esCompraAnuladaOPrestamo(c)) {
      excluidasAnuladas += 1;
      continue;
    }
    const tasa = tasaResolver(c);
    const { compra, estadoMoneda } = resolverMonedaCompraCuadro(c, tasa);
    if (estadoMoneda === 'sin_definir') {
      monedaSinDefinir.documentos += 1;
      monedaSinDefinir.nominal += Number(c.total_amount) || 0;
      continue;
    }
    if (estadoMoneda === 'supuesta') monedaSupuesta += 1;
    const { bs, usd } = montos(compra as T, tasa);
    const g = esCompraSinConfirmar(c) ? sinConfirmar : confirmadas;
    g.bs += bs;
    if (usd != null) g.usd += usd;
    g.documentos += 1;
  }

  const fin = (g: GrupoTotalCuadro): GrupoTotalCuadro => ({
    usd: round2(g.usd),
    bs: round2(g.bs),
    documentos: g.documentos,
  });
  const c = fin(confirmadas);
  const s = fin(sinConfirmar);
  return {
    confirmadas: c,
    sinConfirmar: s,
    general: { usd: round2(c.usd + s.usd), bs: round2(c.bs + s.bs), documentos: c.documentos + s.documentos },
    monedaSinDefinir: { documentos: monedaSinDefinir.documentos, nominal: round2(monedaSinDefinir.nominal) },
    monedaSupuesta,
    excluidasAnuladas,
  };
}

/** Suma de líneas del cuadro por grupo (para PDF y vista filtrada por artículo). */
export function totalesLineasCuadro(
  filas: Array<FilaMontosCuadroInput & { sinConfirmar?: boolean | null }>,
): { confirmadas: { usd: number; bs: number }; sinConfirmar: { usd: number; bs: number }; sinDefinir: number } {
  const conf = { usd: 0, bs: 0 };
  const sin = { usd: 0, bs: 0 };
  let sinDefinir = 0;
  for (const f of filas) {
    const m = montosFilaCuadro(f);
    if (m.estadoMoneda === 'sin_definir') {
      sinDefinir += 1;
      continue;
    }
    const g = f.sinConfirmar ? sin : conf;
    if (m.subtotalUsd != null) g.usd += m.subtotalUsd;
    if (m.subtotalBs != null) g.bs += m.subtotalBs;
  }
  return {
    confirmadas: { usd: round2(conf.usd), bs: round2(conf.bs) },
    sinConfirmar: { usd: round2(sin.usd), bs: round2(sin.bs) },
    sinDefinir,
  };
}
