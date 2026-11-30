/**
 * KPIs oficiales CCO alineados al programa madre V4.
 *
 * TOTAL INGRESOS  = Σ inyecciones.monto_usd
 * GASTOS NETOS    = Σ monto_base_usd de GASTOS (excl. ANULADO)
 * ADMIN DELEGADA  = Σ honorarios por fila (persistidos o calculados)
 * COSTO TOTAL     = GASTOS NETOS + ADMIN DELEGADA
 * SALDO EN CAJA   = TOTAL INGRESOS − COSTO TOTAL
 */

import {
  aplicarHonorariosABase,
  honorariosAdminPctODefault,
} from '@/lib/contabilidad/cco/honorarios';
import { brechaCsvADevaluacionV4 } from '@/lib/contabilidad/cco/tasas';
import {
  esContratoCerrado,
  parseModalidadContrato,
  type ModalidadContrato,
} from '@/lib/proyectos/modalidadContrato';
import {
  pctONull,
  resolverPresupuestoUsd,
  type PartidaPresupuesto,
} from '@/lib/proyectos/desviacion/calcularDesviacionPresupuestaria';

export type CcoGastoKpiInput = {
  monto_usd?: number | null;
  monto_ves?: number | null;
  tasa_bcv_ves_por_usd?: number | null;
  tasa_binance?: number | null;
  moneda_original?: string | null;
  honorarios_usd?: number | null;
  admin_pct_override?: number | null;
  cco_estado?: string | null;
  porcentaje_brecha_real?: number | null;
};

export type CcoKpisOficiales = {
  ingresos: number;
  gastosNetos: number;
  adminDelegada: number;
  costoTotal: number;
  saldoCaja: number;
  countIngresos: number;
  countGastos: number;
  /** % efectivo = admin / gastos (puede diferir del % global de config). */
  honorariosPctEfectivo: number;
  /**
   * Devaluación V4 (típicamente negativa) derivada del promedio de brechas CSV.
   * Si no hay brechas, 0.
   */
  devaluacionPromedioBrechas: number;
  /** Σ monto_ves de gastos contados (no ANULADO, con base USD > 0). */
  gastadoVes: number;
  modalidad: ModalidadContrato;
  /** Monto del contrato (cerrado) vía resolverPresupuestoUsd; null si no aplica. */
  presupuestoUsd: number | null;
  pctConsumido: number | null;
};

export type CcoKpisPresupuestoInput = {
  partidas?: PartidaPresupuesto[];
  montoAproximado?: number | null;
  moneda?: string | null;
  obraPrecioVentaUsd?: number | null;
  obraPresupuestoVes?: number | null;
  tasaBcv?: number | null;
};

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

/** Deriva USD si monto_usd falta pero hay VES + tasa (CSV / import mal tipado). */
export function resolverMontoBaseUsdKpi(
  row: Pick<
    CcoGastoKpiInput,
    'monto_usd' | 'monto_ves' | 'tasa_bcv_ves_por_usd' | 'tasa_binance' | 'moneda_original'
  >,
): number {
  const montoUsd = num(row.monto_usd);
  if (montoUsd > 0) return montoUsd;
  const montoVes = num(row.monto_ves);
  const tasaBcv = num(row.tasa_bcv_ves_por_usd);
  const tasaBin = num(row.tasa_binance);
  const tasa = tasaBcv > 0 ? tasaBcv : tasaBin > 0 ? tasaBin : 0;
  if (montoVes > 0 && tasa > 0) return montoVes / tasa;
  return 0;
}

export function esGastoAnulado(estado: string | null | undefined): boolean {
  return /^ANULADO$/i.test(String(estado ?? '').trim());
}

/**
 * Honorarios de una fila: usa honorarios_usd persistido (V4) si viene informado;
 * si no, calcula con % fila o % global (misma regla que el libro maestro).
 */
export function honorariosDeFila(
  baseUsd: number,
  row: Pick<CcoGastoKpiInput, 'honorarios_usd' | 'admin_pct_override'>,
  pctGlobal: number,
): number {
  if (row.honorarios_usd != null) {
    const h = num(row.honorarios_usd);
    if (Number.isFinite(h)) return h;
  }
  return aplicarHonorariosABase(baseUsd, row.admin_pct_override, pctGlobal).honorariosUsd;
}

export function calcularKpisOficiales(opts: {
  ingresosUsd: number[];
  gastos: CcoGastoKpiInput[];
  honorariosPctGlobal: number | null | undefined;
  modalidad?: ModalidadContrato | string | null;
  presupuesto?: CcoKpisPresupuestoInput | null;
}): CcoKpisOficiales {
  const modalidad = parseModalidadContrato(opts.modalidad);
  const cerrado = esContratoCerrado(modalidad);
  const pctGlobal = cerrado ? 0 : honorariosAdminPctODefault(opts.honorariosPctGlobal);

  let ingresos = 0;
  let countIngresos = 0;
  for (const u of opts.ingresosUsd) {
    const n = num(u);
    ingresos += n;
    countIngresos += 1;
  }

  let gastosNetos = 0;
  let adminDelegada = 0;
  let countGastos = 0;
  let gastadoVes = 0;
  let sumaBrecha = 0;
  let nBrecha = 0;

  for (const row of opts.gastos) {
    if (esGastoAnulado(row.cco_estado)) continue;
    const base = resolverMontoBaseUsdKpi(row);
    if (base <= 0) continue;
    const honorarios = cerrado ? 0 : honorariosDeFila(base, row, pctGlobal);
    gastosNetos += base;
    adminDelegada += honorarios;
    gastadoVes += num(row.monto_ves);
    countGastos += 1;
    if (row.porcentaje_brecha_real != null) {
      const b = num(row.porcentaje_brecha_real);
      if (Number.isFinite(b)) {
        sumaBrecha += b;
        nBrecha += 1;
      }
    }
  }

  const costoTotal = gastosNetos + adminDelegada;
  const saldoCaja = ingresos - costoTotal;
  const honorariosPctEfectivo = cerrado
    ? 0
    : gastosNetos > 0
      ? Math.round((adminDelegada / gastosNetos) * 100000) / 1000
      : pctGlobal;
  const brechaRaw = nBrecha > 0 ? sumaBrecha / nBrecha : 0;
  const devaluacionPromedioBrechas = brechaRaw !== 0 ? brechaCsvADevaluacionV4(brechaRaw) : 0;

  let presupuestoUsd: number | null = null;
  let pctConsumido: number | null = null;
  if (cerrado) {
    const p = opts.presupuesto ?? {};
    const res = resolverPresupuestoUsd({
      partidas: p.partidas ?? [],
      montoAproximado: p.montoAproximado,
      moneda: p.moneda,
      obraPrecioVentaUsd: p.obraPrecioVentaUsd,
      obraPresupuestoVes: p.obraPresupuestoVes,
      tasaBcv: Number(p.tasaBcv) > 0 ? Number(p.tasaBcv) : 0,
    });
    presupuestoUsd = res.presupuestoUsd > 0 ? res.presupuestoUsd : 0;
    pctConsumido = pctONull(costoTotal, presupuestoUsd);
  }

  return {
    ingresos,
    gastosNetos,
    adminDelegada,
    costoTotal,
    saldoCaja,
    countIngresos,
    countGastos,
    honorariosPctEfectivo,
    devaluacionPromedioBrechas,
    gastadoVes,
    modalidad,
    presupuestoUsd,
    pctConsumido,
  };
}
