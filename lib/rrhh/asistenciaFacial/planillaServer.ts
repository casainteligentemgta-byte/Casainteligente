import type { SupabaseClient } from '@supabase/supabase-js';
import { domingoDeSemanaIso, lunesDeSemanaIso } from '@/lib/nomina/semanaIsoNomina';
import { fechasDeSemanaIso } from '@/lib/rrhh/asistencia/resumenSemanal';
import {
  calcularDia,
  resumirSemanaMotor,
  type EstadoDia,
  type MarcajeMotor,
  type ResultadoDia,
} from '@/lib/rrhh/asistenciaFacial/motorHoras';
import { cargarConfigObra, feriadosActivos, trabajadoresDelSitio, type TrabajadorSitio } from '@/lib/rrhh/asistenciaFacial/server';
import { sumarDias } from '@/lib/rrhh/asistenciaFacial/tiempo';

export type PlanillaRow = {
  id: string;
  proyecto_id: string;
  obra_id: string | null;
  semana_inicio: string;
  estado: 'borrador' | 'aprobada';
  aprobada_at: string | null;
};

export type CeldaPlanilla = ResultadoDia & { editado: boolean; nota: string | null };

export async function obtenerOCrearPlanilla(
  db: SupabaseClient,
  proyectoId: string,
  obraId: string | null,
  semana: string,
): Promise<{ planilla: PlanillaRow | null; error?: { message: string } }> {
  const lunes = lunesDeSemanaIso(semana);
  const ex = await db
    .from('rrhh_asistencia_planillas')
    .select('id,proyecto_id,obra_id,semana_inicio,estado,aprobada_at')
    .eq('proyecto_id', proyectoId)
    .eq('semana_inicio', lunes)
    .maybeSingle();
  if (ex.error) return { planilla: null, error: ex.error };
  if (ex.data) return { planilla: ex.data as PlanillaRow };
  const ins = await db
    .from('rrhh_asistencia_planillas')
    .insert({ proyecto_id: proyectoId, obra_id: obraId, semana_inicio: lunes })
    .select('id,proyecto_id,obra_id,semana_inicio,estado,aprobada_at')
    .maybeSingle();
  if (ins.error) {
    const otra = await db
      .from('rrhh_asistencia_planillas')
      .select('id,proyecto_id,obra_id,semana_inicio,estado,aprobada_at')
      .eq('proyecto_id', proyectoId)
      .eq('semana_inicio', lunes)
      .maybeSingle();
    if (otra.data) return { planilla: otra.data as PlanillaRow };
    return { planilla: null, error: ins.error };
  }
  return { planilla: ins.data as PlanillaRow };
}

export async function marcajesSemana(db: SupabaseClient, proyectoId: string, lunes: string) {
  const domingo = domingoDeSemanaIso(lunes);
  const { data, error } = await db
    .from('rrhh_asistencia_marcajes')
    .select('id,empleado_id,tipo,marcado_en,fecha_local,metodo,revision_estado,anulado,confianza,requiere_revision,foto_path,motivo_revision')
    .eq('proyecto_id', proyectoId)
    .gte('fecha_local', lunes)
    .lte('fecha_local', domingo)
    .order('marcado_en', { ascending: true })
    .limit(20000);
  return { data: (data ?? []) as Array<Record<string, unknown>>, error };
}

/** Estados manuales previos (permiso/reposo/presente cargado por RRHH) en la asistencia diaria. */
async function estadosManuales(db: SupabaseClient, proyectoId: string, lunes: string) {
  const domingo = domingoDeSemanaIso(lunes);
  const { data } = await db
    .from('rrhh_asistencias_diarias')
    .select('empleado_id,fecha,estado,origen')
    .eq('proyecto_id', proyectoId)
    .gte('fecha', lunes)
    .lte('fecha', domingo);
  const m = new Map<string, EstadoDia>();
  for (const r of (data ?? []) as Array<{ empleado_id: string; fecha: string; estado: string; origen: string }>) {
    if (r.origen === 'facial' || r.origen === 'planilla') continue;
    m.set(`${r.empleado_id}|${String(r.fecha).slice(0, 10)}`, r.estado as EstadoDia);
  }
  return m;
}

export async function construirPlanilla(db: SupabaseClient, planilla: PlanillaRow) {
  const lunes = String(planilla.semana_inicio).slice(0, 10);
  const fechas = fechasDeSemanaIso(lunes);
  const trabajadores = await trabajadoresDelSitio(db, planilla.proyecto_id);
  const feriados = await feriadosActivos(db);
  const ferSet = new Set(feriados.keys());
  const config = await cargarConfigObra(db, planilla.proyecto_id);

  const guardadas = await db
    .from('rrhh_asistencia_planilla_dias')
    .select('*')
    .eq('planilla_id', planilla.id);
  if (guardadas.error) return { error: guardadas.error };
  const porClave = new Map<string, Record<string, unknown>>();
  for (const g of (guardadas.data ?? []) as Array<Record<string, unknown>>) {
    porClave.set(`${g.empleado_id}|${String(g.fecha).slice(0, 10)}`, g);
  }

  const aprobada = planilla.estado === 'aprobada';
  const marc = aprobada ? { data: [] as Array<Record<string, unknown>>, error: null } : await marcajesSemana(db, planilla.proyecto_id, lunes);
  if (marc.error) return { error: marc.error };
  const marcajes = marc.data as unknown as MarcajeMotor[];
  const manuales = aprobada ? new Map<string, EstadoDia>() : await estadosManuales(db, planilla.proyecto_id, lunes);

  const hoy = new Date(Date.now() - 240 * 60_000).toISOString().slice(0, 10);

  const filas = trabajadores.map((t: TrabajadorSitio) => {
    const dias: CeldaPlanilla[] = fechas.map((fecha) => {
      const g = porClave.get(`${t.id}|${fecha}`);
      if (g && (aprobada || g.editado)) {
        const tipo = String(g.tipo_dia) as ResultadoDia['tipo_dia'];
        const estado = String(g.estado) as EstadoDia;
        return {
          empleado_id: t.id,
          fecha,
          tipo_dia: tipo,
          estado,
          primera_entrada: (g.primera_entrada as string | null) ?? null,
          ultima_salida: (g.ultima_salida as string | null) ?? null,
          horas_trabajadas: Number(g.horas_trabajadas) || 0,
          horas_normales: Number(g.horas_normales) || 0,
          horas_extra: Number(g.horas_extra) || 0,
          sabado_trabajado: estado === 'presente' && tipo === 'sabado',
          domingo_trabajado: estado === 'presente' && tipo === 'domingo',
          feriado_trabajado: estado === 'presente' && tipo === 'feriado',
          falta: estado === 'falta_injustificada',
          incompleto: Boolean(g.incompleto),
          revisar: Boolean(g.revisar),
          pares: 0,
          editado: Boolean(g.editado),
          nota: (g.nota as string | null) ?? null,
        };
      }
      const calc = calcularDia({
        empleadoId: t.id,
        fecha,
        marcajes,
        feriados: ferSet,
        config,
        estadoManual: manuales.get(`${t.id}|${fecha}`) ?? null,
      });
      // Días futuros: no marcar falta todavía.
      if (fecha > hoy && calc.falta) {
        calc.falta = false;
        calc.estado = 'ausente';
      }
      return { ...calc, editado: false, nota: (g?.nota as string | null) ?? null };
    });
    return { ...t, dias, resumen: resumirSemanaMotor(t.id, dias) };
  });

  return {
    planilla,
    semana_inicio: lunes,
    semana_fin: sumarDias(lunes, 6),
    fechas,
    feriados: fechas.filter((f) => ferSet.has(f)).map((f) => ({ fecha: f, nombre: feriados.get(f) })),
    config,
    trabajadores: filas,
    marcajes: marc.data,
  };
}

export function celdaAFila(planillaId: string, c: CeldaPlanilla) {
  return {
    planilla_id: planillaId,
    empleado_id: c.empleado_id,
    fecha: c.fecha,
    estado: c.estado,
    primera_entrada: c.primera_entrada,
    ultima_salida: c.ultima_salida,
    horas_trabajadas: c.horas_trabajadas,
    horas_normales: c.horas_normales,
    horas_extra: c.horas_extra,
    tipo_dia: c.tipo_dia,
    incompleto: c.incompleto,
    revisar: c.revisar,
    editado: c.editado,
    nota: c.nota,
    updated_at: new Date().toISOString(),
  };
}
