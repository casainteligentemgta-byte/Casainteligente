/**
 * Fuente de verdad TypeScript para Ejecución y Control de Obra.
 * Las fórmulas son idénticas a las funciones SQL `public.control_obra_*`
 * (migración 423). UI y BD no deben divergir.
 *
 *   saldo_disponible   = cantidad_contratada - cantidad_acumulada
 *   porcentaje_contrato = (acumulada / contratada) * 100  |  0 si contratada ≤ 0
 *   avance_bruto_dia    = Σ (cantidad_medida * precio_unitario)
 *   avance_neto_dia     = bruto * (1 - (retención + anticipo) / 100)
 *                         Deducciones explícitas: retención + anticipo.
 */

export const CONTROL_OBRA_DECIMALES_CANTIDAD = 4;
export const CONTROL_OBRA_TZ = 'America/Caracas';

/** ROUND numérico a N decimales (paridad con round(x, n) de Postgres). */
export function roundControlObra(value: number, decimals: number = CONTROL_OBRA_DECIMALES_CANTIDAD): number {
  if (!Number.isFinite(value)) return 0;
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function saldoDisponible(cantidadContratada: number, cantidadAcumulada: number): number {
  return roundControlObra((cantidadContratada || 0) - (cantidadAcumulada || 0));
}

export function porcentajeContrato(cantidadContratada: number, cantidadAcumulada: number): number {
  if (!(cantidadContratada > 0)) return 0;
  return roundControlObra(((cantidadAcumulada || 0) / cantidadContratada) * 100);
}

export function avanceBrutoLinea(cantidadMedida: number, precioUnitario: number): number {
  return roundControlObra((cantidadMedida || 0) * (precioUnitario || 0));
}

export type LineaAvanceBruto = {
  cantidad_medida: number;
  precio_unitario: number;
};

/** avance_bruto_dia = SUM(cantidad_medida * precio_unitario) */
export function avanceBrutoDia(lineas: readonly LineaAvanceBruto[]): number {
  const total = lineas.reduce(
    (acc, linea) => acc + (linea.cantidad_medida || 0) * (linea.precio_unitario || 0),
    0,
  );
  return roundControlObra(total);
}

/**
 * avance_neto_dia = bruto * (1 - (retención + anticipo) / 100).
 * Las deducciones incluidas son retención contractual y amortización de anticipo.
 */
export function avanceNetoDia(
  avanceBruto: number,
  porcentajeRetencion: number,
  porcentajeAnticipo: number,
): number {
  const deduccion = (porcentajeRetencion || 0) + (porcentajeAnticipo || 0);
  return roundControlObra((avanceBruto || 0) * (1 - deduccion / 100));
}

export function porcentajeFisicoObra(
  partidas: readonly { cantidad_contratada: number; cantidad_acumulada: number; precio_unitario: number }[],
): number {
  const contratado = partidas.reduce(
    (acc, p) => acc + (p.cantidad_contratada || 0) * (p.precio_unitario || 0),
    0,
  );
  if (!(contratado > 0)) return 0;
  const ejecutado = partidas.reduce(
    (acc, p) => acc + (p.cantidad_acumulada || 0) * (p.precio_unitario || 0),
    0,
  );
  return roundControlObra((ejecutado / contratado) * 100);
}

export function fechaCivilCaracas(ahora: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: CONTROL_OBRA_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(ahora);
}

export function formatUsd(valor: number): string {
  return new Intl.NumberFormat('es-VE', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(valor);
}

export function formatCantidad(valor: number, unidad?: string): string {
  const n = new Intl.NumberFormat('es-VE', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(valor);
  return unidad ? `${n} ${unidad}` : n;
}

export function formatPorcentaje(valor: number): string {
  return `${roundControlObra(valor, 1)}%`;
}
