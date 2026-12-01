import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { SupabaseClient } from '@supabase/supabase-js';
import { crearFakeSupabase } from '@/lib/telegram/testing/fakeSupabase';
import {
  extraerMontoProvisionalUsd,
  listarRecepcionesSinCompra,
  mapearResultadoReintento,
  reprocesarRecepcionesSinCompra,
  textoDepositarioRecepcion,
} from '@/lib/contabilidad/reprocesarRecepcionesSinCompra';
import { reintentarContabilidadRecepcionCampo } from '@/lib/contabilidad/contabilidadRecepcionCampoSync';

const OBRA_RF = '11111111-1111-4111-8111-111111111111';
const OBRA_OTRA = '22222222-2222-4222-8222-222222222222';
const REC_1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const REC_2 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
const REC_PREST = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3';
const REC_CON_COMPRA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4';
const REC_SIN_LINEAS = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5';
const MAT = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

function seedRecepciones() {
  return {
    ci_proyectos: [
      { id: OBRA_RF, nombre: 'Rancho Flamboyant' },
      { id: OBRA_OTRA, nombre: 'Otra obra' },
    ],
    ci_recepciones_campo: [
      {
        id: REC_1,
        proyecto_id: OBRA_RF,
        ubicacion_id: 'ubi-1',
        tipo: 'emergencia',
        estado: 'registrado',
        num_doc: 'EMG-RF-20261130-001',
        num_doc_usuario: 'S/N',
        documento_interno: true,
        proveedor_nombre: 'Las Antillas',
        observaciones: 'Cemento que pidió José Luis',
        created_at: '2026-11-30T10:00:00.000Z',
        contabilidad_compra_id: null,
        contabilidad_sync_pendiente: true,
        contabilidad_sync_error: 'duplicate key EMG-S/N',
      },
      {
        id: REC_2,
        proyecto_id: OBRA_RF,
        ubicacion_id: 'ubi-1',
        tipo: 'emergencia',
        estado: 'registrado',
        num_doc: 'EMG-RF-20261130-002',
        num_doc_usuario: 'Si',
        documento_interno: true,
        proveedor_nombre: 'Valderrama',
        observaciones: 'Contabilidad: compra abcdef12…\nLlegó de tarde',
        created_at: '2026-11-30T11:00:00.000Z',
        contabilidad_compra_id: null,
        contabilidad_sync_pendiente: true,
      },
      {
        id: REC_PREST,
        proyecto_id: OBRA_RF,
        ubicacion_id: 'ubi-1',
        tipo: 'prestamo',
        estado: 'registrado',
        num_doc: 'PREST-RF-20261130-001',
        num_doc_usuario: 'S/N',
        proveedor_nombre: 'DIMAGUINAS',
        observaciones: 'Préstamo / transferencia desde Juan Griego',
        created_at: '2026-11-30T09:00:00.000Z',
        contabilidad_compra_id: null,
        contabilidad_sync_pendiente: true,
      },
      {
        id: REC_CON_COMPRA,
        proyecto_id: OBRA_RF,
        ubicacion_id: 'ubi-1',
        tipo: 'emergencia',
        estado: 'registrado',
        num_doc: 'EMG-RF-20261130-099',
        proveedor_nombre: 'Ya facturado',
        observaciones: 'Precio ref. USD 1440.00 (provisional)',
        created_at: '2026-11-29T08:00:00.000Z',
        contabilidad_compra_id: 'compra-ya',
        contabilidad_sync_pendiente: false,
      },
      {
        id: REC_SIN_LINEAS,
        proyecto_id: OBRA_OTRA,
        ubicacion_id: 'ubi-2',
        tipo: 'nota_entrega',
        estado: 'registrado',
        num_doc: 'NE-1',
        proveedor_nombre: 'Otra',
        created_at: '2026-11-28T08:00:00.000Z',
        contabilidad_compra_id: null,
        contabilidad_sync_pendiente: true,
      },
    ],
    ci_recepciones_campo_lineas: [
      { recepcion_id: REC_1, material_id: MAT, cantidad: 10, unidad: 'SACO', descripcion: 'Cemento', orden: 1 },
      { recepcion_id: REC_2, material_id: MAT, cantidad: 5, unidad: 'SACO', descripcion: 'Cemento', orden: 1 },
      { recepcion_id: REC_PREST, material_id: MAT, cantidad: 48, unidad: 'SACO', descripcion: 'Cemento', orden: 1 },
      { recepcion_id: REC_CON_COMPRA, material_id: MAT, cantidad: 1, unidad: 'UND', descripcion: 'X', orden: 1 },
    ],
  };
}

describe('texto y monto del depositario', () => {
  it('muestra lo tecleado y las notas, sin líneas automáticas de contabilidad', () => {
    assert.equal(
      textoDepositarioRecepcion({
        num_doc_usuario: 'S/N',
        observaciones: 'Contabilidad: compra abc…\nCemento que pidió José Luis',
      }),
      'S/N · Cemento que pidió José Luis',
    );
    assert.equal(extraerMontoProvisionalUsd('Precio ref. USD 1440.00 (provisional)'), 1440);
    assert.equal(extraerMontoProvisionalUsd('sin monto'), null);
  });
});

describe('listarRecepcionesSinCompra', () => {
  it('lista sync pendiente o sin compra, excluye préstamos y filtra por obra', async () => {
    const db = crearFakeSupabase(seedRecepciones());
    const todas = await listarRecepcionesSinCompra(db as unknown as SupabaseClient);
    const ids = todas.map((r) => r.id).sort();
    assert.deepEqual(ids, [REC_1, REC_2, REC_SIN_LINEAS].sort());
    assert.equal(todas.some((r) => r.id === REC_PREST), false);
    assert.equal(todas.some((r) => r.id === REC_CON_COMPRA), false);

    const deRf = todas.find((r) => r.id === REC_1);
    assert.equal(deRf?.proyecto_nombre, 'Rancho Flamboyant');
    assert.equal(deRf?.num_doc, 'EMG-RF-20261130-001');
    assert.equal(deRf?.texto_depositario, 'S/N · Cemento que pidió José Luis');

    const soloRf = await listarRecepcionesSinCompra(db as unknown as SupabaseClient, {
      proyectoId: OBRA_RF,
    });
    assert.deepEqual(soloRf.map((r) => r.id).sort(), [REC_1, REC_2].sort());
  });
});

describe('mapearResultadoReintento', () => {
  it('traduce creado / ya tenía compra / error', () => {
    assert.equal(
      mapearResultadoReintento('r1', { ok: true, compraId: 'c1', yaExistia: false }).estado,
      'creada',
    );
    assert.equal(
      mapearResultadoReintento('r1', {
        ok: false,
        error: 'La recepción ya tiene compra contable vinculada.',
        yaSincronizada: true,
        compraId: 'c9',
      }).estado,
      'ya_tenia_compra',
    );
    assert.equal(
      mapearResultadoReintento('r1', { ok: false, error: 'sin líneas' }).estado,
      'error',
    );
  });
});

describe('reintentarContabilidadRecepcionCampo (idempotencia)', () => {
  it('si ya hay compra enlazada no crea otra', async () => {
    const db = crearFakeSupabase(seedRecepciones());
    const r = await reintentarContabilidadRecepcionCampo(
      db as unknown as SupabaseClient,
      REC_CON_COMPRA,
    );
    assert.equal(r.ok, false);
    if (!r.ok) {
      assert.equal(r.yaSincronizada, true);
      assert.equal(r.compraId, 'compra-ya');
    }
  });

  it('un préstamo no genera compra', async () => {
    const db = crearFakeSupabase(seedRecepciones());
    const r = await reintentarContabilidadRecepcionCampo(
      db as unknown as SupabaseClient,
      REC_PREST,
    );
    assert.equal(r.ok, false);
    if (!r.ok) {
      assert.match(r.error, /préstamo/i);
      assert.equal(r.yaSincronizada ?? false, false);
    }
  });

  it('sin líneas válidas responde error', async () => {
    const db = crearFakeSupabase(seedRecepciones());
    const r = await reintentarContabilidadRecepcionCampo(
      db as unknown as SupabaseClient,
      REC_SIN_LINEAS,
    );
    assert.equal(r.ok, false);
    if (!r.ok) assert.match(r.error, /líneas/i);
  });
});

describe('reprocesarRecepcionesSinCompra', () => {
  it('reprocesa seleccionadas y reporta creado / ya tenía / error, sin duplicar', async () => {
    const db = crearFakeSupabase(seedRecepciones());
    const { resultados } = await reprocesarRecepcionesSinCompra(db as unknown as SupabaseClient, {
      recepcionIds: [REC_CON_COMPRA, REC_SIN_LINEAS, REC_PREST],
    });
    const porId = new Map(resultados.map((r) => [r.recepcion_id, r]));
    assert.equal(porId.get(REC_CON_COMPRA)?.estado, 'ya_tenia_compra');
    assert.equal(porId.get(REC_SIN_LINEAS)?.estado, 'error');
    assert.match(porId.get(REC_SIN_LINEAS)?.error ?? '', /líneas/i);
    assert.equal(porId.get(REC_PREST)?.estado, 'error');
    assert.match(porId.get(REC_PREST)?.error ?? '', /préstamo/i);

    const otraVez = await reprocesarRecepcionesSinCompra(db as unknown as SupabaseClient, {
      recepcionIds: [REC_CON_COMPRA],
    });
    assert.equal(otraVez.resultados[0]?.estado, 'ya_tenia_compra');
    assert.equal(
      db.tablas.ci_recepciones_campo.filter((r) => r.id === REC_CON_COMPRA).length,
      1,
    );
  });

  it('con todas=true solo toma candidatas (no préstamos ni las que ya tienen compra)', async () => {
    const db = crearFakeSupabase(seedRecepciones());
    const llamadas: string[] = [];
    const { resultados } = await reprocesarRecepcionesSinCompra(
      db as unknown as SupabaseClient,
      { todas: true, proyectoId: OBRA_RF },
      async (_s, id) => {
        llamadas.push(id);
        return {
          recepcion_id: id,
          num_doc: null,
          proveedor_nombre: null,
          estado: 'creada',
          compra_id: `compra-${id.slice(0, 8)}`,
          error: null,
        };
      },
    );
    const ids = resultados.map((r) => r.recepcion_id).sort();
    assert.deepEqual(ids, [REC_1, REC_2].sort());
    assert.deepEqual(llamadas.sort(), [REC_1, REC_2].sort());
    assert.equal(resultados.every((r) => r.estado === 'creada'), true);
    assert.equal(resultados.every((r) => r.recepcion_id !== REC_PREST), true);
  });
});
