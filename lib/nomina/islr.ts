/**
 * Retención de ISLR sobre sueldos y salarios (Venezuela).
 *
 * Formulario AR-I (estimado) del trabajador:
 *   enriquecimiento neto = remuneración anual estimada − desgravamen (único 774 UT o detallado)
 *   impuesto = enriquecimiento neto × % del tramo de la tarifa N° 1 − sustraendo
 *   impuesto después de rebajas = impuesto − rebaja personal (10 UT) − rebaja por carga familiar (10 UT c/u)
 *   % de retención = impuesto después de rebajas ÷ remuneración anual estimada × 100
 * Si la remuneración anual estimada no supera el mínimo (1.000 UT), no hay retención.
 * En cada pago: retención = % × remuneración salarial pagada (el cestaticket no es salario).
 * Sin valor de la unidad tributaria definido no se calcula ni se retiene nada.
 */
import { roundHalfUp2 } from '@/lib/nomina/redondeoBcv';

export type TramoTarifa1 = {
  /** Límite superior del tramo en UT; null = sin límite. */
  hasta_ut: number | null;
  /** Porcentaje del tramo (6 = 6 %). */
  porcentaje: number;
  sustraendo_ut: number;
};

export const TARIFA_1_DEFECTO: TramoTarifa1[] = [
  { hasta_ut: 1000, porcentaje: 6, sustraendo_ut: 0 },
  { hasta_ut: 1500, porcentaje: 9, sustraendo_ut: 30 },
  { hasta_ut: 2000, porcentaje: 12, sustraendo_ut: 75 },
  { hasta_ut: 2500, porcentaje: 16, sustraendo_ut: 155 },
  { hasta_ut: 3000, porcentaje: 20, sustraendo_ut: 255 },
  { hasta_ut: 4000, porcentaje: 24, sustraendo_ut: 375 },
  { hasta_ut: 6000, porcentaje: 29, sustraendo_ut: 575 },
  { hasta_ut: null, porcentaje: 34, sustraendo_ut: 875 },
];

export type ModoUnidadTributaria = 'fijo' | 'tasa_bcv_moneda_mayor';

export const AVISO_REFORMA_UT =
  'La reforma del Código Orgánico Tributario aprobada el 21/12/2026 está pendiente de publicación en la Gaceta Oficial y se espera que rija desde el 31/12/2026. Podría cambiar la unidad tributaria: con ella, la UT sería la tasa BCV de la moneda de mayor valor (hoy el euro) hasta 2028. Cuando se publique, agrega una nueva vigencia aquí.';

export type ParametrosIslr = {
  vigente_desde: string;
  /** Valor efectivo de la UT en Bs. (ya resuelto según el modo). */
  unidad_tributaria_ves: number | null;
  ut_modo: ModoUnidadTributaria;
  /** UT fija en Bs., tal como se guardó. */
  ut_fija_ves: number | null;
  /** Tasa BCV de la moneda de mayor valor (euro), escrita a mano. */
  ut_tasa_bcv_moneda_mayor_ves: number | null;
  tarifa: TramoTarifa1[];
  deduccion_unica_ut: number;
  rebaja_personal_ut: number;
  rebaja_carga_familiar_ut: number;
  minimo_estimado_ut: number;
};

export const PARAMETROS_ISLR_DEFECTO: ParametrosIslr = {
  vigente_desde: '2025-06-02',
  unidad_tributaria_ves: 43,
  ut_modo: 'fijo',
  ut_fija_ves: 43,
  ut_tasa_bcv_moneda_mayor_ves: null,
  tarifa: TARIFA_1_DEFECTO,
  deduccion_unica_ut: 774,
  rebaja_personal_ut: 10,
  rebaja_carga_familiar_ut: 10,
  minimo_estimado_ut: 1000,
};

export function tarifaDesdeJson(v: unknown): TramoTarifa1[] {
  let arr: unknown = v;
  if (typeof v === 'string') {
    try {
      arr = JSON.parse(v);
    } catch {
      return TARIFA_1_DEFECTO;
    }
  }
  if (!Array.isArray(arr) || arr.length === 0) return TARIFA_1_DEFECTO;
  const out: TramoTarifa1[] = [];
  for (const t of arr) {
    const o = (t ?? {}) as Record<string, unknown>;
    const pct = Number(o.porcentaje);
    const sus = Number(o.sustraendo_ut ?? 0);
    if (!Number.isFinite(pct) || pct < 0) continue;
    const hasta = o.hasta_ut == null || o.hasta_ut === '' ? null : Number(o.hasta_ut);
    out.push({ hasta_ut: hasta != null && Number.isFinite(hasta) ? hasta : null, porcentaje: pct, sustraendo_ut: Number.isFinite(sus) ? sus : 0 });
  }
  return out.length ? out : TARIFA_1_DEFECTO;
}

export function parametrosIslrDesdeFila(row: Record<string, unknown> | null | undefined): ParametrosIslr {
  const d = PARAMETROS_ISLR_DEFECTO;
  if (!row) return { ...d, tarifa: [...d.tarifa] };
  const num = (k: string, fb: number) => {
    const n = Number(row[k]);
    return row[k] != null && row[k] !== '' && Number.isFinite(n) ? n : fb;
  };
  const pos = (v: unknown) => {
    const n = v == null || v === '' ? null : Number(v);
    return n != null && Number.isFinite(n) && n > 0 ? n : null;
  };
  const modo: ModoUnidadTributaria = row.ut_modo === 'tasa_bcv_moneda_mayor' ? 'tasa_bcv_moneda_mayor' : 'fijo';
  const fija = pos(row.unidad_tributaria_ves);
  const tasaMayor = pos(row.ut_tasa_bcv_moneda_mayor_ves);
  const ut = modo === 'tasa_bcv_moneda_mayor' ? tasaMayor : fija;
  return {
    vigente_desde: String(row.vigente_desde ?? d.vigente_desde).slice(0, 10),
    unidad_tributaria_ves: ut,
    ut_modo: modo,
    ut_fija_ves: fija,
    ut_tasa_bcv_moneda_mayor_ves: tasaMayor,
    tarifa: tarifaDesdeJson(row.tarifa),
    deduccion_unica_ut: num('deduccion_unica_ut', d.deduccion_unica_ut),
    rebaja_personal_ut: num('rebaja_personal_ut', d.rebaja_personal_ut),
    rebaja_carga_familiar_ut: num('rebaja_carga_familiar_ut', d.rebaja_carga_familiar_ut),
    minimo_estimado_ut: num('minimo_estimado_ut', d.minimo_estimado_ut),
  };
}

export type AriTrabajador = {
  remuneracion_anual_estimada_ves: number | null;
  tipo_desgravamen: 'unica' | 'detallado';
  desgravamen_detallado_ves: number | null;
  cargas_familiares: number;
  porcentaje_retencion?: number | null;
  porcentaje_manual?: boolean;
};

export type ResultadoAri = {
  ok: boolean;
  motivo?: string;
  remuneracionUt: number;
  desgravamenVes: number;
  enriquecimientoNetoVes: number;
  enriquecimientoNetoUt: number;
  tramo: TramoTarifa1 | null;
  impuestoUt: number;
  rebajasUt: number;
  impuestoDespuesRebajasUt: number;
  impuestoDespuesRebajasVes: number;
  /** Porcentaje de retención (ej. 3.25 = 3,25 %). */
  porcentaje: number;
};

export function calcularPorcentajeAri(ari: AriTrabajador, p: ParametrosIslr): ResultadoAri {
  const vacio: ResultadoAri = {
    ok: false,
    remuneracionUt: 0,
    desgravamenVes: 0,
    enriquecimientoNetoVes: 0,
    enriquecimientoNetoUt: 0,
    tramo: null,
    impuestoUt: 0,
    rebajasUt: 0,
    impuestoDespuesRebajasUt: 0,
    impuestoDespuesRebajasVes: 0,
    porcentaje: 0,
  };
  const ut = Number(p.unidad_tributaria_ves);
  if (!(ut > 0)) return { ...vacio, motivo: 'Falta indicar el valor de la unidad tributaria.' };
  const rem = Number(ari.remuneracion_anual_estimada_ves);
  if (!(rem > 0)) return { ...vacio, motivo: 'Falta la remuneración anual estimada.' };
  const remuneracionUt = rem / ut;
  const desgravamenVes =
    ari.tipo_desgravamen === 'detallado'
      ? Math.max(0, Number(ari.desgravamen_detallado_ves) || 0)
      : p.deduccion_unica_ut * ut;
  const enriquecimientoNetoVes = Math.max(0, rem - desgravamenVes);
  const enriquecimientoNetoUt = enriquecimientoNetoVes / ut;
  if (remuneracionUt <= p.minimo_estimado_ut || enriquecimientoNetoUt <= 0) {
    return { ...vacio, ok: true, remuneracionUt, desgravamenVes, motivo: 'No supera el mínimo para retener.' };
  }
  const tramo =
    p.tarifa.find((t) => t.hasta_ut == null || enriquecimientoNetoUt <= t.hasta_ut) ?? p.tarifa[p.tarifa.length - 1] ?? null;
  const impuestoUt = tramo ? Math.max(0, (enriquecimientoNetoUt * tramo.porcentaje) / 100 - tramo.sustraendo_ut) : 0;
  const cargas = Math.max(0, Math.floor(Number(ari.cargas_familiares) || 0));
  const rebajasUt = p.rebaja_personal_ut + cargas * p.rebaja_carga_familiar_ut;
  const impuestoDespuesRebajasUt = Math.max(0, impuestoUt - rebajasUt);
  const impuestoDespuesRebajasVes = impuestoDespuesRebajasUt * ut;
  const porcentaje = Math.round((impuestoDespuesRebajasVes / rem) * 100 * 10000) / 10000;
  return {
    ok: true,
    remuneracionUt,
    desgravamenVes,
    enriquecimientoNetoVes,
    enriquecimientoNetoUt,
    tramo,
    impuestoUt,
    rebajasUt,
    impuestoDespuesRebajasUt,
    impuestoDespuesRebajasVes,
    porcentaje,
  };
}

/** Porcentaje que aplica la nómina: el manual si RRHH lo fijó; si no, el calculado. */
export function porcentajeAplicable(ari: (AriTrabajador & { porcentaje_retencion?: number | null }) | null, p: ParametrosIslr): number {
  if (!ari) return 0;
  if (ari.porcentaje_manual && ari.porcentaje_retencion != null && Number.isFinite(Number(ari.porcentaje_retencion))) {
    return Math.max(0, Number(ari.porcentaje_retencion));
  }
  return calcularPorcentajeAri(ari, p).porcentaje;
}

/** Retención del período sobre la remuneración salarial pagada. */
export function retencionIslrPeriodo(baseSalarialVes: number, porcentaje: number): number {
  const b = Math.max(0, Number(baseSalarialVes) || 0);
  const pct = Math.max(0, Number(porcentaje) || 0);
  return roundHalfUp2((b * pct) / 100);
}
