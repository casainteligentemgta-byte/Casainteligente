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
 * - RPE / paro forzoso trabajador 0,5% / patronal 2%: Ley del Régimen Prestacional de Empleo.
 * - FAOV trabajador 1% / patronal 2%: Ley del Régimen Prestacional de Vivienda y Hábitat.
 * - IVSS patronal 9/10/11% según riesgo; default 11% construcción (clase máxima).
 * - INCES patronal 2% de la nómina salarial: Ley INCES.
 * - INCES 0,5% de utilidades (retención al trabajador al pagar utilidades): config only.
 * - Salario mínimo mensual oficial: Decreto vigente (default 130 Bs. al armar 2026;
 *   el tope IVSS casi siempre aplica en construcción). Actualizar en ci_config_nomina_legal.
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
  /** Tope de base IVSS/RPE en salarios mínimos mensuales. */
  ivss_tope_salarios_minimos: number;
  salario_minimo_mensual_ves: number;
  /** Semanas por mes para prorratear el tope mensual a la semana (4). */
  semanas_por_mes_tope: number;
  /** FAOV usa tope IVSS si true; default false (sobre salario normal sin tope). */
  faov_aplica_tope_ivss: boolean;
  ivss_patronal: number;
  rpe_patronal: number;
  faov_patronal: number;
  inces_patronal: number;
  /** Retención al trabajador sobre utilidades; no se aplica a la semana ordinaria. */
  inces_utilidades_trabajador: number;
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

/** Tope semanal de base IVSS/RPE en Bs. */
export function topeIvssSemanalVes(cfg: ConfigNominaLegal): number {
  const sm = Number(cfg.salario_minimo_mensual_ves);
  const n = Number(cfg.ivss_tope_salarios_minimos);
  const sem = Number(cfg.semanas_por_mes_tope);
  if (!(sm > 0) || !(n > 0) || !(sem > 0)) return 0;
  return (sm * n) / sem;
}

export function configDesdeFilaDb(row: Record<string, unknown> | null | undefined): ConfigNominaLegal {
  if (!row) return { ...CONFIG_NOMINA_LEGAL_2026 };
  const num = (k: string, fallback: number) => {
    const v = Number(row[k]);
    return Number.isFinite(v) ? v : fallback;
  };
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
  };
}
