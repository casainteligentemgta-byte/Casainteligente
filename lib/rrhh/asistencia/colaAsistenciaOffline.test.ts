import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  COLA_ASISTENCIA_STORAGE_KEY,
  claveAsistencia,
  crearAsistenciaPendiente,
  crearSyncAsistenciaSupabase,
  escribirColaAsistencia,
  leerColaAsistencia,
  quitarAsistenciaDeCola,
  upsertAsistenciaEnCola,
} from './colaAsistenciaOffline';

const memoria = new Map<string, string>();

describe('cola asistencia offline', () => {
  beforeEach(() => {
    memoria.clear();
    const localStorage = {
      getItem: (k: string) => memoria.get(k) ?? null,
      setItem: (k: string, v: string) => {
        memoria.set(k, v);
      },
      removeItem: (k: string) => {
        memoria.delete(k);
      },
    };
    (globalThis as { window?: { localStorage: typeof localStorage } }).window = { localStorage };
  });

  afterEach(() => {
    delete (globalThis as { window?: unknown }).window;
  });

  it('upsert por empleado+obra+fecha no duplica (última marca gana)', () => {
    const a = crearAsistenciaPendiente({
      empleado_id: 'e1',
      obra_id: 'obra-a',
      proyecto_id: 'p1',
      fecha: '2026-12-22',
      estado: 'presente',
      client_uuid: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    });
    const b = crearAsistenciaPendiente({
      empleado_id: 'e1',
      obra_id: 'obra-a',
      proyecto_id: 'p1',
      fecha: '2026-12-22',
      estado: 'falta_injustificada',
      horas_extra: 0,
      client_uuid: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    });
    assert.equal(claveAsistencia(a), claveAsistencia(b));
    const cola = upsertAsistenciaEnCola(upsertAsistenciaEnCola([], a), b);
    assert.equal(cola.length, 1);
    assert.equal(cola[0].estado, 'falta_injustificada');
    assert.equal(cola[0].client_uuid, a.client_uuid);
  });

  it('persiste y quita por client_uuid', () => {
    const item = crearAsistenciaPendiente({
      empleado_id: 'e1',
      proyecto_id: 'p1',
      fecha: '2026-12-22',
      estado: 'permiso',
    });
    escribirColaAsistencia([item]);
    const leida = leerColaAsistencia(COLA_ASISTENCIA_STORAGE_KEY);
    assert.equal(leida.length, 1);
    assert.equal(leida[0].estado, 'permiso');
    assert.equal(quitarAsistenciaDeCola(leida, item.client_uuid).length, 0);
  });

  it('sync supabase hace upsert por empleado_id,sitio_id,fecha', async () => {
    let seen: { values: Record<string, unknown>; onConflict: string } | null = null;
    const client = {
      from: (table: string) => {
        assert.equal(table, 'rrhh_asistencias_diarias');
        return {
          upsert: async (values: Record<string, unknown>, options: { onConflict: string }) => {
            seen = { values, onConflict: options.onConflict };
            return { error: null };
          },
        };
      },
    };
    const sync = crearSyncAsistenciaSupabase(client);
    const item = crearAsistenciaPendiente({
      empleado_id: 'e1',
      obra_id: 'o1',
      proyecto_id: 'p1',
      fecha: '2026-12-22',
      estado: 'presente',
      client_uuid: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
    });
    await sync(item);
    assert.ok(seen);
    assert.equal(seen!.onConflict, 'empleado_id,sitio_id,fecha');
    assert.equal(seen!.values.empleado_id, 'e1');
    assert.equal(seen!.values.estado, 'presente');
  });
});
