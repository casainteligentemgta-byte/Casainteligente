export const COLA_ASISTENCIA_STORAGE_KEY = 'ci-rrhh-asistencia-v1';

export class ColaAsistenciaStorageError extends Error {
  constructor(cause?: unknown) {
    super('No se pudo guardar la cola de asistencia en este dispositivo.');
    this.name = 'ColaAsistenciaStorageError';
    if (cause instanceof Error) this.cause = cause;
  }
}

export type EstadoColaAsistencia = 'pending' | 'syncing' | 'error';

export type AsistenciaPendiente = {
  client_uuid: string;
  empleado_id: string;
  obra_id: string | null;
  proyecto_id: string;
  fecha: string;
  estado: string;
  primera_entrada: string | null;
  ultima_salida: string | null;
  horas_extra: number;
  horas_nocturnas: number;
  nocturno: boolean;
  feriado: boolean;
  nota: string;
  origen: string;
  created_at: string;
  status: EstadoColaAsistencia;
  error?: string;
};

export type NuevaAsistenciaInput = {
  empleado_id: string;
  obra_id?: string | null;
  proyecto_id: string;
  fecha: string;
  estado: string;
  primera_entrada?: string | null;
  ultima_salida?: string | null;
  horas_extra?: number;
  horas_nocturnas?: number;
  nocturno?: boolean;
  feriado?: boolean;
  nota?: string | null;
  origen?: string;
  client_uuid?: string;
};

function nuevoUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/** Clave de negocio: un marca por trabajador + sitio + fecha (idempotente). */
export function claveAsistencia(item: {
  empleado_id: string;
  obra_id?: string | null;
  proyecto_id: string;
  fecha: string;
}): string {
  const sitio = (item.obra_id ?? '').trim() || item.proyecto_id;
  return `${item.empleado_id}|${sitio}|${item.fecha.slice(0, 10)}`;
}

export function crearAsistenciaPendiente(input: NuevaAsistenciaInput): AsistenciaPendiente {
  return {
    client_uuid: input.client_uuid?.trim() || nuevoUuid(),
    empleado_id: input.empleado_id,
    obra_id: input.obra_id?.trim() || null,
    proyecto_id: input.proyecto_id,
    fecha: input.fecha.slice(0, 10),
    estado: input.estado,
    primera_entrada: input.primera_entrada ?? null,
    ultima_salida: input.ultima_salida ?? null,
    horas_extra: Number(input.horas_extra) || 0,
    horas_nocturnas: Number(input.horas_nocturnas) || 0,
    nocturno: Boolean(input.nocturno),
    feriado: Boolean(input.feriado),
    nota: (input.nota ?? '').trim(),
    origen: input.origen?.trim() || 'offline',
    created_at: new Date().toISOString(),
    status: 'pending',
  };
}

function esAsistenciaPendiente(x: unknown): x is AsistenciaPendiente {
  if (!x || typeof x !== 'object') return false;
  const row = x as AsistenciaPendiente;
  return (
    typeof row.client_uuid === 'string' &&
    typeof row.empleado_id === 'string' &&
    typeof row.proyecto_id === 'string' &&
    typeof row.fecha === 'string' &&
    typeof row.estado === 'string'
  );
}

function storageDisponible(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

export function leerColaAsistencia(storageKey: string = COLA_ASISTENCIA_STORAGE_KEY): AsistenciaPendiente[] {
  if (!storageDisponible()) return [];
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(esAsistenciaPendiente).map((row) => ({
      ...row,
      obra_id: row.obra_id ?? null,
      nota: row.nota ?? '',
      horas_extra: Number(row.horas_extra) || 0,
      horas_nocturnas: Number(row.horas_nocturnas) || 0,
      nocturno: Boolean(row.nocturno),
      feriado: Boolean(row.feriado),
      status: row.status === 'syncing' || row.status === 'error' ? row.status : 'pending',
    }));
  } catch {
    return [];
  }
}

export function escribirColaAsistencia(
  items: AsistenciaPendiente[],
  storageKey: string = COLA_ASISTENCIA_STORAGE_KEY,
): void {
  if (!storageDisponible()) return;
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(items));
  } catch (e) {
    throw new ColaAsistenciaStorageError(e);
  }
}

export function filtrarColaAsistenciaPorSitio(
  items: AsistenciaPendiente[],
  opts: { obraId?: string; proyectoId?: string; fecha?: string },
): AsistenciaPendiente[] {
  return items.filter((item) => {
    if (opts.obraId && item.obra_id !== opts.obraId) return false;
    if (opts.proyectoId && item.proyecto_id !== opts.proyectoId) return false;
    if (opts.fecha && item.fecha.slice(0, 10) !== opts.fecha.slice(0, 10)) return false;
    return true;
  });
}

/**
 * Upsert por clave de negocio (empleado+sitio+fecha). Si llega el mismo día
 * otra vez, gana la última marca (no duplica). También acepta client_uuid.
 */
export function upsertAsistenciaEnCola(
  items: AsistenciaPendiente[],
  item: AsistenciaPendiente,
): AsistenciaPendiente[] {
  const clave = claveAsistencia(item);
  const idx = items.findIndex(
    (x) => x.client_uuid === item.client_uuid || claveAsistencia(x) === clave,
  );
  if (idx === -1) return [...items, item];
  const next = items.slice();
  next[idx] = { ...items[idx], ...item, client_uuid: items[idx].client_uuid };
  return next;
}

export function quitarAsistenciaDeCola(items: AsistenciaPendiente[], clientUuid: string): AsistenciaPendiente[] {
  return items.filter((item) => item.client_uuid !== clientUuid);
}

export type SyncAsistenciaFn = (item: AsistenciaPendiente) => Promise<void>;

export const syncAsistenciaMock: SyncAsistenciaFn = async () => undefined;

export type UpsertAsistenciaClient = {
  from: (table: string) => {
    upsert: (
      values: Record<string, unknown>,
      options: { onConflict: string },
    ) => Promise<{ error: { message: string } | null }>;
  };
};

export function crearSyncAsistenciaApi(postFn: (item: AsistenciaPendiente) => Promise<void>): SyncAsistenciaFn {
  return postFn;
}

/** Upsert idempotente en rrhh_asistencias_diarias por (empleado_id, sitio_id, fecha). */
export function crearSyncAsistenciaSupabase(supabase: UpsertAsistenciaClient): SyncAsistenciaFn {
  return async (item: AsistenciaPendiente) => {
    const { error } = await supabase.from('rrhh_asistencias_diarias').upsert(
      {
        empleado_id: item.empleado_id,
        obra_id: item.obra_id,
        proyecto_id: item.proyecto_id,
        fecha: item.fecha,
        estado: item.estado,
        primera_entrada: item.primera_entrada,
        ultima_salida: item.ultima_salida,
        horas_extra: item.horas_extra,
        horas_nocturnas: item.horas_nocturnas,
        nocturno: item.nocturno,
        feriado: item.feriado,
        nota: item.nota,
        origen: item.origen || 'offline',
        client_uuid: item.client_uuid,
      },
      { onConflict: 'empleado_id,sitio_id,fecha' },
    );
    if (error) throw new Error(error.message);
  };
}
