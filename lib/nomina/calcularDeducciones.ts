import {
  type ConfigNominaLegal,
  CONFIG_NOMINA_LEGAL_2026,
  type RegimenAlicuotas,
  factorSalarioIntegral,
  topeIvssSemanalVes,
  topeRpeSemanalVes,
} from '@/lib/nomina/configNominaLegal';
import { roundHalfUp2, vesAUsd } from '@/lib/nomina/redondeoBcv';

export type ContextoPatronal = {
  /** Trabajadores de la entidad empleadora (para activar INCES). null = no determinado. */
  trabajadoresEntidad?: number | null;
  /** Tasa LOPCYMAT de la entidad empleadora (fracción). null = usar la de la config. */
  lopcymatTasa?: number | null;
};

export type DeduccionesInput = {
  /** Salario normal de la semana (básico + recargos). Sin cestaticket ni complemento. */
  salarioNormalVes: number;
  tasaBcvPago: number;
  /** Adelantos de prestaciones u otros ya registrados (ci_nomina_obra_adelantos). */
  adelantosVes?: number;
  config?: ConfigNominaLegal;
  /** Semanas (lunes) del período. Nómina semanal = 1. */
  semanasPeriodo?: number;
  /** Régimen de alícuotas para el salario integral del FAOV. Default: convencion (obrero). */
  regimen?: RegimenAlicuotas;
  /** Bonos no salariales del período (cestaticket, complemento de alimentación) en Bs. */
  bonosNoSalarialesVes?: number;
  contextoPatronal?: ContextoPatronal;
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
  /** Contribución especial pensiones 9% (patronal; no se descuenta al trabajador). */
  pensionesVes: number;
  pensionesUsd: number;
  /** Cotización LOPCYMAT (patronal). */
  lopcymatVes: number;
  lopcymatUsd: number;
  totalVes: number;
  totalUsd: number;
};

export type ResultadoDeducciones = {
  salarioNormalVes: number;
  salarioNormalUsd: number;
  semanasPeriodo: number;
  topeIvssVes: number;
  topeAplicado: boolean;
  topeRpeVes: number;
  topeRpeAplicado: boolean;
  baseIvssVes: number;
  baseRpeVes: number;
  baseFaovVes: number;
  factorIntegralFaov: number;
  regimenAlicuotas: RegimenAlicuotas;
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
  incesAplica: boolean;
  trabajadoresEntidad: number | null;
  basePensionesVes: number;
  minimoPensionesVes: number;
  lopcymatTasa: number;
  /** INCES 0,5% de utilidades: no se retiene en la semana; queda en config. */
  incesUtilidadesNota: string;
  lineas: LineaDeduccion[];
};

/** INCES patronal: aplica si la entidad tiene `inces_min_trabajadores` o más. Sin dato → aplica. */
export function incesAplicaPorHeadcount(cfg: ConfigNominaLegal, trabajadores: number | null | undefined): boolean {
  if (trabajadores == null || !Number.isFinite(trabajadores)) return true;
  return trabajadores >= Number(cfg.inces_min_trabajadores);
}

/**
 * Deducciones del trabajador y aportes patronales.
 *
 * Base IVSS: salario normal, tope 5 SM × 12 ÷ 52 por semana (lunes) del período.
 * Base RPE: salario normal, tope propio 10 SM × 12 ÷ 52 por semana.
 * Cestaticket y complemento de alimentación quedan fuera de IVSS/RPE/FAOV (no salariales).
 * FAOV: salario integral = normal × (1 + alícuotas de utilidades y bono vacacional), salvo `faov_aplica_tope_ivss`.
 * Patronales: IVSS (riesgo máximo 11%), RPE 2%, FAOV 2%, INCES 2% (si ≥ umbral de trabajadores),
 * pensiones 9% sobre salario + bonos no salariales (mínimo: ingreso mínimo integral) y LOPCYMAT.
 */
export function calcularDeducciones(input: DeduccionesInput): ResultadoDeducciones {
  const cfg = input.config ?? CONFIG_NOMINA_LEGAL_2026;
  const tasa = Number(input.tasaBcvPago);
  const semanas = Number(input.semanasPeriodo) > 0 ? Number(input.semanasPeriodo) : 1;
  const regimen: RegimenAlicuotas = input.regimen ?? 'convencion';
  const salarioNormalVes = roundHalfUp2(Math.max(0, Number(input.salarioNormalVes) || 0));
  const adelantosVes = roundHalfUp2(Math.max(0, Number(input.adelantosVes) || 0));
  const bonosVes = roundHalfUp2(Math.max(0, Number(input.bonosNoSalarialesVes) || 0));

  const tope = roundHalfUp2(topeIvssSemanalVes(cfg, semanas));
  const topeAplicado = tope > 0 && salarioNormalVes > tope;
  const baseIvssVes = tope > 0 ? roundHalfUp2(Math.min(salarioNormalVes, tope)) : salarioNormalVes;

  const topeRpe = roundHalfUp2(topeRpeSemanalVes(cfg, semanas));
  const topeRpeAplicado = topeRpe > 0 && salarioNormalVes > topeRpe;
  const baseRpeVes = topeRpe > 0 ? roundHalfUp2(Math.min(salarioNormalVes, topeRpe)) : salarioNormalVes;

  const factorIntegral = cfg.faov_base_integral ? factorSalarioIntegral(cfg, regimen) : 1;
  const baseFaovVes = cfg.faov_aplica_tope_ivss
    ? baseIvssVes
    : roundHalfUp2(salarioNormalVes * factorIntegral);

  const ivssVes = roundHalfUp2(baseIvssVes * cfg.ivss_trabajador);
  const rpeVes = roundHalfUp2(baseRpeVes * cfg.rpe_trabajador);
  const faovVes = roundHalfUp2(baseFaovVes * cfg.faov_trabajador);

  const ivssUsd = vesAUsd(ivssVes, tasa);
  const rpeUsd = vesAUsd(rpeVes, tasa);
  const faovUsd = vesAUsd(faovVes, tasa);
  const adelantosUsd = vesAUsd(adelantosVes, tasa);
  const salarioNormalUsd = vesAUsd(salarioNormalVes, tasa);

  const totalTrabajadorVes = roundHalfUp2(ivssVes + rpeVes + faovVes + adelantosVes);
  const totalTrabajadorUsd = vesAUsd(totalTrabajadorVes, tasa);

  const ivssPatVes = roundHalfUp2(baseIvssVes * cfg.ivss_patronal);
  const rpePatVes = roundHalfUp2(baseRpeVes * cfg.rpe_patronal);
  const faovPatVes = roundHalfUp2(baseFaovVes * cfg.faov_patronal);

  const trabajadores = input.contextoPatronal?.trabajadoresEntidad ?? null;
  const incesAplica = incesAplicaPorHeadcount(cfg, trabajadores);
  const incesPatVes = incesAplica ? roundHalfUp2(salarioNormalVes * cfg.inces_patronal) : 0;

  // Pensiones: salario + bonificaciones no salariales; mínimo por trabajador = ingreso mínimo integral
  // prorrateado a las semanas del período (mensual × 12 ÷ 52).
  const anio = Number(cfg.semanas_por_anio_tope) > 0 ? Number(cfg.semanas_por_anio_tope) : 52;
  const minimoPensionesVes =
    tasa > 0
      ? roundHalfUp2(Number(cfg.ingreso_minimo_integral_usd) * tasa * (12 / anio) * semanas)
      : 0;
  const basePensionesVes = roundHalfUp2(Math.max(salarioNormalVes + bonosVes, minimoPensionesVes));
  const pensionesVes = cfg.pensiones_aplica ? roundHalfUp2(basePensionesVes * cfg.pensiones_patronal) : 0;

  const lopcTasaRaw = input.contextoPatronal?.lopcymatTasa;
  const lopcymatTasa =
    lopcTasaRaw != null && Number.isFinite(Number(lopcTasaRaw)) ? Number(lopcTasaRaw) : Number(cfg.lopcymat_patronal);
  const lopcymatVes = roundHalfUp2(salarioNormalVes * lopcymatTasa);

  const aportes: AportesPatronales = {
    ivssVes: ivssPatVes,
    ivssUsd: vesAUsd(ivssPatVes, tasa),
    rpeVes: rpePatVes,
    rpeUsd: vesAUsd(rpePatVes, tasa),
    faovVes: faovPatVes,
    faovUsd: vesAUsd(faovPatVes, tasa),
    incesVes: incesPatVes,
    incesUsd: vesAUsd(incesPatVes, tasa),
    pensionesVes,
    pensionesUsd: vesAUsd(pensionesVes, tasa),
    lopcymatVes,
    lopcymatUsd: vesAUsd(lopcymatVes, tasa),
    totalVes: roundHalfUp2(ivssPatVes + rpePatVes + faovPatVes + incesPatVes + pensionesVes + lopcymatVes),
    totalUsd: 0,
  };
  aportes.totalUsd = vesAUsd(aportes.totalVes, tasa);

  const lineas: LineaDeduccion[] = [];
  if (ivssVes > 0) {
    lineas.push({
      codigo: 'IVSS',
      concepto: `IVSS / SSO ${(cfg.ivss_trabajador * 100).toFixed(1)}% sobre salario normal${topeAplicado ? ` (tope ${cfg.ivss_tope_salarios_minimos} SM)` : ''}`,
      usd: ivssUsd,
      ves: ivssVes,
    });
  }
  if (rpeVes > 0) {
    lineas.push({
      codigo: 'RPE',
      concepto: `RPE / paro forzoso ${(cfg.rpe_trabajador * 100).toFixed(1)}%${topeRpeAplicado ? ` (tope ${cfg.rpe_tope_salarios_minimos} SM)` : ''}`,
      usd: rpeUsd,
      ves: rpeVes,
    });
  }
  if (faovVes > 0) {
    lineas.push({
      codigo: 'FAOV',
      concepto: `FAOV / LPH ${(cfg.faov_trabajador * 100).toFixed(1)}%${cfg.faov_base_integral && !cfg.faov_aplica_tope_ivss ? ' sobre salario integral' : ''}`,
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
    semanasPeriodo: semanas,
    topeIvssVes: tope,
    topeAplicado,
    topeRpeVes: topeRpe,
    topeRpeAplicado,
    baseIvssVes,
    baseRpeVes,
    baseFaovVes,
    factorIntegralFaov: factorIntegral,
    regimenAlicuotas: regimen,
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
    incesAplica,
    trabajadoresEntidad: trabajadores,
    basePensionesVes,
    minimoPensionesVes,
    lopcymatTasa,
    incesUtilidadesNota: `INCES ${(cfg.inces_utilidades_trabajador * 100).toFixed(1)}% de utilidades (retención al trabajador): no se aplica en la nómina semanal; solo al pagar utilidades.`,
    lineas,
  };
}
