import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { SupabaseClient } from '@supabase/supabase-js';
import { capturarTelegram, crearFakeSupabase } from '@/lib/telegram/testing/fakeSupabase';
import { manejarCallbackIngresoManual } from '@/lib/telegram/ingresoManualTelegram';

const CHAT = '8974680668';
const OBRA = 'e45497e0-5c4f-41dc-bc68-aa2274b1e100';
const ALM = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1';
const PEGO = '11111111-1111-4111-8111-111111111111';
const COMPRA = '5829c214-2e60-4093-9181-c872648d9754';
const CLAVE = '33333333-3333-4333-8333-333333333333';

function dbNota(opts: { numDoc: string; compraIngresada?: boolean; cantidad?: number }) {
  const rpcLlamadas: string[] = [];
  const db = crearFakeSupabase({
    ci_telegram_estados: [
      {
        chat_id: CHAT,
        contexto: 'entrada_obra',
        proyecto_id: OBRA,
        pending_factura_id: null,
        metadata: {
          flujo: 'nota_entrega_ingreso',
          paso: 'confirmar',
          ubicacion_id: ALM,
          ubicacion_nombre: 'Almacén Rancho Flamboyant',
          proveedor_nombre: 'LA TIENDA DEL PINTOR PARA EL HOGAR C.A.',
          num_doc: opts.numDoc,
          recepcion_campo_idempotency_key: CLAVE,
          fotos_storage_paths: ['telegram/nota.jpg'],
          soporte_storage_path: 'telegram/nota.jpg',
          lineas: [
            {
              material_id: PEGO,
              material_nombre: 'PEGO GRIS NEO',
              unidad: 'UND',
              cantidad: opts.cantidad ?? 50,
              forma_ingreso: 'con_nota',
            },
          ],
        },
      },
    ],
    ci_proyectos: [{ id: OBRA, nombre: 'Rancho Flamboyant' }],
    inv_ubicaciones: [{ id: ALM, ci_proyecto_id: OBRA, nombre: 'Almacén Rancho Flamboyant', activo: true }],
    contabilidad_compras: [
      {
        id: COMPRA,
        purchase_invoice_id: 'inv-1',
        invoice_number: '00000262',
        supplier_rif: 'J302246903',
        supplier_name: 'LA TIENDA DEL PINTOR PAMPATAR, C.A',
        proyecto_id: OBRA,
        ubicacion_destino_id: ALM,
        total_amount: 150,
        origen: 'TELEGRAM',
        fecha: '2026-12-07',
        ingresado_almacen_at: opts.compraIngresada === false ? null : '2026-12-07T14:40:00Z',
        created_at: '2026-12-07T14:39:00Z',
      },
    ],
    contabilidad_compra_lineas: [{ compra_id: COMPRA, material_id: PEGO, cantidad: 50, precio_unitario: 3 }],
    inventario_stock: [{ ubicacion_id: ALM, material_id: PEGO, cantidad_disponible: 50 }],
  });
  const original = db.rpc;
  db.rpc = async (nombre: string, args?: unknown) => {
    rpcLlamadas.push(nombre);
    return original(nombre, args);
  };
  return { db, rpcLlamadas };
}

describe('ingreso Telegram: antiduplicado de notas de entrega', () => {
  let telegram: ReturnType<typeof capturarTelegram>;
  beforeEach(() => {
    telegram = capturarTelegram();
  });
  afterEach(() => telegram.restaurar());

  it('misma entrega que una factura ya ingresada: enlaza, no suma stock ni crea compra', async () => {
    const { db, rpcLlamadas } = dbNota({ numDoc: '00000262' });
    const handled = await manejarCallbackIngresoManual(db as unknown as SupabaseClient, {
      chatId: CHAT,
      callbackId: 'cb-ok',
      data: 'im:conf:ok',
    });
    assert.equal(handled, true);
    assert.equal(rpcLlamadas.includes('ci_registrar_ingreso_manual_campo'), false);
    assert.equal(db.tablas.contabilidad_compras.length, 1);
    assert.equal(Number(db.tablas.inventario_stock[0].cantidad_disponible), 50);
    const rec = db.tablas.ci_recepciones_campo[0];
    assert.equal(rec.contabilidad_compra_id, COMPRA);
    assert.equal(rec.idempotency_key, CLAVE);
    const textos = telegram.enviados.map((e) => String(e.text ?? '')).join('\n');
    assert.match(textos, /no se duplicó el stock/i);
    assert.match(textos, /00000262/);
  });

  it('si la cantidad es distinta (entrega parcial) sigue el camino normal', async () => {
    const { db, rpcLlamadas } = dbNota({ numDoc: '00000262', cantidad: 20 });
    await manejarCallbackIngresoManual(db as unknown as SupabaseClient, {
      chatId: CHAT,
      callbackId: 'cb-ok',
      data: 'im:conf:ok',
    });
    assert.equal(rpcLlamadas.includes('ci_registrar_ingreso_manual_campo'), true);
  });

  it('si la compra existente aún no ingresó stock, sigue el camino normal', async () => {
    const { db, rpcLlamadas } = dbNota({ numDoc: '00000262', compraIngresada: false });
    await manejarCallbackIngresoManual(db as unknown as SupabaseClient, {
      chatId: CHAT,
      callbackId: 'cb-ok',
      data: 'im:conf:ok',
    });
    assert.equal(rpcLlamadas.includes('ci_registrar_ingreso_manual_campo'), true);
  });
});
