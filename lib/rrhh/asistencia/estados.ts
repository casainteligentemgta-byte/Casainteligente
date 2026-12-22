export const ESTADOS_ASISTENCIA = [
  'presente',
  'ausente',
  'permiso',
  'reposo',
  'falta_injustificada',
] as const;

export type EstadoAsistencia = (typeof ESTADOS_ASISTENCIA)[number];

export const ETIQUETA_ESTADO_ASISTENCIA: Record<EstadoAsistencia, string> = {
  presente: 'Presente',
  ausente: 'Ausente',
  permiso: 'Permiso',
  reposo: 'Reposo',
  falta_injustificada: 'Falta injustificada',
};

export const COLOR_ESTADO_ASISTENCIA: Record<EstadoAsistencia, string> = {
  presente: 'bg-emerald-600/30 text-emerald-100 border-emerald-400/40',
  ausente: 'bg-zinc-600/40 text-zinc-200 border-zinc-400/30',
  permiso: 'bg-sky-600/30 text-sky-100 border-sky-400/40',
  reposo: 'bg-amber-600/30 text-amber-100 border-amber-400/40',
  falta_injustificada: 'bg-rose-600/30 text-rose-100 border-rose-400/40',
};

export function esEstadoAsistencia(raw: string | null | undefined): raw is EstadoAsistencia {
  return (ESTADOS_ASISTENCIA as readonly string[]).includes(String(raw ?? '').trim());
}

/** Cuenta como día laborado para nómina semanal (Cl. 8, máximo 5). */
export function estadoCuentaComoLaborado(estado: EstadoAsistencia): boolean {
  return estado === 'presente';
}

export function estadoEsAusencia(estado: EstadoAsistencia): boolean {
  return estado === 'ausente' || estado === 'falta_injustificada';
}

export function estadoEsDescanso(estado: EstadoAsistencia): boolean {
  return estado === 'reposo' || estado === 'permiso';
}

export type MarcaAsistencia = {
  empleado_id: string;
  obra_id?: string | null;
  proyecto_id: string;
  fecha: string;
  estado: EstadoAsistencia;
  primera_entrada?: string | null;
  ultima_salida?: string | null;
  horas_efectivas?: number | null;
  horas_extra?: number;
  horas_nocturnas?: number;
  nocturno?: boolean;
  feriado?: boolean;
  nota?: string | null;
  origen?: string;
  client_uuid?: string | null;
};

export const HINT_MIGRACION_427 =
  'Ejecuta la migración 427_rrhh_ficha_asistencia.sql en el SQL Editor de Supabase (no se aplica desde este PR).';

export function esErrorTablaAsistencia(msg: string): boolean {
  const m = (msg ?? '').toLowerCase();
  return (
    m.includes('rrhh_asistencias_diarias') ||
    m.includes('sitio_id') ||
    (m.includes('column') && m.includes('estado') && m.includes('rrhh_asistencias'))
  );
}
