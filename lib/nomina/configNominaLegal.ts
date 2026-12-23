/**
 * Porcentajes legales de nómina 2026 (Venezuela, construcción).
 *
 * Valores por defecto documentados; **no hardcodear en el cálculo**: pasar
 * `ConfigNominaLegal` leída de `ci_config_nomina_legal` (vigencia_desde) o de
 * la fila GLOBAL de `ci_config_nomina.parametros_legales`.
 *
 * Fuentes (cambiar en BD, no en este archivo, cuando salga Gaceta o CCT nueva):
 * - Hora extra 50%: LOTTT art. 118 (salario normal). Convención: si es mayor, gana.
 * - Bono nocturno 30%: LOTTT art. 117. Convención: si es mayor, gana.
 * - Feriado / descanso trabajado 50% + el día: LOTTT art. 120.
 * - IVSS trabajador 4% (SSO) y tope 5 salarios mínimos: Ley del Seguro Social.
 * - RPE / paro forzoso trabajador 0,5% / patronal 2%, tope 10 salarios mínimos: Ley del Régimen Prestacional de Empleo.
 * - FAOV trabajador 1% / patronal 2% sobre salario integral: Ley del Régimen Prestacional de Vivienda y Hábitat.
 * - IVSS patronal 9/10/11% según riesgo; default 11% (riesgo máximo, confirmado por la empresa).
 * - INCES patronal 2% de la nómina salarial si la entidad tiene 5 o más trabajadores: Ley INCES.
 * - INCES 0,5% de utilidades (retención al trabajador al pagar utilidades): config only.
 * - Contribución especial para las pensiones 9% patronal: Ley de Protección de las Pensiones de Seguridad Social (GO 6.806, 2024).
 * - LOPCYMAT: 0,75% a 10% según clase de riesgo (Resolución INPSASEL 689, GO Ext. 6.789 del 29/12/2023).
 * - Salario mínimo mensual oficial: Decreto vigente (default 130 Bs.).
 */

export const CONFIG_NOMINA_LEGAL_VIGENCIA_2026 = '2026-01-01';

export type ConfigNominaLegal = {
  vigencia_desde: string;
  /** LOTTT art. 118 (fracción, 0.50 = 50%). */
  recargo_hora_extra_lott: number;
  /** Convención Colectiva de la Construcción; se usa max(lott, convenio). */
  recargo_hora_extra_convenio: number;
  /** LOTTT art. 117. */
  recargo_nocturno_lott: number;
  recargo_nocturno_convenio: number;
  /** LOTTT art. 120. */
  recargo_feriado_lott: number;
  recargo_feriado_convenio: number;
  recargo_descanso_trabajado_lott: number;
  recargo_descanso_trabajado_convenio: number;
  horas_jornada_diaria: number;
  /** SSO trabajador. */
  ivss_trabajador: number;
  rpe_trabajador: number;
  faov_trabajador: number;
  /** Tope de base IVSS en salarios mínimos mensuales. */
  ivss_tope_salarios_minimos: number;
  salario_minimo_mensual_ves: number;
  /** Legado (÷4). Ya no se usa para el tope: se usa × 12 ÷ 52 por semana (lunes) del período. */
  semanas_por_mes_tope: number;
  /** FAOV usa tope IVSS si true; default false. */
  faov_aplica_tope_ivss: boolean;
  ivss_patronal: number;
  rpe_patronal: number;
  faov_patronal: number;
  inces_patronal: number;
  /** Retención al trabajador sobre utilidades; no se aplica a la semana ordinaria. */
  inces_utilidades_trabajador: number;

  // ── Migración 433 ──
  /** Tope de base RPE / paro forzoso en salarios mínimos mensuales (10). */
  rpe_tope_salarios_minimos: number;
  /** Semanas del año para llevar el tope mensual a la semana: tope mensual × 12 ÷ 52. */
  semanas_por_anio_tope: number;
  /** FAOV sobre salario integral (normal + alícuotas de utilidades y bono vacacional). */
  faov_base_integral: boolean;
  /** Días de utilidades y bono vacacional para la alícuota (LOTTT / oficina). */
  utilidades_dias_anuales: number;
  bono_vacacional_dias_base: number;
  /** Días de la convención colectiva de la construcción para las alícuotas del obrero. */
  cct_utilidades_dias_anuales: number;
  cct_bono_vacacional_dias_alicuota: number;
  dias_anio_alicuota: number;
  /** Contribución especial para la protección de las pensiones (patronal). */
  pensiones_patronal: number;
  pensiones_aplica: boolean;
  /** Ingreso mínimo integral mensual de referencia (USD). */
  ingreso_minimo_integral_usd: number;
  /** Cestaticket mensual del personal de oficina (USD, pagado en Bs. a tasa BCV). */
  cestaticket_oficina_mensual_usd: number;
  /** Garantiza al personal de oficina el ingreso mínimo integral. */
  oficina_garantiza_ingreso_minimo: boolean;
  /** INCES patronal se causa con este número de trabajadores o más, por entidad empleadora. */
  inces_min_trabajadores: number;
  /** Cotización LOPCYMAT patronal por defecto (fracción). */
  lopcymat_patronal: number;
};

export const CONFIG_NOMINA_LEGAL_2026: ConfigNominaLegal = {
  vigencia_desde: CONFIG_NOMINA_LEGAL_VIGENCIA_2026,
  recargo_hora_extra_lott: 0.5,
  recargo_hora_extra_convenio: 0.5,
  recargo_nocturno_lott: 0.3,
  recargo_nocturno_convenio: 0.3,
  recargo_feriado_lott: 0.5,
  recargo_feriado_convenio: 0.5,
  recargo_descanso_trabajado_lott: 0.5,
  recargo_descanso_trabajado_convenio: 0.5,
  horas_jornada_diaria: 8,
  ivss_trabajador: 0.04,
  rpe_trabajador: 0.005,
  faov_trabajador: 0.01,
  ivss_tope_salarios_minimos: 5,
  salario_minimo_mensual_ves: 130,
  semanas_por_mes_tope: 4,
  faov_aplica_tope_ivss: false,
  ivss_patronal: 0.11,
  rpe_patronal: 0.02,
  faov_patronal: 0.02,
  inces_patronal: 0.02,
  inces_utilidades_trabajador: 0.005,
  rpe_tope_salarios_minimos: 10,
  semanas_por_anio_tope: 52,
  faov_base_integral: true,
  utilidades_dias_anuales: 30,
  bono_vacacional_dias_base: 15,
  cct_utilidades_dias_anuales: 100,
  cct_bono_vacacional_dias_alicuota: 63,
  dias_anio_alicuota: 360,
  pensiones_patronal: 0.09,
  pensiones_aplica: true,
  ingreso_minimo_integral_usd: 240,
  cestaticket_oficina_mensual_usd: 40,
  oficina_garantiza_ingreso_minimo: true,
  inces_min_trabajadores: 5,
  // Construcción de edificios (CIIU 41001/41002), clase IV, grado promedio 93 × 5,375 / 10.000.
  lopcymat_patronal: 0.0499875,
};

export function recargoEfectivo(lott: number, convenio: number): number {
  const a = Number.isFinite(lott) ? lott : 0;
  const b = Number.isFinite(convenio) ? convenio : 0;
  return Math.max(a, b);
}

export function mergeConfigNominaLegal(
  partial?: Partial<ConfigNominaLegal> | null,
): ConfigNominaLegal {
  if (!partial) return { ...CONFIG_NOMINA_LEGAL_2026 };
  return { ...CONFIG_NOMINA_LEGAL_2026, ...partial };
}

/**
 * Número de semanas (lunes) que contiene un período [inicio, fin] (fechas ISO AAAA-MM-DD).
 * Semana ISO de nómina (lunes a domingo) → 1. Un mes con 5 lunes → 5.
 */
export function semanasLunesEnPeriodo(inicioIso: string, finIso: string): number {
  const a = Date.parse(`${inicioIso.slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${finIso.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return 1;
  let n = 0;
  for (let t = a; t <= b; t += 86400000) {
    if (new Date(t).getUTCDay() === 1) n += 1;
  }
  return Math.max(1, n);
}

function factorSemanal(cfg: ConfigNominaLegal, semanas: number): number {
  const anio = Number(cfg.semanas_por_anio_tope) > 0 ? Number(cfg.semanas_por_anio_tope) : 52;
  const s = Number.isFinite(semanas) && semanas > 0 ? semanas : 1;
  return (12 / anio) * s;
}

/** Tope de base IVSS del período en Bs.: SM × tope IVSS × 12 ÷ 52 × semanas (lunes). */
export function topeIvssSemanalVes(cfg: ConfigNominaLegal, semanas = 1): number {
  const sm = Number(cfg.salario_minimo_mensual_ves);
  const n = Number(cfg.ivss_tope_salarios_minimos);
  if (!(sm > 0) || !(n > 0)) return 0;
  return sm * n * factorSemanal(cfg, semanas);
}

/** Tope de base RPE del período en Bs.: SM × tope RPE (10) × 12 ÷ 52 × semanas (lunes). */
export function topeRpeSemanalVes(cfg: ConfigNominaLegal, semanas = 1): number {
  const sm = Number(cfg.salario_minimo_mensual_ves);
  const n = Number(cfg.rpe_tope_salarios_minimos);
  if (!(sm > 0) || !(n > 0)) return 0;
  return sm * n * factorSemanal(cfg, semanas);
}

export type RegimenAlicuotas = 'ley' | 'convencion';

/**
 * Factor del salario integral sobre el salario normal:
 * 1 + días utilidades/360 + días bono vacacional/360.
 * - ley (oficina): 30 + 15 días.
 * - convencion (obrero): 100 + 63 días.
 */
export function factorSalarioIntegral(cfg: ConfigNominaLegal, regimen: RegimenAlicuotas): number {
  const anio = Number(cfg.dias_anio_alicuota) > 0 ? Number(cfg.dias_anio_alicuota) : 360;
  const util = regimen === 'convencion' ? Number(cfg.cct_utilidades_dias_anuales) : Number(cfg.utilidades_dias_anuales);
  const bono =
    regimen === 'convencion' ? Number(cfg.cct_bono_vacacional_dias_alicuota) : Number(cfg.bono_vacacional_dias_base);
  return 1 + (Math.max(0, util) + Math.max(0, bono)) / anio;
}

export function configDesdeFilaDb(row: Record<string, unknown> | null | undefined): ConfigNominaLegal {
  if (!row) return { ...CONFIG_NOMINA_LEGAL_2026 };
  const num = (k: string, fallback: number) => {
    const v = row[k];
    if (v === null || v === undefined || v === '') return fallback;
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  };
  const bool = (k: string, fallback: boolean) => (typeof row[k] === 'boolean' ? (row[k] as boolean) : fallback);
  const d = CONFIG_NOMINA_LEGAL_2026;
  return {
    vigencia_desde: String(row.vigencia_desde ?? d.vigencia_desde).slice(0, 10),
    recargo_hora_extra_lott: num('recargo_hora_extra_lott', d.recargo_hora_extra_lott),
    recargo_hora_extra_convenio: num('recargo_hora_extra_convenio', d.recargo_hora_extra_convenio),
    recargo_nocturno_lott: num('recargo_nocturno_lott', d.recargo_nocturno_lott),
    recargo_nocturno_convenio: num('recargo_nocturno_convenio', d.recargo_nocturno_convenio),
    recargo_feriado_lott: num('recargo_feriado_lott', d.recargo_feriado_lott),
    recargo_feriado_convenio: num('recargo_feriado_convenio', d.recargo_feriado_convenio),
    recargo_descanso_trabajado_lott: num(
      'recargo_descanso_trabajado_lott',
      d.recargo_descanso_trabajado_lott,
    ),
    recargo_descanso_trabajado_convenio: num(
      'recargo_descanso_trabajado_convenio',
      d.recargo_descanso_trabajado_convenio,
    ),
    horas_jornada_diaria: num('horas_jornada_diaria', d.horas_jornada_diaria),
    ivss_trabajador: num('ivss_trabajador', d.ivss_trabajador),
    rpe_trabajador: num('rpe_trabajador', d.rpe_trabajador),
    faov_trabajador: num('faov_trabajador', d.faov_trabajador),
    ivss_tope_salarios_minimos: num('ivss_tope_salarios_minimos', d.ivss_tope_salarios_minimos),
    salario_minimo_mensual_ves: num('salario_minimo_mensual_ves', d.salario_minimo_mensual_ves),
    semanas_por_mes_tope: num('semanas_por_mes_tope', d.semanas_por_mes_tope),
    faov_aplica_tope_ivss: row.faov_aplica_tope_ivss === true,
    ivss_patronal: num('ivss_patronal', d.ivss_patronal),
    rpe_patronal: num('rpe_patronal', d.rpe_patronal),
    faov_patronal: num('faov_patronal', d.faov_patronal),
    inces_patronal: num('inces_patronal', d.inces_patronal),
    inces_utilidades_trabajador: num('inces_utilidades_trabajador', d.inces_utilidades_trabajador),
    rpe_tope_salarios_minimos: num('rpe_tope_salarios_minimos', d.rpe_tope_salarios_minimos),
    semanas_por_anio_tope: num('semanas_por_anio_tope', d.semanas_por_anio_tope),
    faov_base_integral: bool('faov_base_integral', d.faov_base_integral),
    utilidades_dias_anuales: num('utilidades_dias_anuales', d.utilidades_dias_anuales),
    bono_vacacional_dias_base: num('bono_vacacional_dias_base', d.bono_vacacional_dias_base),
    cct_utilidades_dias_anuales: num('cct_utilidades_dias_anuales', d.cct_utilidades_dias_anuales),
    cct_bono_vacacional_dias_alicuota: num(
      'cct_bono_vacacional_dias_alicuota',
      d.cct_bono_vacacional_dias_alicuota,
    ),
    dias_anio_alicuota: num('dias_anio_alicuota', d.dias_anio_alicuota),
    pensiones_patronal: num('pensiones_patronal', d.pensiones_patronal),
    pensiones_aplica: bool('pensiones_aplica', d.pensiones_aplica),
    ingreso_minimo_integral_usd: num('ingreso_minimo_integral_usd', d.ingreso_minimo_integral_usd),
    cestaticket_oficina_mensual_usd: num('cestaticket_oficina_mensual_usd', d.cestaticket_oficina_mensual_usd),
    oficina_garantiza_ingreso_minimo: bool(
      'oficina_garantiza_ingreso_minimo',
      d.oficina_garantiza_ingreso_minimo,
    ),
    inces_min_trabajadores: num('inces_min_trabajadores', d.inces_min_trabajadores),
    lopcymat_patronal: num('lopcymat_patronal', d.lopcymat_patronal),
  };
}
