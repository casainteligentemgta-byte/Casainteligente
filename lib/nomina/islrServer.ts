import type { SupabaseClient } from '@supabase/supabase-js';
import {
  type AriTrabajador,
  type ParametrosIslr,
  PARAMETROS_ISLR_DEFECTO,
  parametrosIslrDesdeFila,
  porcentajeAplicable,
} from '@/lib/nomina/islr';

export type AriFila = AriTrabajador & {
  id?: string;
  empleado_id: string;
  anio: number;
  porcentaje_retencion: number | null;
  porcentaje_manual: boolean;
  fecha_presentacion: string | null;
  notas: string | null;
  detalle: Record<string, unknown>;
};

export function ariDesdeFila(row: Record<string, unknown>): AriFila {
  const n = (v: unknown) => (v == null || v === '' ? null : Number(v));
  return {
    id: row.id ? String(row.id) : undefined,
    empleado_id: String(row.empleado_id ?? ''),
    anio: Number(row.anio) || new Date().getFullYear(),
    remuneracion_anual_estimada_ves: n(row.remuneracion_anual_estimada_ves),
    tipo_desgravamen: row.tipo_desgravamen === 'detallado' ? 'detallado' : 'unica',
    desgravamen_detallado_ves: n(row.desgravamen_detallado_ves),
    cargas_familiares: Number(row.cargas_familiares) || 0,
    porcentaje_retencion: n(row.porcentaje_retencion),
    porcentaje_manual: row.porcentaje_manual === true,
    fecha_presentacion: row.fecha_presentacion ? String(row.fecha_presentacion).slice(0, 10) : null,
    notas: row.notas ? String(row.notas) : null,
    detalle: row.detalle && typeof row.detalle === 'object' ? (row.detalle as Record<string, unknown>) : {},
  };
}

/** Parámetros ISLR vigentes a la fecha. Si falta la tabla, valores por defecto sin UT. */
export async function cargarParametrosIslr(db: SupabaseClient, fechaIso?: string | null): Promise<ParametrosIslr> {
  const fecha = (fechaIso ?? new Date().toISOString()).slice(0, 10);
  try {
    const { data, error } = await db
      .from('rrhh_islr_parametros')
      .select('*')
      .lte('vigente_desde', fecha)
      .order('vigente_desde', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error || !data) return { ...PARAMETROS_ISLR_DEFECTO };
    return parametrosIslrDesdeFila(data as Record<string, unknown>);
  } catch {
    return { ...PARAMETROS_ISLR_DEFECTO };
  }
}

export async function listarParametrosIslr(db: SupabaseClient): Promise<Array<ParametrosIslr & { id: string; notas: string | null }>> {
  try {
    const { data, error } = await db.from('rrhh_islr_parametros').select('*').order('vigente_desde', { ascending: false });
    if (error || !data) return [];
    return (data as Array<Record<string, unknown>>).map((r) => ({
      ...parametrosIslrDesdeFila(r),
      id: String(r.id),
      notas: r.notas ? String(r.notas) : null,
    }));
  } catch {
    return [];
  }
}

/**
 * Porcentaje de retención ISLR por trabajador para pagos del año indicado.
 * Si no hay AR-I del año, usa el del año anterior (el AR-I se presenta en enero con datos del año previo).
 * Sin UT definida o sin AR-I → no aparece (0).
 */
export async function cargarPorcentajesIslr(
  db: SupabaseClient,
  empleadoIds: string[],
  fechaPagoIso?: string | null,
): Promise<Record<string, number>> {
  const ids = Array.from(new Set(empleadoIds.filter(Boolean)));
  if (!ids.length) return {};
  const fecha = (fechaPagoIso ?? new Date().toISOString()).slice(0, 10);
  const anio = Number(fecha.slice(0, 4));
  const params = await cargarParametrosIslr(db, fecha);
  if (!(Number(params.unidad_tributaria_ves) > 0)) return {};
  try {
    const { data, error } = await db
      .from('rrhh_islr_ari_trabajador')
      .select('*')
      .in('empleado_id', ids)
      .in('anio', [anio, anio - 1]);
    if (error || !data) return {};
    const porEmp = new Map<string, AriFila>();
    for (const r of (data as Array<Record<string, unknown>>).map(ariDesdeFila)) {
      const prev = porEmp.get(r.empleado_id);
      if (!prev || (prev.anio !== anio && r.anio === anio)) porEmp.set(r.empleado_id, r);
    }
    const out: Record<string, number> = {};
    for (const [id, ari] of Array.from(porEmp.entries())) {
      const pct = porcentajeAplicable(ari, params);
      if (pct > 0) out[id] = pct;
    }
    return out;
  } catch {
    return {};
  }
}
