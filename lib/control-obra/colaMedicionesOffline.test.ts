import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  COLA_MEDICIONES_STORAGE_KEY,
  contarPendientes,
  crearMedicionPendiente,
  crearSyncMedicionSupabase,
  escribirColaMediciones,
  filtrarColaPorObra,
  leerColaMediciones,
  quitarMedicionDeCola,
  syncMedicionMock,
  upsertMedicionEnCola,
} from './colaMedicionesOffline';

const memoria = new Map<string, string>();

describe('cola mediciones offline', () => {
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

  it('crea client_uuid y persiste por obra', () => {
    const a = crearMedicionPendiente({
      obra_id: 'obra-a',
      partida_id: 'p1',
      fecha: '2026-12-19',
      cantidad_medida: 2,
    });
    const b = crearMedicionPendiente({
      obra_id: 'obra-b',
      partida_id: 'p1',
      fecha: '2026-12-19',
      cantidad_medida: 1,
      client_uuid: '11111111-1111-4111-8111-111111111111',
    });
    assert.equal(a.status, 'pending');
    assert.equal(b.client_uuid, '11111111-1111-4111-8111-111111111111');
    const cola = upsertMedicionEnCola(upsertMedicionEnCola([], a), b);
    escribirColaMediciones(cola);
    const leida = leerColaMediciones(COLA_MEDICIONES_STORAGE_KEY);
    assert.equal(leida.length, 2);
    assert.equal(filtrarColaPorObra(leida, 'obra-a').length, 1);
    assert.equal(contarPendientes(leida, 'obra-a'), 1);
  });

  it('upsert por client_uuid no duplica', () => {
    const item = crearMedicionPendiente({
      obra_id: 'o',
      partida_id: 'p',
      fecha: '2026-12-19',
      cantidad_medida: 1,
      client_uuid: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    });
    const cola = upsertMedicionEnCola(upsertMedicionEnCola([], item), { ...item, cantidad_medida: 3 });
    assert.equal(cola.length, 1);
    assert.equal(cola[0].cantidad_medida, 3);
    assert.equal(quitarMedicionDeCola(cola, item.client_uuid).length, 0);
  });

  it('sync mock resuelve y el de supabase hace upsert por client_uuid', async () => {
    await syncMedicionMock(
      crearMedicionPendiente({
        obra_id: 'o',
        partida_id: 'p',
        fecha: '2026-12-19',
        cantidad_medida: 1,
      }),
    );

    const llamadas: unknown[] = [];
    const sync = crearSyncMedicionSupabase({
      from: (table) => {
        assert.equal(table, 'mediciones_diarias');
        return {
          upsert: async (values, options) => {
            llamadas.push({ values, options });
            return { error: null };
          },
        };
      },
    });
    const item = crearMedicionPendiente({
      obra_id: 'o',
      partida_id: 'p',
      fecha: '2026-12-19',
      cantidad_medida: 4,
      client_uuid: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    });
    await sync(item);
    assert.deepEqual(llamadas[0], {
      values: {
        client_uuid: item.client_uuid,
        obra_id: 'o',
        partida_id: 'p',
        fecha: '2026-12-19',
        cantidad_medida: 4,
        observacion: '',
        creado_por: null,
      },
      options: { onConflict: 'client_uuid' },
    });
  });
});
