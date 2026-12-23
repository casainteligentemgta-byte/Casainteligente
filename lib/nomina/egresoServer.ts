import type { SupabaseClient } from '@supabase/supabase-js';
import { calcularParaTrabajador, cargarContextoTrabajador } from '@/lib/nomina/liquidacionServer';
import {
  calcularLiquidacionFinal,
  type MotivoEgreso,
  type ResultadoLiquidacionFinal,
} from '@/lib/nomina/liquidacionFinalEtapa6';

export const HINT_MIGRACION_430 =
  'Falta la migración 430 (egresos y liquidación final). Se aplica sola al fusionar en main.';

export type EgresoFila = {
  id: string;
  empleado_id: string;
  entidad_id: string | null;
  proyecto_id: string | null;
  fecha_ingreso: string | null;
  fecha_egreso: string;
  motivo: MotivoEgreso;
  notas: string | null;
  estatus_previo: string | null;
  estado: 'registrado' | 'liquidado' | 'anulado';
  liquidacion_id: string | null;
  created_at: string;
};

export function esFaltaMigracion430(msg: string | null | undefined): boolean {
  return Boolean(msg && /(rrhh_egresos|rrhh_tabulador_niveles|tipo|resumen_final|does not exist|schema cache|42703|42P01)/i.test(msg));
}

function sumarDiasIso(iso: string, dias: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! + dias)).toISOString().slice(0, 10);
}
function diffDiasIncl(a: string, b: string): number {
  const [y1, m1, d1] = a.split('-').map(Number);
  const [y2, m2, d2] = b.split('-').map(Number);
  return Math.round((Date.UTC(y2!, m2! - 1, d2!) - Date.UTC(y1!, m1! - 1, d1!)) / 86400000) + 1;
}

/**
 * Días de salario pendientes: días calendario desde el día siguiente al fin del último
 * período de nómina pagado del trabajador hasta la fecha de egreso. Sin nómina pagada,
 * desde el ingreso (RRHH puede corregirlo a mano).
 */
export async function diasSalarioPendientes(
  db: SupabaseClient,
  empleadoId: string,
  fechaIngreso: string | null,
  fechaEgreso: string,
): Promise<{ dias: number; desde: string | null; origen: string }> {
  const { data: items } = await db
    .from('ci_nomina_obra_items')
    .select('periodo_id, tipo')
    .eq('empleado_id', empleadoId)
    .eq('tipo', 'semanal');
  const periodoIds = Array.from(new Set(((items ?? []) as Array<{ periodo_id: string }>).map((i) => i.periodo_id)));
  let ultimoFin: string | null = null;
  if (periodoIds.length > 0) {
    const { data: per } = await db
      .from('ci_nomina_obra_periodos')
      .select('semana_fin, estado')
      .in('id', periodoIds)
      .eq('estado', 'pagado')
      .lte('semana_fin', fechaEgreso)
      .order('semana_fin', { ascending: false })
      .limit(1);
    ultimoFin = ((per ?? []) as Array<{ semana_fin: string }>)[0]?.semana_fin ?? null;
  }
  const desde = ultimoFin ? sumarDiasIso(String(ultimoFin).slice(0, 10), 1) : fechaIngreso;
  if (!desde) return { dias: 0, desde: null, origen: 'sin fecha de ingreso ni nómina pagada' };
  const dias = desde > fechaEgreso ? 0 : diffDiasIncl(desde, fechaEgreso);
  return {
    dias,
    desde,
    origen: ultimoFin ? `desde el día siguiente al último período pagado (${String(ultimoFin).slice(0, 10)})` : 'desde el ingreso (sin nómina pagada registrada)',
  };
}

/** Adelantos de prestaciones firmados por el trabajador (USD). */
export async function adelantosPrestacionesUsd(db: SupabaseClient, empleadoId: string): Promise<number> {
  const { data } = await db.from('ci_nomina_obra_adelantos').select('monto_usd').eq('empleado_id', empleadoId);
  return ((data ?? []) as Array<{ monto_usd: number | null }>).reduce((a, r) => a + (Number(r.monto_usd) || 0), 0);
}

async function art92EnPaquete(db: SupabaseClient, fecha: string): Promise<boolean> {
  const { data } = await db
    .from('ci_config_nomina_legal')
    .select('*')
    .lte('vigencia_desde', fecha)
    .order('vigencia_desde', { ascending: false })
    .limit(1)
    .maybeSingle();
  const v = (data as Record<string, unknown> | null)?.indemnizacion_art92_en_paquete;
  // Por defecto aplica (paquete doble en despido injustificado); solo false la apaga.
  return v == null ? true : Boolean(v);
}

export type SolicitudFinal = {
  salario_diario_usd?: number | null;
  dias_pendientes?: number | null;
  tasa_bcv?: number | null;
  modalidad?: 'ley' | 'paquete' | 'convencion' | null;
  prorrateo_ultimo_mes?: boolean | null;
  anticipos_usd?: number | null;
  prestamos_usd?: number | null;
  indemnizacion_manual_usd?: number | null;
  otros_usd?: number | null;
  otros_concepto?: string | null;
  vacaciones_disfrutadas_dias?: number | null;
  septima_semanas_pagadas?: number | null;
  septima_semanas_manual?: number | null;
  septima_manual_usd?: number | null;
};

export async function calcularFinalParaEgreso(db: SupabaseClient, egreso: EgresoFila, s: SolicitudFinal) {
  const ctx = await cargarContextoTrabajador(db, egreso.empleado_id);
  if (!ctx) throw new Error('Trabajador no encontrado');
  const fechaIngreso = egreso.fecha_ingreso ?? ctx.fechaIngresoSugerida;
  if (!fechaIngreso) throw new Error('Falta la fecha de ingreso del trabajador (cárgala en su ficha de liquidación).');
  const fechaEgreso = String(egreso.fecha_egreso).slice(0, 10);

  const salario =
    s.salario_diario_usd != null && Number(s.salario_diario_usd) > 0
      ? Number(s.salario_diario_usd)
      : ctx.salarioDiarioSugeridoUsd ?? 0;
  if (!(salario > 0)) {
    throw new Error('No hay salario diario: indica el salario o asigna el cargo del tabulador al trabajador.');
  }

  const pend = await diasSalarioPendientes(db, egreso.empleado_id, fechaIngreso, fechaEgreso);
  const diasPendientes =
    s.dias_pendientes != null && Number.isFinite(Number(s.dias_pendientes)) ? Math.max(0, Number(s.dias_pendientes)) : pend.dias;

  const fichaAnticipos = Number(ctx.ficha?.anticipos_usd) || 0;
  const adelantos = await adelantosPrestacionesUsd(db, egreso.empleado_id);
  const anticipos = s.anticipos_usd != null ? Math.max(0, Number(s.anticipos_usd) || 0) : fichaAnticipos + adelantos;

  const c = await calcularParaTrabajador(db, egreso.empleado_id, {
    entidad_id: egreso.entidad_id ?? undefined,
    modalidad: s.modalidad ?? null,
    prorrateo_ultimo_mes: s.prorrateo_ultimo_mes ?? null,
    fecha_inicio: fechaIngreso,
    fecha_fin: fechaEgreso,
    salario_diario_usd: salario,
    tasa_bcv: s.tasa_bcv ?? null,
    anticipos_usd: anticipos,
    vacaciones_disfrutadas_dias: s.vacaciones_disfrutadas_dias ?? null,
  });

  const final: ResultadoLiquidacionFinal = calcularLiquidacionFinal({
    motivo: egreso.motivo,
    fechaEgreso,
    diasPendientes,
    salarioDiarioUsd: salario,
    tasaBcv: c.resultado.tasaBcv,
    beneficios: c.resultado,
    comparacion: c.comparacion,
    indemnizacionArt92EnPaquete: await art92EnPaquete(db, fechaEgreso),
    indemnizacionManualUsd: s.indemnizacion_manual_usd ?? null,
    prestamosUsd: s.prestamos_usd ?? null,
    otrosUsd: s.otros_usd ?? null,
    otrosConcepto: s.otros_concepto ?? null,
    septimaSemanasPagadas: s.septima_semanas_pagadas ?? null,
    septimaSemanasManual: s.septima_semanas_manual ?? null,
    septimaManualUsd: s.septima_manual_usd ?? null,
    // Clase para el monto fijo de la Cl. SÉPTIMA: igual que la nómina semanal (cargo del trabajador).
    cargoCodigo: ctx.trabajador.cargo_codigo ?? null,
    cargoNombre: ctx.trabajador.cargo_nombre ?? null,
  });

  return {
    contexto: ctx,
    fechaIngreso,
    fechaEgreso,
    salarioDiarioUsd: salario,
    origenSalario:
      s.salario_diario_usd != null && Number(s.salario_diario_usd) > 0 ? 'manual' : ctx.origenSalarioSugerido,
    pendientes: { ...pend, diasUsados: diasPendientes, manual: s.dias_pendientes != null },
    anticipos: { usados: anticipos, ficha: fichaAnticipos, adelantosPrestaciones: adelantos },
    etapa5: c,
    final,
  };
}
