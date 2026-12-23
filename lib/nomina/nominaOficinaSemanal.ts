import { type ConfigNominaLegal, CONFIG_NOMINA_LEGAL_2026 } from '@/lib/nomina/configNominaLegal';
import {
  calcularDeducciones,
  type ContextoPatronal,
  type ResultadoDeducciones,
} from '@/lib/nomina/calcularDeducciones';
import { roundHalfUp2, vesAUsd } from '@/lib/nomina/redondeoBcv';

export type NominaOficinaSemanalInput = {
  /** Salario mensual del trabajador de oficina en Bs. */
  salarioMensualVes: number;
  /** Recargos salariales de la semana (horas extra, etc.) en Bs. */
  recargosSemanaVes?: number;
  tasaBcvPago: number;
  config?: ConfigNominaLegal;
  contextoPatronal?: ContextoPatronal;
  adelantosVes?: number;
};

export type ResultadoNominaOficinaSemanal = {
  salarioSemanalVes: number;
  salarioNormalVes: number;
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
};

/**
 * Nómina semanal del personal de oficina (LOTTT).
 * - Salario semanal = salario mensual × 12 ÷ 52.
 * - Cestaticket de oficina: monto mensual configurable (default 40 USD) × 12 ÷ 52, en Bs. a la tasa BCV del pago.
 * - Si la empresa garantiza el ingreso mínimo integral (240 USD mensuales), se agrega un complemento
 *   no salarial para que salario + cestaticket + complemento llegue a ese mínimo semanal.
 */
export function calcularNominaOficinaSemanal(input: NominaOficinaSemanalInput): ResultadoNominaOficinaSemanal {
  const cfg = input.config ?? CONFIG_NOMINA_LEGAL_2026;
  const tasa = Number(input.tasaBcvPago);
  const anio = Number(cfg.semanas_por_anio_tope) > 0 ? Number(cfg.semanas_por_anio_tope) : 52;
  const f = 12 / anio;
  const salarioSemanalVes = roundHalfUp2(Math.max(0, Number(input.salarioMensualVes) || 0) * f);
  const salarioNormalVes = roundHalfUp2(salarioSemanalVes + Math.max(0, Number(input.recargosSemanaVes) || 0));
  const cestaticketUsd = roundHalfUp2(Math.max(0, Number(cfg.cestaticket_oficina_mensual_usd) || 0) * f);
  const cestaticketVes = tasa > 0 ? roundHalfUp2(cestaticketUsd * tasa) : 0;

  const minimoSemanalUsd = Math.max(0, Number(cfg.ingreso_minimo_integral_usd) || 0) * f;
  const salarioUsd = vesAUsd(salarioNormalVes, tasa);
  const faltaUsd = roundHalfUp2(minimoSemanalUsd - salarioUsd - cestaticketUsd);
  const complementoGarantiaUsd = cfg.oficina_garantiza_ingreso_minimo && faltaUsd > 0 ? faltaUsd : 0;
  const complementoGarantiaVes = tasa > 0 ? roundHalfUp2(complementoGarantiaUsd * tasa) : 0;

  const deducciones = calcularDeducciones({
    salarioNormalVes,
    tasaBcvPago: tasa,
    adelantosVes: input.adelantosVes,
    config: cfg,
    semanasPeriodo: 1,
    regimen: 'ley',
    bonosNoSalarialesVes: cestaticketVes + complementoGarantiaVes,
    contextoPatronal: input.contextoPatronal,
  });

  const brutoVes = roundHalfUp2(salarioNormalVes + cestaticketVes + complementoGarantiaVes);
  const netoVes = roundHalfUp2(brutoVes - deducciones.totalTrabajadorVes);
  return {
    salarioSemanalVes,
    salarioNormalVes,
    cestaticketUsd,
    cestaticketVes,
    complementoGarantiaUsd,
    complementoGarantiaVes,
    ingresoIntegralUsd: roundHalfUp2(salarioUsd + cestaticketUsd + complementoGarantiaUsd),
    brutoVes,
    brutoUsd: vesAUsd(brutoVes, tasa),
    deducciones,
    netoVes,
    netoUsd: vesAUsd(netoVes, tasa),
  };
}
