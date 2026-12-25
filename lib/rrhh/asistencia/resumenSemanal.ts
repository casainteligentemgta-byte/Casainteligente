import { utcDesdeIso } from '@/lib/finanzas/feriadosBancariosVE';
import { combinarFeriados, FERIADOS_LOTTT_RESPALDO } from '@/lib/rrhh/feriadosLaborales';
import { domingoDeSemanaIso, lunesDeSemanaIso } from '@/lib/nomina/semanaIsoNomina';
import {
  estadoCuentaComoLaborado,
  estadoEsAusencia,
  estadoEsDescanso,
  esEstadoAsistencia,
  type EstadoAsistencia,
} from '@/lib/rrhh/asistencia/estados';

export type MarcaResumen = {
  empleado_id: string;
  fecha: string;
  estado: EstadoAsistencia | string;
  horas_extra?: number | null;
  horas_nocturnas?: number | null;
  nocturno?: boolean | null;
  feriado?: boolean | null;
};

export type ResumenSemanalEmpleado = {
  empleado_id: string;
  semana_inicio: string;
  semana_fin: string;
  dias_trabajados: number;
  /** Lunes–viernes presentes (tope 5 para prefill de nómina). */
  dias_laborables: number;
  dias_descanso: number;
  dias_ausente: number;
  dias_permiso: number;
  dias_reposo: number;
  dias_falta_injustificada: number;
  horas_extra: number;
  horas_nocturnas: number;
  dias_nocturnos: number;
  dias_feriado: number;
  /** Feriados con marca de presente (art. 120). */
  dias_feriado_trabajados: number;
  /** Sábado/domingo trabajados que no son feriado (art. 120). */
  dias_descanso_trabajado: number;
  por_fecha: Record<string, EstadoAsistencia>;
};

const DOW_UTC = ['dom', 'lun', 'mar', 'mie', 'jue', 'vie', 'sab'] as const;

export function fechasDeSemanaIso(semanaInicio: string): string[] {
  const lunes = lunesDeSemanaIso(semanaInicio);
  const out: string[] = [];
  const [y, mo, d] = lunes.split('-').map(Number);
  for (let i = 0; i < 7; i += 1) {
    const dt = new Date(Date.UTC(y, mo - 1, d + i));
    out.push(dt.toISOString().slice(0, 10));
  }
  return out;
}

export function esDiaLaborableObra(iso: string): boolean {
  const dt = utcDesdeIso(iso);
  if (!dt) return false;
  const dow = dt.getUTCDay();
  return dow >= 1 && dow <= 5;
}

function num(n: unknown): number {
  const v = Number(n);
  return Number.isFinite(v) ? v : 0;
}

/** Feriados LOTTT art. 184 de respaldo (cuando no se pasa la lista configurada). */
export const FERIADOS_LOTTT_DEFECTO: ReadonlySet<string> = new Set(
  Array.from(combinarFeriados('lottt', FERIADOS_LOTTT_RESPALDO).keys()),
);

/**
 * `feriados`: lista configurada para la entidad (ver lib/rrhh/feriadosLaborales).
 * Si no se pasa, se usan solo los feriados nacionales LOTTT art. 184.
 * Ya no se usa el calendario bancario ni la marca `feriado` guardada, que se llenaba con ese calendario.
 */
export function resumirSemanaEmpleado(
  empleadoId: string,
  semanaInicio: string,
  marcas: MarcaResumen[],
  feriados: ReadonlySet<string> = FERIADOS_LOTTT_DEFECTO,
): ResumenSemanalEmpleado {
  const lunes = lunesDeSemanaIso(semanaInicio);
  const domingo = domingoDeSemanaIso(lunes);
  const dias = fechasDeSemanaIso(lunes);
  const porFecha: Record<string, EstadoAsistencia> = {};

  let diasTrabajados = 0;
  let diasLaborables = 0;
  let diasDescanso = 0;
  let diasAusente = 0;
  let diasPermiso = 0;
  let diasReposo = 0;
  let diasFalta = 0;
  let horasExtra = 0;
  let horasNocturnas = 0;
  let diasNocturnos = 0;
  let diasFeriado = 0;
  let diasFeriadoTrabajados = 0;
  let diasDescansoTrabajado = 0;

  const porDia = new Map<string, MarcaResumen>();
  for (const m of marcas) {
    const f = String(m.fecha ?? '').slice(0, 10);
    if (m.empleado_id !== empleadoId) continue;
    if (f < lunes || f > domingo) continue;
    porDia.set(f, m);
  }

  for (const fecha of dias) {
    const m = porDia.get(fecha);
    const feriadoCal = feriados.has(fecha);
    if (feriadoCal) diasFeriado += 1;

    if (!m) {
      const dt = utcDesdeIso(fecha);
      const dow = dt?.getUTCDay();
      if (dow === 0 || dow === 6) diasDescanso += 1;
      continue;
    }

    const estado = esEstadoAsistencia(m.estado) ? m.estado : 'ausente';
    porFecha[fecha] = estado;
    horasExtra += Math.max(0, num(m.horas_extra));
    const hn = Math.max(0, num(m.horas_nocturnas));
    horasNocturnas += hn;
    if (m.nocturno || hn > 0) diasNocturnos += 1;

    if (estadoCuentaComoLaborado(estado)) {
      diasTrabajados += 1;
      if (feriadoCal) diasFeriadoTrabajados += 1;
      const dt = utcDesdeIso(fecha);
      const dow = dt?.getUTCDay();
      if ((dow === 0 || dow === 6) && !feriadoCal) diasDescansoTrabajado += 1;
      if (esDiaLaborableObra(fecha) && !feriadoCal) {
        diasLaborables += 1;
      }
    } else if (estado === 'permiso') {
      diasPermiso += 1;
      diasDescanso += 1;
    } else if (estado === 'reposo') {
      diasReposo += 1;
      diasDescanso += 1;
    } else if (estadoEsAusencia(estado)) {
      diasAusente += 1;
      if (estado === 'falta_injustificada') diasFalta += 1;
    } else if (estadoEsDescanso(estado)) {
      diasDescanso += 1;
    }
  }

  return {
    empleado_id: empleadoId,
    semana_inicio: lunes,
    semana_fin: domingo,
    dias_trabajados: diasTrabajados,
    dias_laborables: Math.max(0, Math.min(5, diasLaborables)),
    dias_descanso: diasDescanso,
    dias_ausente: diasAusente,
    dias_permiso: diasPermiso,
    dias_reposo: diasReposo,
    dias_falta_injustificada: diasFalta,
    horas_extra: Math.round(horasExtra * 100) / 100,
    horas_nocturnas: Math.round(horasNocturnas * 100) / 100,
    dias_nocturnos: diasNocturnos,
    dias_feriado: diasFeriado,
    dias_feriado_trabajados: diasFeriadoTrabajados,
    dias_descanso_trabajado: diasDescansoTrabajado,
    por_fecha: porFecha,
  };
}

export function resumirSemanaObra(
  semanaInicio: string,
  marcas: MarcaResumen[],
  feriados: ReadonlySet<string> = FERIADOS_LOTTT_DEFECTO,
): ResumenSemanalEmpleado[] {
  const ids = Array.from(new Set(marcas.map((m) => m.empleado_id).filter(Boolean)));
  return ids.map((id) => resumirSemanaEmpleado(id, semanaInicio, marcas, feriados));
}

/** Prefill de días laborados para calcularSemanaObra (0–5, override manual). */
export function diasLaboradosDesdeResumen(resumen: ResumenSemanalEmpleado): number {
  return Math.max(0, Math.min(5, Math.floor(resumen.dias_laborables)));
}

export function etiquetaDowIso(iso: string): string {
  const dt = utcDesdeIso(iso);
  if (!dt) return iso;
  return DOW_UTC[dt.getUTCDay()] ?? iso;
}
