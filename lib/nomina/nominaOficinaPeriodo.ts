import { type ConfigNominaLegal, CONFIG_NOMINA_LEGAL_2026, semanasLunesEnPeriodo } from '@/lib/nomina/configNominaLegal';
import {
  calcularDeducciones,
  type ContextoPatronal,
  type ResultadoDeducciones,
} from '@/lib/nomina/calcularDeducciones';
import { roundHalfUp2, vesAUsd } from '@/lib/nomina/redondeoBcv';
import { domingoDeSemanaIso, lunesDeSemanaIso } from '@/lib/nomina/semanaIsoNomina';

/**
 * Nómina del personal de oficina (LOTTT) por período: quincenal (por defecto), semanal o mensual.
 * Generaliza lib/nomina/nominaOficinaSemanal.ts:
 * - Quincenal: salario del período = salario mensual ÷ 2 (dos quincenas = un mes).
 * - Mensual: salario del período = salario mensual.
 * - Semanal: salario mensual × 12 ÷ 52 (igual que la nómina semanal).
 * - Cestaticket de oficina (40 USD mensuales por defecto) y garantía del ingreso mínimo integral
 *   (240 USD mensuales) se prorratean con la misma fracción del mes.
 * - Topes de IVSS y RPE y mínimo de pensiones: por semanas (lunes) que contiene el período.
 */

export type FrecuenciaNominaOficina = 'quincenal' | 'semanal' | 'mensual';

export const FRECUENCIAS_OFICINA: FrecuenciaNominaOficina[] = ['quincenal', 'semanal', 'mensual'];

export function esFrecuenciaOficina(v: unknown): v is FrecuenciaNominaOficina {
  return v === 'quincenal' || v === 'semanal' || v === 'mensual';
}

export type PeriodoOficina = {
  frecuencia: FrecuenciaNominaOficina;
  inicio: string;
  fin: string;
  /** Clave estable del período, p. ej. 2026-12-Q1, 2026-12-S3 o 2026-12. */
  clave: string;
  etiqueta: string;
  /** Fracción del mes que se paga en el período (1/2, 12/52 o 1). */
  fraccionMes: number;
  /** Lunes que contiene el período (para topes). */
  semanas: number;
  /** Fecha de pago: viernes de la semana (semanal) o último viernes del período. */
  fechaPago: string;
};

function iso(y: number, m: number, d: number): string {
  return new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10);
}

function ultimoDiaMes(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

const MESES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

function fechaValida(s: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s + 'T00:00:00Z'));
}

function sumarDias(s: string, n: number): string {
  return new Date(Date.parse(s + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
}

/** Último viernes (incluido) en o antes de la fecha. */
export function viernesEnOAntes(s: string): string {
  const dow = new Date(s + 'T00:00:00Z').getUTCDay(); // 5 = viernes
  return sumarDias(s, -((dow - 5 + 7) % 7));
}

function fmtCorta(s: string): string {
  const [y, m, d] = s.split('-');
  return `${d}/${m}/${y}`;
}

/** Período que contiene la fecha dada según la frecuencia. */
export function periodoOficina(
  frecuencia: FrecuenciaNominaOficina,
  fechaIso: string,
  semanasPorAnio = 52,
): PeriodoOficina {
  const f = fechaValida(fechaIso) ? fechaIso : new Date().toISOString().slice(0, 10);
  const [y, m, d] = f.split('-').map(Number);
  const anio = Number(semanasPorAnio) > 0 ? Number(semanasPorAnio) : 52;
  if (frecuencia === 'semanal') {
    const inicio = lunesDeSemanaIso(f);
    const fin = domingoDeSemanaIso(inicio);
    return {
      frecuencia,
      inicio,
      fin,
      clave: `S-${inicio}`,
      etiqueta: `Semana ${fmtCorta(inicio)} – ${fmtCorta(fin)}`,
      fraccionMes: 12 / anio,
      semanas: 1,
      fechaPago: sumarDias(inicio, 4),
    };
  }
  if (frecuencia === 'mensual') {
    const inicio = iso(y, m, 1);
    const fin = iso(y, m, ultimoDiaMes(y, m));
    return {
      frecuencia,
      inicio,
      fin,
      clave: `${y}-${String(m).padStart(2, '0')}`,
      etiqueta: `Mes de ${MESES[m - 1]} ${y}`,
      fraccionMes: 1,
      semanas: semanasLunesEnPeriodo(inicio, fin),
      fechaPago: viernesEnOAntes(fin),
    };
  }
  const primera = d <= 15;
  const inicio = iso(y, m, primera ? 1 : 16);
  const fin = iso(y, m, primera ? 15 : ultimoDiaMes(y, m));
  return {
    frecuencia: 'quincenal',
    inicio,
    fin,
    clave: `${y}-${String(m).padStart(2, '0')}-Q${primera ? 1 : 2}`,
    etiqueta: `${primera ? '1.ª' : '2.ª'} quincena de ${MESES[m - 1]} ${y} (${fmtCorta(inicio)} – ${fmtCorta(fin)})`,
    fraccionMes: 0.5,
    semanas: semanasLunesEnPeriodo(inicio, fin),
    fechaPago: viernesEnOAntes(fin),
  };
}

/** Período anterior o siguiente (delta = -1 | 1). */
export function moverPeriodoOficina(p: PeriodoOficina, delta: -1 | 1): string {
  const t = Date.parse(p.inicio + 'T00:00:00Z');
  if (p.frecuencia === 'semanal') return new Date(t + delta * 7 * 86400000).toISOString().slice(0, 10);
  if (p.frecuencia === 'quincenal') {
    if (delta === 1) return new Date(Date.parse(p.fin + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10);
    return new Date(t - 86400000).toISOString().slice(0, 10);
  }
  const [y, m] = p.inicio.split('-').map(Number);
  return iso(y, m + delta, 1);
}

export type SalarioFichaOficina = {
  monto: number | null;
  moneda: 'VES' | 'USD';
};

/** Salario mensual guardado en ci_empleados.hoja_vida_obrero.registro_nomina. */
export function salarioMensualFichaOficina(hoja: unknown): SalarioFichaOficina {
  if (!hoja || typeof hoja !== 'object' || Array.isArray(hoja)) return { monto: null, moneda: 'VES' };
  const r = (hoja as Record<string, unknown>).registro_nomina;
  if (!r || typeof r !== 'object' || Array.isArray(r)) return { monto: null, moneda: 'VES' };
  const o = r as Record<string, unknown>;
  const n = Number(o.salario_mensual);
  const moneda = String(o.salario_mensual_moneda ?? 'VES').toUpperCase() === 'USD' ? 'USD' : 'VES';
  return { monto: Number.isFinite(n) && n > 0 ? n : null, moneda };
}

export type NominaOficinaPeriodoInput = {
  salarioMensualVes: number;
  fraccionMes: number;
  semanasPeriodo: number;
  tasaBcvPago: number;
  config?: ConfigNominaLegal;
  contextoPatronal?: ContextoPatronal;
  /** ISLR: porcentaje de retención del trabajador (AR-I). */
  islrPorcentaje?: number | null;
};

export type ResultadoNominaOficinaPeriodo = {
  salarioPeriodoVes: number;
  salarioPeriodoUsd: number;
  cestaticketUsd: number;
  cestaticketVes: number;
  complementoGarantiaUsd: number;
  complementoGarantiaVes: number;
  ingresoIntegralUsd: number;
  brutoVes: number;
  brutoUsd: number;
  deducciones: ResultadoDeducciones;
  netoVes: number;
  netoUsd: number;
  /** true si el complemento se aumentó para que el neto alcance el mínimo garantizado. */
  garantiaNetaAplicada: boolean;
};

export function calcularNominaOficinaPeriodo(input: NominaOficinaPeriodoInput): ResultadoNominaOficinaPeriodo {
  const cfg = input.config ?? CONFIG_NOMINA_LEGAL_2026;
  const tasa = Number(input.tasaBcvPago);
  const fr = Number(input.fraccionMes) > 0 ? Number(input.fraccionMes) : 0.5;
  const semanas = Number(input.semanasPeriodo) > 0 ? Number(input.semanasPeriodo) : 1;

  const salarioPeriodoVes = roundHalfUp2(Math.max(0, Number(input.salarioMensualVes) || 0) * fr);
  const cestaticketUsd = roundHalfUp2(Math.max(0, Number(cfg.cestaticket_oficina_mensual_usd) || 0) * fr);
  const cestaticketVes = tasa > 0 ? roundHalfUp2(cestaticketUsd * tasa) : 0;

  const minimoUsd = Math.max(0, Number(cfg.ingreso_minimo_integral_usd) || 0) * fr;
  const salarioUsd = vesAUsd(salarioPeriodoVes, tasa);
  const faltaUsd = roundHalfUp2(minimoUsd - salarioUsd - cestaticketUsd);
  const complementoGarantiaUsd = cfg.oficina_garantiza_ingreso_minimo && faltaUsd > 0 ? faltaUsd : 0;
  const complementoGarantiaVes = tasa > 0 ? roundHalfUp2(complementoGarantiaUsd * tasa) : 0;

  const calcularDed = (compVes: number) =>
    calcularDeducciones({
      salarioNormalVes: salarioPeriodoVes,
      tasaBcvPago: tasa,
      config: cfg,
      semanasPeriodo: semanas,
      regimen: 'ley',
      bonosNoSalarialesVes: cestaticketVes + compVes,
      contextoPatronal: input.contextoPatronal,
      islrPorcentaje: input.islrPorcentaje,
    });

  let complementoVes = complementoGarantiaVes;
  let deducciones = calcularDed(complementoVes);
  let garantiaNetaAplicada = false;
  // Garantía del ingreso mínimo integral: el NETO (después de IVSS, RPE y FAOV) no puede quedar por debajo
  // del mínimo del período. Si las deducciones lo bajan, se aumenta el complemento no salarial.
  if (cfg.oficina_garantiza_ingreso_minimo && tasa > 0) {
    const minimoVes = roundHalfUp2(minimoUsd * tasa);
    for (let i = 0; i < 5; i++) {
      const neto = roundHalfUp2(salarioPeriodoVes + cestaticketVes + complementoVes - deducciones.totalTrabajadorVes);
      const falta = roundHalfUp2(minimoVes - neto);
      if (falta <= 0) break;
      complementoVes = roundHalfUp2(complementoVes + falta);
      garantiaNetaAplicada = true;
      deducciones = calcularDed(complementoVes);
    }
  }
  const complementoFinalUsd = tasa > 0 ? vesAUsd(complementoVes, tasa) : complementoGarantiaUsd;

  const brutoVes = roundHalfUp2(salarioPeriodoVes + cestaticketVes + complementoVes);
  const netoVes = roundHalfUp2(brutoVes - deducciones.totalTrabajadorVes);
  return {
    salarioPeriodoVes,
    salarioPeriodoUsd: salarioUsd,
    cestaticketUsd,
    cestaticketVes,
    complementoGarantiaUsd: complementoFinalUsd,
    complementoGarantiaVes: complementoVes,
    garantiaNetaAplicada,
    ingresoIntegralUsd: roundHalfUp2(salarioUsd + cestaticketUsd + complementoFinalUsd),
    brutoVes,
    brutoUsd: vesAUsd(brutoVes, tasa),
    deducciones,
    netoVes,
    netoUsd: vesAUsd(netoVes, tasa),
  };
}
