'use client';

export type MarcaCola = {
  client_uuid: string;
  metodo: 'facial' | 'pin_cedula';
  tipo: 'entrada' | 'salida' | 'auto';
  marcado_en: string;
  empleado_id?: string;
  embedding?: number[];
  vivacidad_ok?: boolean;
  cedula?: string;
  pin?: string;
  lat?: number;
  lng?: number;
  precision_m?: number;
  foto?: string;
  sin_conexion?: boolean;
  nombre?: string;
};

export type DatosKiosco = {
  kiosco: { id: string; nombre: string };
  obra: { proyecto_id: string; obra_id: string | null; nombre: string };
  config: { umbral: number; margen: number; exigir_vivacidad: boolean };
  trabajadores: Array<{ id: string; nombre: string; cedula: string; tiene_pin: boolean; embedding: number[] | null }>;
  generado_at: string;
};

const DB = 'kiosco-asistencia';

function abrir(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('cola')) db.createObjectStore('cola', { keyPath: 'client_uuid' });
      if (!db.objectStoreNames.contains('datos')) db.createObjectStore('datos');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(store: string, modo: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await abrir();
  return new Promise<T>((resolve, reject) => {
    const t = db.transaction(store, modo);
    const r = fn(t.objectStore(store));
    r.onsuccess = () => resolve(r.result as T);
    r.onerror = () => reject(r.error);
  });
}

export async function encolar(token: string, m: MarcaCola): Promise<void> {
  await tx('cola', 'readwrite', (s) => s.put({ ...m, _token: token }));
}

export async function leerCola(token: string): Promise<MarcaCola[]> {
  const todas = await tx<Array<MarcaCola & { _token: string }>>('cola', 'readonly', (s) => s.getAll());
  return (todas ?? []).filter((m) => m._token === token);
}

export async function quitarDeCola(ids: string[]): Promise<void> {
  for (const id of ids) await tx('cola', 'readwrite', (s) => s.delete(id));
}

export async function guardarDatos(token: string, d: DatosKiosco): Promise<void> {
  await tx('datos', 'readwrite', (s) => s.put(d, token));
}

export async function leerDatos(token: string): Promise<DatosKiosco | null> {
  return (await tx<DatosKiosco | undefined>('datos', 'readonly', (s) => s.get(token))) ?? null;
}

export function uuid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export function ubicacion(): Promise<{ lat?: number; lng?: number; precision_m?: number }> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return resolve({});
    const t = setTimeout(() => resolve({}), 4000);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        clearTimeout(t);
        resolve({ lat: p.coords.latitude, lng: p.coords.longitude, precision_m: p.coords.accuracy });
      },
      () => {
        clearTimeout(t);
        resolve({});
      },
      { enableHighAccuracy: true, maximumAge: 60_000, timeout: 4000 },
    );
  });
}
