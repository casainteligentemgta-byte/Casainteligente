import {
  type ConfigNominaLegal,
  CONFIG_NOMINA_LEGAL_2026,
  topeIvssSemanalVes,
} from '@/lib/nomina/configNominaLegal';
import { roundHalfUp2, vesAUsd } from '@/lib/nomina/redondeoBcv';

export type DeduccionesInput = {
  /** Salario normal de la semana (básico + recargos). Sin cestaticket ni complemento. */
  salarioNormalVes: number;
  tasaBcvPago: number;
  /** Adelantos de prestaciones u otros ya registrados (ci_nomina_obra_adelantos). */
  adelantosVes?: number;
  config?: ConfigNominaLegal;
};

export type LineaDeduccion = {
  codigo: 'IVSS' | 'RPE' | 'FAOV' | 'ADEL';
  concepto: string;
  usd: number;
  ves: number;
};

export type AportesPatronales = {
  ivssVes: number;
  ivssUsd: number;
  rpeVes: number;
  rpeUsd: number;
  faovVes: number;
  faovUsd: number;
  incesVes: number;
  incesUsd: number;
  totalVes: number;
  totalUsd: number;
};

export type ResultadoDeducciones = {
  salarioNormalVes: number;
  salarioNormalUsd: number;
  topeIvssVes: number;
  topeAplicado: boolean;
  baseIvssVes: number;
  baseFaovVes: number;
  ivssVes: number;
  ivssUsd: number;
  rpeVes: number;
  rpeUsd: number;
  faovVes: number;
  faovUsd: number;
  adelantosVes: number;
  adelantosUsd: number;
  totalTrabajadorVes: number;
  totalTrabajadorUsd: number;
  aportesPatronales: AportesPatronales;
  /** INCES 0,5% de utilidades: no se retiene en la semana; queda en config. */
  incesUtilidadesNota: string;
  lineas: LineaDeduccion[];
};

/**
 * Deducciones del trabajador y aportes patronales.
 *
 * Base trabajador IVSS/RPE: salario normal, tope 5 SM prorrateado a la semana.
 * Cestaticket y complemento de alimentación quedan fuera (no salariales).
 * FAOV: salario normal sin tope, salvo `faov_aplica_tope_ivss`.
 * Patronales: IVSS (riesgo, default 11%), RPE 2%, FAOV 2%, INCES 2% de la nómina salarial.
 */
export function calcularDeducciones(input: DeduccionesInput): ResultadoDeducciones {
  const cfg = input.config ?? CONFIG_NOMINA_LEGAL_2026;
  const tasa = Number(input.tasaBcvPago);
  const salarioNormalVes = roundHalfUp2(Math.max(0, Number(input.salarioNormalVes) || 0));
  const adelantosVes = roundHalfUp2(Math.max(0, Number(input.adelantosVes) || 0));
  const tope = roundHalfUp2(topeIvssSemanalVes(cfg));
  const topeAplicado = tope > 0 && salarioNormalVes > tope;
  const baseIvssVes = tope > 0 ? roundHalfUp2(Math.min(salarioNormalVes, tope)) : salarioNormalVes;
  const baseFaovVes = cfg.faov_aplica_tope_ivss ? baseIvssVes : salarioNormalVes;

  const ivssVes = roundHalfUp2(baseIvssVes * cfg.ivss_trabajador);
  const rpeVes = roundHalfUp2(baseIvssVes * cfg.rpe_trabajador);
  const faovVes = roundHalfUp2(baseFaovVes * cfg.faov_trabajador);

  const ivssUsd = vesAUsd(ivssVes, tasa);
  const rpeUsd = vesAUsd(rpeVes, tasa);
  const faovUsd = vesAUsd(faovVes, tasa);
  const adelantosUsd = vesAUsd(adelantosVes, tasa);
  const salarioNormalUsd = vesAUsd(salarioNormalVes, tasa);

  const totalTrabajadorVes = roundHalfUp2(ivssVes + rpeVes + faovVes + adelantosVes);
  const totalTrabajadorUsd = vesAUsd(totalTrabajadorVes, tasa);

  const ivssPatVes = roundHalfUp2(baseIvssVes * cfg.ivss_patronal);
  const rpePatVes = roundHalfUp2(baseIvssVes * cfg.rpe_patronal);
  const faovPatVes = roundHalfUp2(baseFaovVes * cfg.faov_patronal);
  const incesPatVes = roundHalfUp2(salarioNormalVes * cfg.inces_patronal);
  const aportes: AportesPatronales = {
    ivssVes: ivssPatVes,
    ivssUsd: vesAUsd(ivssPatVes, tasa),
    rpeVes: rpePatVes,
    rpeUsd: vesAUsd(rpePatVes, tasa),
    faovVes: faovPatVes,
    faovUsd: vesAUsd(faovPatVes, tasa),
    incesVes: incesPatVes,
    incesUsd: vesAUsd(incesPatVes, tasa),
    totalVes: roundHalfUp2(ivssPatVes + rpePatVes + faovPatVes + incesPatVes),
    totalUsd: 0,
  };
  aportes.totalUsd = vesAUsd(aportes.totalVes, tasa);

  const lineas: LineaDeduccion[] = [];
  if (ivssVes > 0) {
    lineas.push({
      codigo: 'IVSS',
      concepto: `IVSS / SSO ${(cfg.ivss_trabajador * 100).toFixed(1)}% sobre salario normal${topeAplicado ? ' (tope 5 SM)' : ''}`,
      usd: ivssUsd,
      ves: ivssVes,
    });
  }
  if (rpeVes > 0) {
    lineas.push({
      codigo: 'RPE',
      concepto: `RPE / paro forzoso ${(cfg.rpe_trabajador * 100).toFixed(1)}%`,
      usd: rpeUsd,
      ves: rpeVes,
    });
  }
  if (faovVes > 0) {
    lineas.push({
      codigo: 'FAOV',
      concepto: `FAOV / LPH ${(cfg.faov_trabajador * 100).toFixed(1)}%`,
      usd: faovUsd,
      ves: faovVes,
    });
  }
  if (adelantosVes > 0) {
    lineas.push({
      codigo: 'ADEL',
      concepto: 'Adelanto de prestaciones / otros adelantos de la semana',
      usd: adelantosUsd,
      ves: adelantosVes,
    });
  }

  return {
    salarioNormalVes,
    salarioNormalUsd,
    topeIvssVes: tope,
    topeAplicado,
    baseIvssVes,
    baseFaovVes,
    ivssVes,
    ivssUsd,
    rpeVes,
    rpeUsd,
    faovVes,
    faovUsd,
    adelantosVes,
    adelantosUsd,
    totalTrabajadorVes,
    totalTrabajadorUsd,
    aportesPatronales: aportes,
    incesUtilidadesNota: `INCES ${(cfg.inces_utilidades_trabajador * 100).toFixed(1)}% de utilidades (retención al trabajador): no se aplica en la nómina semanal; solo al pagar utilidades.`,
    lineas,
  };
}
