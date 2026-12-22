import { diasLaboradosDesdeResumen, type ResumenSemanalEmpleado } from '@/lib/rrhh/asistencia/resumenSemanal';

export type PrefillNominaFila = {
  empleado_id: string;
  dias_laborados: number;
  horas_extra: number;
  horas_nocturnas: number;
  dias_feriado: number;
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
        fuente: 'default',
      };
    }
    return {
      empleado_id: id,
      dias_laborados: diasLaboradosDesdeResumen(r),
      horas_extra: r.horas_extra,
      horas_nocturnas: r.horas_nocturnas,
      dias_feriado: r.dias_feriado,
      fuente: 'asistencia',
    };
  });
}

export function aplicarPrefillAFilas<T extends { empleadoId: string; dias: number }>(
  filas: T[],
  prefill: PrefillNominaFila[],
): T[] {
  const byId = new Map(prefill.map((p) => [p.empleado_id, p]));
  return filas.map((f) => {
    const p = byId.get(f.empleadoId);
    if (!p || p.fuente !== 'asistencia') return f;
    return { ...f, dias: p.dias_laborados };
  });
}
