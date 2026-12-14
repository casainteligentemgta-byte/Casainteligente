import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { SupabaseClient } from '@supabase/supabase-js';
import { capturarTelegram, crearFakeSupabase } from '@/lib/telegram/testing/fakeSupabase';
import { registrarViajeGranel } from '@/lib/camiones-granel/registrarViajeGranel';
import { vincularFacturaAViajesGranel } from '@/lib/camiones-granel/vincularFacturaViajesGranel';
import { resumirViajesGranel, type ViajeGranelInforme } from '@/lib/camiones-granel/cargarInformeCamiones';

const OBRA = 'e45497e0-5c4f-41dc-bc68-aa2274b1e100';
const ALM = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1';
const MAT = '11111111-1111-4111-8111-111111111111';
const CLAVE = '33333333-3333-4333-8333-333333333333';
const COMPRA = '5829c214-2e60-4093-9181-c872648d9754';

function dbBase() {
  const rpcLlamadas: string[] = [];
  const db = crearFakeSupabase({
    ci_proyectos: [{ id: OBRA, nombre: 'Rancho Flamboyant', entidad_id: 'ent-1' }],
    inv_ubicaciones: [
      { id: ALM, ci_proyecto_id: OBRA, nombre: 'Almacén obra', activo: true, tipo: 'almacen_central' },
    ],
    global_inventory: [{ id: MAT, name: 'Arena integral', unit: 'M3' }],
    inventario_stock: [{ ubicacion_id: ALM, material_id: MAT, cantidad_disponible: 0 }],
    ci_camiones_granel: [],
    ci_viajes_granel: [],
    ci_recepciones_campo: [],
    ci_recepciones_campo_lineas: [],
    contabilidad_compras: [{ id: COMPRA }],
    perfiles: [],
    employees: [],
  });
  db.rpc = async (nombre: string) => {
    rpcLlamadas.push(nombre);
    if (nombre === 'ci_registrar_ingreso_manual_campo') {
      const rec = {
        id: `rec-${rpcLlamadas.length}`,
        proyecto_id: OBRA,
        ubicacion_id: ALM,
        tipo: 'nota_entrega',
      };
      db.tablas.ci_recepciones_campo.push(rec);
      const stock = db.tablas.inventario_stock.find(
        (s) => String(s.ubicacion_id) === ALM && String(s.material_id) === MAT,
      );
      if (stock) stock.cantidad_disponible = Number(stock.cantidad_disponible) + 12;
      return { data: rec.id, error: null };
    }
    return { data: null, error: { message: `rpc ${nombre} no soportado` } };
  };
  return { db, rpcLlamadas };
}

const params = {
  proyectoId: OBRA,
  ubicacionId: ALM,
  placa: 'ABC-12D',
  materialId: MAT,
  materialNombre: 'Arena integral',
  m3: 12,
  proveedorNombre: 'Cantera Guarame',
  fotoPlacaPath: 'camiones-granel/k/placa.jpg',
  fotoCamionPath: 'camiones-granel/k/camion.jpg',
  fotoMaterialPath: 'camiones-granel/k/material.jpg',
  idempotencyKey: CLAVE,
  chatId: '900',
};

describe('registrarViajeGranel: stock una sola vez', () => {
  let telegram: ReturnType<typeof capturarTelegram>;
  beforeEach(() => {
    telegram = capturarTelegram();
  });
  afterEach(() => telegram.restaurar());

  it('el alta llama al RPC una vez y suma stock; reintento con la misma clave no duplica', async () => {
    const { db, rpcLlamadas } = dbBase();
    const r1 = await registrarViajeGranel(db as unknown as SupabaseClient, params);
    assert.equal(r1.ok, true);
    if (!r1.ok) return;
    assert.equal(rpcLlamadas.filter((n) => n === 'ci_registrar_ingreso_manual_campo').length, 1);
    assert.equal(Number(db.tablas.inventario_stock[0].cantidad_disponible), 12);
    assert.equal(db.tablas.ci_viajes_granel.length, 1);
    assert.equal(db.tablas.ci_viajes_granel[0].stock_aplicado, true);
    assert.equal(db.tablas.ci_viajes_granel[0].placa, 'ABC12D');

    const r2 = await registrarViajeGranel(db as unknown as SupabaseClient, params);
    assert.equal(r2.ok, true);
    if (!r2.ok) return;
    assert.equal(r2.yaExistia, true);
    assert.equal(rpcLlamadas.filter((n) => n === 'ci_registrar_ingreso_manual_campo').length, 1);
    assert.equal(Number(db.tablas.inventario_stock[0].cantidad_disponible), 12);
    assert.equal(db.tablas.ci_viajes_granel.length, 1);
  });

  it('vincular factura a viajes no llama al RPC ni suma stock', async () => {
    const { db, rpcLlamadas } = dbBase();
    const r1 = await registrarViajeGranel(db as unknown as SupabaseClient, params);
    assert.equal(r1.ok, true);
    if (!r1.ok) return;
    const antes = Number(db.tablas.inventario_stock[0].cantidad_disponible);
    const rpcAntes = rpcLlamadas.length;

    const vinculo = await vincularFacturaAViajesGranel(db as unknown as SupabaseClient, {
      viajeIds: [r1.viajeId],
      contabilidadCompraId: COMPRA,
    });
    assert.equal(vinculo.ok, true);
    if (!vinculo.ok) return;
    assert.equal(vinculo.actualizados, 1);
    assert.equal(rpcLlamadas.length, rpcAntes);
    assert.equal(Number(db.tablas.inventario_stock[0].cantidad_disponible), antes);
    assert.equal(db.tablas.ci_viajes_granel[0].factura_vinculada_id, COMPRA);
    assert.equal(db.tablas.ci_viajes_granel[0].stock_aplicado, true);
  });

  it('bloquea duplicado reciente sin override', async () => {
    const { db, rpcLlamadas } = dbBase();
    const primero = await registrarViajeGranel(db as unknown as SupabaseClient, params);
    assert.equal(primero.ok, true);
    const segundo = await registrarViajeGranel(db as unknown as SupabaseClient, {
      ...params,
      idempotencyKey: '44444444-4444-4444-8444-444444444444',
    });
    assert.equal(segundo.ok, false);
    if (segundo.ok) return;
    assert.ok(segundo.duplicado);
    assert.equal(rpcLlamadas.filter((n) => n === 'ci_registrar_ingreso_manual_campo').length, 1);

    const override = await registrarViajeGranel(db as unknown as SupabaseClient, {
      ...params,
      idempotencyKey: '55555555-5555-4555-8555-555555555555',
      overrideDuplicado: true,
    });
    assert.equal(override.ok, true);
    assert.equal(rpcLlamadas.filter((n) => n === 'ci_registrar_ingreso_manual_campo').length, 2);
  });
});

describe('resumen de informe de camiones', () => {
  it('agrupa viajes y m³ por material, obra, proveedor y placa', () => {
    const viajes: ViajeGranelInforme[] = [
      {
        id: '1',
        createdAt: '2026-12-14T12:00:00Z',
        fecha: '2026-12-14',
        proyectoId: OBRA,
        obra: 'Rancho',
        ubicacion: 'Almacén',
        placa: 'ABC12D',
        material: 'Arena integral',
        materialId: MAT,
        m3: 12,
        proveedor: 'Guarame',
        fotoPlacaUrl: null,
        fotoCamionUrl: null,
        fotoMaterialUrl: null,
        recepcionCampoId: null,
        facturaVinculadaId: null,
      },
      {
        id: '2',
        createdAt: '2026-12-14T13:00:00Z',
        fecha: '2026-12-14',
        proyectoId: OBRA,
        obra: 'Rancho',
        ubicacion: 'Almacén',
        placa: 'ABC12D',
        material: 'Arena integral',
        materialId: MAT,
        m3: 10,
        proveedor: 'Guarame',
        fotoPlacaUrl: null,
        fotoCamionUrl: null,
        fotoMaterialUrl: null,
        recepcionCampoId: null,
        facturaVinculadaId: null,
      },
    ];
    const r = resumirViajesGranel(viajes);
    assert.equal(r.resumen.viajes, 2);
    assert.equal(r.resumen.m3, 22);
    assert.equal(r.porMaterial[0]?.m3, 22);
    assert.equal(r.porPlaca[0]?.viajes, 2);
    assert.equal(r.porProveedor[0]?.etiqueta, 'Guarame');
  });
});
