import { diasLaboradosDesdeResumen, type ResumenSemanalEmpleado } from '@/lib/rrhh/asistencia/resumenSemanal';

export type PrefillNominaFila = {
  empleado_id: string;
  dias_laborados: number;
  horas_extra: number;
  horas_nocturnas: number;
  dias_feriado: number;
  dias_feriado_trabajados: number;
  dias_descanso_trabajado: number;
  fuente: 'asistencia' | 'default';
};

/**
 * Al armar una semana de nómina: si hay resumen de asistencia se usan esos días
 * (lunes–viernes presentes, tope 5). Si no hay marcas, se deja el default (5)
 * para no romper el flujo actual. El usuario puede override a mano.
 */
export function prefillDiasNominaDesdeAsistencia(args: {
  empleadoIds: string[];
  resumenes: ResumenSemanalEmpleado[];
  defaultDias?: number;
}): PrefillNominaFila[] {
  const def = Math.max(0, Math.min(5, Math.floor(args.defaultDias ?? 5)));
  const byId = new Map(args.resumenes.map((r) => [r.empleado_id, r]));
  return args.empleadoIds.map((id) => {
    const r = byId.get(id);
    if (!r || Object.keys(r.por_fecha).length === 0) {
      return {
        empleado_id: id,
        dias_laborados: def,
        horas_extra: 0,
        horas_nocturnas: 0,
        dias_feriado: 0,
        dias_feriado_trabajados: 0,
        dias_descanso_trabajado: 0,
        fuente: 'default',
      };
    }
    return {
      empleado_id: id,
      dias_laborados: diasLaboradosDesdeResumen(r),
      horas_extra: r.horas_extra,
      horas_nocturnas: r.horas_nocturnas,
      dias_feriado: r.dias_feriado,
      dias_feriado_trabajados: r.dias_feriado_trabajados,
      dias_descanso_trabajado: r.dias_descanso_trabajado,
      fuente: 'asistencia',
    };
  });
}

export function aplicarPrefillAFilas<
  T extends {
    empleadoId: string;
    dias: number;
    horasExtra?: number;
    horasNocturnas?: number;
    diasFeriadoTrabajados?: number;
    diasDescansoTrabajado?: number;
  },
>(filas: T[], prefill: PrefillNominaFila[]): T[] {
  const byId = new Map(prefill.map((p) => [p.empleado_id, p]));
  return filas.map((f) => {
    const p = byId.get(f.empleadoId);
    if (!p || p.fuente !== 'asistencia') return f;
    return {
      ...f,
      dias: p.dias_laborados,
      horasExtra: p.horas_extra,
      horasNocturnas: p.horas_nocturnas,
      diasFeriadoTrabajados: p.dias_feriado_trabajados,
      diasDescansoTrabajado: p.dias_descanso_trabajado,
    };
  });
}
