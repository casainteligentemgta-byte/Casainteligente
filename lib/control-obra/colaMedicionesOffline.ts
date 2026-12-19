export const COLA_MEDICIONES_STORAGE_KEY = 'ci-control-obra-mediciones-v1';

export class ColaMedicionesStorageError extends Error {
  constructor(cause?: unknown) {
    super('No se pudo guardar la cola de mediciones en este dispositivo.');
    this.name = 'ColaMedicionesStorageError';
    if (cause instanceof Error) this.cause = cause;
  }
}

export type EstadoMedicionCola = 'pending' | 'syncing' | 'error';

export type MedicionPendiente = {
  client_uuid: string;
  obra_id: string;
  partida_id: string;
  fecha: string;
  cantidad_medida: number;
  observacion: string;
  creado_por: string | null;
  created_at: string;
  status: EstadoMedicionCola;
  error?: string;
};

export type NuevaMedicionInput = {
  obra_id: string;
  partida_id: string;
  fecha: string;
  cantidad_medida: number;
  observacion?: string;
  creado_por?: string | null;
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

export function crearMedicionPendiente(input: NuevaMedicionInput): MedicionPendiente {
  return {
    client_uuid: input.client_uuid?.trim() || nuevoUuid(),
    obra_id: input.obra_id,
    partida_id: input.partida_id,
    fecha: input.fecha,
    cantidad_medida: input.cantidad_medida,
    observacion: input.observacion?.trim() ?? '',
    creado_por: input.creado_por ?? null,
    created_at: new Date().toISOString(),
    status: 'pending',
  };
}

function esMedicionPendiente(x: unknown): x is MedicionPendiente {
  if (!x || typeof x !== 'object') return false;
  const row = x as MedicionPendiente;
  return (
    typeof row.client_uuid === 'string' &&
    typeof row.obra_id === 'string' &&
    typeof row.partida_id === 'string' &&
    typeof row.fecha === 'string' &&
    typeof row.cantidad_medida === 'number' &&
    Number.isFinite(row.cantidad_medida)
  );
}

function storageDisponible(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

export function leerColaMediciones(storageKey: string = COLA_MEDICIONES_STORAGE_KEY): MedicionPendiente[] {
  if (!storageDisponible()) return [];
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(esMedicionPendiente).map((row) => ({
      ...row,
      observacion: row.observacion ?? '',
      creado_por: row.creado_por ?? null,
      created_at: row.created_at ?? new Date().toISOString(),
      status: row.status === 'syncing' || row.status === 'error' ? row.status : 'pending',
    }));
  } catch {
    return [];
  }
}

export function escribirColaMediciones(
  items: MedicionPendiente[],
  storageKey: string = COLA_MEDICIONES_STORAGE_KEY,
): void {
  if (!storageDisponible()) return;
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(items));
  } catch (e) {
    throw new ColaMedicionesStorageError(e);
  }
}

export function filtrarColaPorObra(items: MedicionPendiente[], obraId?: string): MedicionPendiente[] {
  if (!obraId) return items;
  return items.filter((item) => item.obra_id === obraId);
}

export function contarPendientes(items: MedicionPendiente[], obraId?: string): number {
  return filtrarColaPorObra(items, obraId).length;
}

export function upsertMedicionEnCola(
  items: MedicionPendiente[],
  item: MedicionPendiente,
): MedicionPendiente[] {
  const idx = items.findIndex((x) => x.client_uuid === item.client_uuid);
  if (idx === -1) return [...items, item];
  const next = items.slice();
  next[idx] = { ...items[idx], ...item };
  return next;
}

export function quitarMedicionDeCola(items: MedicionPendiente[], clientUuid: string): MedicionPendiente[] {
  return items.filter((item) => item.client_uuid !== clientUuid);
}

export type SyncMedicionFn = (item: MedicionPendiente) => Promise<void>;

/** Mock: resuelve sin red. Útil en demo y tests. */
export const syncMedicionMock: SyncMedicionFn = async () => undefined;

export type UpsertMedicionesClient = {
  from: (table: string) => {
    upsert: (
      values: Record<string, unknown>,
      options: { onConflict: string },
    ) => Promise<{ error: { message: string } | null }>;
  };
};

/** Upsert idempotente en mediciones_diarias por client_uuid. */
export function crearSyncMedicionSupabase(supabase: UpsertMedicionesClient): SyncMedicionFn {
  return async (item: MedicionPendiente) => {
    const { error } = await supabase.from('mediciones_diarias').upsert(
      {
        client_uuid: item.client_uuid,
        obra_id: item.obra_id,
        partida_id: item.partida_id,
        fecha: item.fecha,
        cantidad_medida: item.cantidad_medida,
        observacion: item.observacion,
        creado_por: item.creado_por,
      },
      { onConflict: 'client_uuid' },
    );
    if (error) throw new Error(error.message);
  };
}
