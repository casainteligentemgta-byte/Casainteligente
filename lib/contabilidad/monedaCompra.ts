import {
  calcularGastoBimonetario,
  type MonedaOrigen,
} from '@/lib/finanzas/currency-converter';
import { normalizarMonedaExtracted } from '@/lib/contabilidad/extractedCanal';
import {
  payloadCompraBimonetario,
  resolverMontosCompraBimonetario,
} from '@/lib/contabilidad/comprasBimonetario';
import { resolverTasaBcvVesPorUsd } from '@/lib/finanzas/bcvTasaPorFecha';
import {
  formatearBs,
  formatearUsd,
  montoUsdCompra,
  montoVesCompra,
  tasaBcvCompra,
} from '@/lib/contabilidad/comprasMontos';
import { montosFilaCuadro, type EstadoMonedaCompra } from '@/lib/contabilidad/cuadroComprasMontos';

export type FilaMonedaCompra = {
  total_amount: number;
  total_amount_usd?: number | null;
  tasa_bcv_ves_por_usd?: number | null;
  moneda?: string | null;
  moneda_original?: string | null;
  monto_ves?: number | null;
  monto_usd?: number | null;
};

export type FilaMontoLineaCompra = {
  esLinea: boolean;
  cantidad: number;
  precioUnitario: number;
  montoBs: number;
  montoUsd?: number | null;
  monedaOriginal?: MonedaOrigen | string | null;
  tasaBcv?: number | null;
  subtotalBsLinea?: number;
  subtotalUsdLinea?: number | null;
  /** definida / supuesta (por magnitud) / sin_definir (no se convierte ni suma). */
  estadoMoneda?: EstadoMonedaCompra | null;
};

export function monedaOriginalCompra(row: FilaMonedaCompra): MonedaOrigen {
  return normalizarMonedaExtracted(row.moneda_original ?? row.moneda);
}

/** Monto impreso en la factura (en la moneda original antes del cambio). */
export function montoNominalMonedaOriginal(row: FilaMonedaCompra): number {
  const moneda = monedaOriginalCompra(row);
  if (moneda === 'USD') {
    const usd = row.monto_usd ?? row.total_amount_usd;
    if (usd != null && Number.isFinite(Number(usd))) return Number(usd);
    const tasa = Number(row.tasa_bcv_ves_por_usd);
    const ves = montoVesCompra(row);
    if (tasa > 0 && ves > 0) return Math.round((ves / tasa) * 100) / 100;
    return Number(row.total_amount) || 0;
  }
  return montoVesCompra(row);
}

/** Montos Bs/USD para listado según moneda original de la factura. */
export function montosBimonetariosLista(
  row: FilaMonedaCompra,
  tasa: number | null | undefined,
): { bs: number; usd: number | null; moneda: MonedaOrigen } {
  const moneda = monedaOriginalCompra(row);
  const nominal = montoNominalMonedaOriginal(row);
  const t = Number(tasa);

  if (Number.isFinite(t) && t > 0 && nominal > 0) {
    const { montoVes, montoUsd } = calcularGastoBimonetario(nominal, moneda, t);
    return { bs: montoVes, usd: montoUsd, moneda };
  }

  // Sin tasa: en una compra USD el total nominal es USD, nunca se rotula como Bs.
  const bs =
    moneda === 'USD'
      ? row.monto_ves != null && Number.isFinite(Number(row.monto_ves))
        ? Number(row.monto_ves)
        : 0
      : montoVesCompra(row);
  const usdDirect = row.monto_usd ?? row.total_amount_usd;
  let usd: number | null = null;
  if (usdDirect != null && Number.isFinite(Number(usdDirect)) && Number(usdDirect) > 0) {
    usd = Number(usdDirect);
  } else if (moneda === 'USD' && nominal > 0) {
    usd = nominal;
  }
  return { bs, usd, moneda };
}

/** Subtotal nominal de una fila (línea o cabecera) en la moneda original (cant × P.U.). */
export function subtotalNominalLineaCompra(row: FilaMontoLineaCompra): number {
  return row.esLinea ? row.cantidad * row.precioUnitario : row.montoBs;
}

export function esLineaCompraUsd(row: Pick<FilaMontoLineaCompra, 'monedaOriginal'>): boolean {
  return normalizarMonedaExtracted(row.monedaOriginal) === 'USD';
}

/** P.U. formateado en la moneda original de la factura (USD o Bs). */
export function formatearPrecioUnitarioLineaCompra(row: FilaMontoLineaCompra): string | null {
  if (!row.esLinea) return null;
  const m = montosFilaCuadro(row);
  if (m.estadoMoneda === 'sin_definir') {
    return `${(m.puNominal ?? 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} (¿Bs o USD?)`;
  }
  return m.moneda === 'USD' ? formatearUsd(row.precioUnitario) : formatearBs(row.precioUnitario);
}

/**
 * Bolívares de la fila (línea o cabecera). Una línea en USD se convierte con la tasa;
 * nunca se pone el nominal USD bajo «Subtotal Bs». Moneda sin definir → 0.
 */
export function subtotalBsLineaCompra(row: FilaMontoLineaCompra): number {
  return montosFilaCuadro(row).subtotalBs ?? 0;
}

/** USD de la fila: el nominal si la factura es USD (sin volver a dividir), Bs ÷ tasa si es Bs. */
export function subtotalUsdLineaCompra(row: FilaMontoLineaCompra): number | null {
  return montosFilaCuadro(row).subtotalUsd;
}

/** P.U. coherente con el reparto bimonetario de cabecera (tras cambio VES ↔ USD). */
export function precioUnitarioDesdeRepartoLinea(
  moneda: MonedaOrigen,
  cantidad: number,
  repartoLinea: { bs: number; usd: number | null },
): number {
  if (cantidad <= 0) return 0;
  if (moneda === 'USD') {
    const usd = repartoLinea.usd;
    if (usd != null && usd > 0) {
      return Math.round((usd / cantidad) * 100) / 100;
    }
  }
  if (repartoLinea.bs > 0) {
    return Math.round((repartoLinea.bs / cantidad) * 100) / 100;
  }
  return 0;
}

export function subtotalLineaEnMonedaOriginal(
  moneda: MonedaOrigen,
  cantidad: number,
  repartoLinea: { bs: number; usd: number | null },
): number {
  if (cantidad <= 0) return 0;
  const pu = precioUnitarioDesdeRepartoLinea(moneda, cantidad, repartoLinea);
  return Math.round(pu * cantidad * 100) / 100;
}

export type FilaMonedaCompraConFecha = FilaMonedaCompra & { fecha: string };

export type MontosCompraCambioMoneda = ReturnType<typeof payloadCompraBimonetario> & {
  /** Monto impreso en la factura en la moneda nueva (total_amount del OCR / cabecera). */
  nominalFactura: number;
};

/**
 * Recalcula VES/USD al cambiar moneda original preservando el valor económico
 * (no reinterpreta 65.774 Bs como 65.774 USD).
 */
export async function recalcularMontosCompraCambioMoneda(
  fila: FilaMonedaCompraConFecha,
  monedaNueva: MonedaOrigen,
): Promise<MontosCompraCambioMoneda> {
  const monedaAnterior = monedaOriginalCompra(fila);
  const fecha = String(fila.fecha ?? '').slice(0, 10) || new Date().toISOString().slice(0, 10);
  const tasaDigitada = fila.tasa_bcv_ves_por_usd;

  if (monedaAnterior === monedaNueva) {
    const nominal = montoNominalMonedaOriginal(fila);
    const montos = await resolverMontosCompraBimonetario({
      montoTotal: nominal,
      moneda: monedaAnterior,
      fecha,
      tasaBcvDigitada: tasaDigitada,
    });
    return { ...payloadCompraBimonetario(montos), nominalFactura: nominal };
  }

  let tasaLista = tasaBcvCompra(fila);
  if (!tasaLista) {
    const tasaRes = await resolverTasaBcvVesPorUsd(fecha, tasaDigitada);
    tasaLista = tasaRes.tasa_bcv_ves_por_usd;
  }

  const { bs, usd } = montosBimonetariosLista(fila, tasaLista);

  let montoTotal: number;
  if (monedaNueva === 'USD') {
    if (usd != null && usd > 0) {
      montoTotal = usd;
    } else {
      const ves = bs > 0 ? bs : montoVesCompra(fila);
      const inter = await resolverMontosCompraBimonetario({
        montoTotal: ves,
        moneda: 'VES',
        fecha,
        tasaBcvDigitada: tasaDigitada,
      });
      montoTotal = inter.montoUsd;
    }
  } else {
    if (bs > 0) {
      montoTotal = bs;
    } else {
      const usdNom =
        usd != null && usd > 0 ? usd : montoUsdCompra({ ...fila, total_amount: fila.total_amount });
      const inter = await resolverMontosCompraBimonetario({
        montoTotal: usdNom,
        moneda: 'USD',
        fecha,
        tasaBcvDigitada: tasaDigitada,
      });
      montoTotal = inter.montoVes;
    }
  }

  const montos = await resolverMontosCompraBimonetario({
    montoTotal,
    moneda: monedaNueva,
    fecha,
    tasaBcvDigitada: tasaDigitada,
  });

  return { ...payloadCompraBimonetario(montos), nominalFactura: montoTotal };
}
