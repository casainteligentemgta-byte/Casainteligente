import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { SupabaseClient } from '@supabase/supabase-js';
import { crearFakeSupabase } from '@/lib/telegram/testing/fakeSupabase';
import {
  buscarCompraDuplicadaParaRecepcion,
  lineasRecepcionCoincidenConCompra,
  mismoProveedorBlando,
  montoDentroDeTolerancia,
  numeroDocumentoComparable,
  palabrasClaveProveedor,
  registrarRecepcionEnlazadaACompra,
} from '@/lib/contabilidad/duplicadoRecepcionNota';

const OBRA = '11111111-1111-4111-8111-111111111111';
const OTRA_OBRA = '99999999-9999-4999-8999-999999999999';
const ALM = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3';
const OTRO_ALM = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4';
const PEGO = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const CLAVO = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const COMPRA = '5829c214-2e60-4093-9181-c872648d9754';

describe('numeroDocumentoComparable', () => {
  it('quita prefijos NE-/SN-, ceros a la izquierda y no-dígitos', () => {
    for (const n of ['00000262', 'NE-00000262', 'ne-262', '#262', 'SN-00262', ' 0000-262 ', 'NE-NE-262']) {
      assert.equal(numeroDocumentoComparable(n), '262', n);
    }
    assert.equal(numeroDocumentoComparable('F-00018627'), '18627');
  });

  it('no compara números genéricos ni generados (NE-YYYYMMDD-XXXXXXXX, internos)', () => {
    for (const n of [
      '',
      null,
      undefined,
      'S/N',
      'SN',
      'Si',
      '0',
      'NE-S/N',
      'NE-20261201-BF04603F',
      'SN-20261201-BF04603F',
      'ne-20261201-bf04603f',
      'NE-RF-20261130-001',
      'EMG-RF-20261130-003',
      'ING-20261126-abc1',
    ]) {
      assert.equal(numeroDocumentoComparable(n), null, String(n));
    }
  });
});

describe('proveedor', () => {
  it('palabras clave: sin C.A., conectores ni palabras genéricas', () => {
    assert.deepEqual(palabrasClaveProveedor('LA TIENDA DEL PINTOR PAMPATAR, C.A'), ['TIENDA', 'PINTOR']);
    assert.deepEqual(palabrasClaveProveedor('LA TIENDA DEL PINTOR PARA EL HOGAR C.A.'), ['TIENDA', 'PINTOR']);
    assert.deepEqual(palabrasClaveProveedor('Ferretería Central, C.A.'), ['CENTRAL']);
  });

  it('RIF cuando ambos tienen uno; nombre blando si no', () => {
    assert.equal(
      mismoProveedorBlando(
        { rif: 'J-30224690-3', nombre: 'LA TIENDA DEL PINTOR PAMPATAR, C.A' },
        { rif: 'J302246903', nombre: 'otro nombre' },
      ),
      true,
    );
    // RIF distinto: no coincide aunque el nombre sea igual
    assert.equal(
      mismoProveedorBlando(
        { rif: 'J302246903', nombre: 'LA TIENDA DEL PINTOR' },
        { rif: 'J111111111', nombre: 'LA TIENDA DEL PINTOR' },
      ),
      false,
    );
    // S/R no cuenta como RIF: se usa el nombre
    assert.equal(
      mismoProveedorBlando(
        { rif: 'J302246903', nombre: 'LA TIENDA DEL PINTOR PAMPATAR, C.A' },
        { rif: 'S/R', nombre: 'LA TIENDA DEL PINTOR PARA EL HOGAR C.A.' },
      ),
      true,
    );
    assert.equal(
      mismoProveedorBlando(
        { rif: null, nombre: 'LA TIENDA DEL PINTOR' },
        { rif: null, nombre: 'FERRETERIA EL TORNILLO' },
      ),
      false,
    );
    assert.equal(mismoProveedorBlando({ nombre: '' }, { nombre: 'LA TIENDA DEL PINTOR' }), false);
  });
});

describe('líneas y monto', () => {
  const compra = [{ material_id: PEGO, cantidad: 50, precio_unitario: 3 }];

  it('mismas cantidades → coincide y el monto referencia es el de la compra', () => {
    const r = lineasRecepcionCoincidenConCompra([{ material_id: PEGO, cantidad: 50 }], compra);
    assert.equal(r.coincide, true);
    assert.equal(r.montoReferencia, 150);
  });

  it('cantidad distinta, material distinto o líneas de más → no coincide', () => {
    assert.equal(lineasRecepcionCoincidenConCompra([{ material_id: PEGO, cantidad: 25 }], compra).coincide, false);
    assert.equal(lineasRecepcionCoincidenConCompra([{ material_id: CLAVO, cantidad: 50 }], compra).coincide, false);
    assert.equal(
      lineasRecepcionCoincidenConCompra(
        [
          { material_id: PEGO, cantidad: 50 },
          { material_id: CLAVO, cantidad: 1 },
        ],
        compra,
      ).coincide,
      false,
    );
    assert.equal(lineasRecepcionCoincidenConCompra([], compra).coincide, false);
  });

  it('suma líneas repetidas del mismo material', () => {
    const r = lineasRecepcionCoincidenConCompra(
      [
        { material_id: PEGO, cantidad: 20 },
        { material_id: PEGO, cantidad: 30 },
      ],
      compra,
    );
    assert.equal(r.coincide, true);
  });

  it('tolerancia de monto: 1 % o 0,05', () => {
    assert.equal(montoDentroDeTolerancia(150, 150.04), true);
    assert.equal(montoDentroDeTolerancia(150, 151.4), true);
    assert.equal(montoDentroDeTolerancia(150, 155), false);
  });
});

function dbCaso(opts?: { compra?: Record<string, unknown>; lineas?: Array<Record<string, unknown>> }) {
  return crearFakeSupabase({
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
        ingresado_almacen_at: '2026-12-07T14:40:00Z',
        created_at: '2026-12-07T14:39:00Z',
        ...opts?.compra,
      },
    ],
    contabilidad_compra_lineas: opts?.lineas ?? [
      { compra_id: COMPRA, material_id: PEGO, cantidad: 50, precio_unitario: 3 },
    ],
  });
}

const base = {
  proyectoId: OBRA,
  ubicacionId: ALM,
  numDoc: '00000262',
  proveedorNombre: 'LA TIENDA DEL PINTOR PARA EL HOGAR C.A.',
  lineas: [{ material_id: PEGO, cantidad: 50 }],
};

describe('buscarCompraDuplicadaParaRecepcion', () => {
  it('caso real: factura del canal 00000262 y luego la nota del depositario', async () => {
    const db = dbCaso();
    const dup = await buscarCompraDuplicadaParaRecepcion(db as unknown as SupabaseClient, base);
    assert.equal(dup?.id, COMPRA);
    assert.equal(dup?.invoice_number, '00000262');
  });

  it('también con el nº escrito como NE-00000262 y proveedor elegido por RIF', async () => {
    const db = dbCaso();
    db.tablas.empresas = [{ id: 'emp-1', rif: 'J-30224690-3' }];
    const dup = await buscarCompraDuplicadaParaRecepcion(db as unknown as SupabaseClient, {
      ...base,
      numDoc: 'NE-00000262',
      proveedorNombre: 'Pinturas X',
      proveedorId: 'emp-1',
    });
    assert.equal(dup?.id, COMPRA);
  });

  it('orden inverso: compra provisional FRM_NOTA (NE-00000262) y luego la misma entrega', async () => {
    const db = dbCaso({ compra: { invoice_number: 'NE-00000262', origen: 'FRM_NOTA', supplier_rif: 'S/R' } });
    const dup = await buscarCompraDuplicadaParaRecepcion(db as unknown as SupabaseClient, base);
    assert.equal(dup?.id, COMPRA);
  });

  it('no coincide: otra obra, otro almacén, otro número, otro proveedor o cantidades distintas', async () => {
    const sb = (db: ReturnType<typeof dbCaso>) => db as unknown as SupabaseClient;
    assert.equal(await buscarCompraDuplicadaParaRecepcion(sb(dbCaso()), { ...base, proyectoId: OTRA_OBRA }), null);
    assert.equal(await buscarCompraDuplicadaParaRecepcion(sb(dbCaso()), { ...base, ubicacionId: OTRO_ALM }), null);
    assert.equal(await buscarCompraDuplicadaParaRecepcion(sb(dbCaso()), { ...base, numDoc: '00000263' }), null);
    assert.equal(
      await buscarCompraDuplicadaParaRecepcion(sb(dbCaso()), { ...base, proveedorNombre: 'FERRETERIA EL TORNILLO' }),
      null,
    );
    assert.equal(
      await buscarCompraDuplicadaParaRecepcion(sb(dbCaso()), { ...base, lineas: [{ material_id: PEGO, cantidad: 10 }] }),
      null,
    );
  });

  it('no duplica si la compra existente aún no ingresó stock', async () => {
    const db = dbCaso({ compra: { ingresado_almacen_at: null } });
    assert.equal(await buscarCompraDuplicadaParaRecepcion(db as unknown as SupabaseClient, base), null);
  });

  it('ignora compras anuladas', async () => {
    const db = dbCaso({ compra: { estado: 'ANULADA' } });
    assert.equal(await buscarCompraDuplicadaParaRecepcion(db as unknown as SupabaseClient, base), null);
  });

  it('nunca compara por número si la nota o la compra llevan número generado', async () => {
    const generado = dbCaso({ compra: { invoice_number: 'NE-20261201-BF04603F' } });
    assert.equal(
      await buscarCompraDuplicadaParaRecepcion(generado as unknown as SupabaseClient, {
        ...base,
        numDoc: 'NE-20261201-BF04603F',
      }),
      null,
    );
    assert.equal(
      await buscarCompraDuplicadaParaRecepcion(dbCaso() as unknown as SupabaseClient, { ...base, numDoc: 'S/N' }),
      null,
    );
    assert.equal(
      await buscarCompraDuplicadaParaRecepcion(dbCaso() as unknown as SupabaseClient, {
        ...base,
        numDoc: 'NE-RF-20261208-001',
      }),
      null,
    );
  });

  it('un reintento con la misma clave de idempotencia no cuenta como duplicado', async () => {
    const db = dbCaso();
    db.tablas.ci_recepciones_campo = [{ id: 'rec-1', idempotency_key: 'k-1' }];
    assert.equal(
      await buscarCompraDuplicadaParaRecepcion(db as unknown as SupabaseClient, { ...base, idempotencyKey: 'k-1' }),
      null,
    );
  });

  it('falla abierto: si la lectura falla devuelve null', async () => {
    const db = crearFakeSupabase({}, { tablasAusentes: ['contabilidad_compras'] });
    assert.equal(await buscarCompraDuplicadaParaRecepcion(db as unknown as SupabaseClient, base), null);
  });
});

describe('registrarRecepcionEnlazadaACompra', () => {
  it('crea la recepción enlazada a la compra, sin tocar stock ni crear compra', async () => {
    const db = dbCaso();
    db.tablas.inventario_stock = [{ ubicacion_id: ALM, material_id: PEGO, cantidad_disponible: 50 }];
    db.tablas.inv_ubicaciones = [{ id: ALM, ci_proyecto_id: OBRA, activo: true }];
    db.tablas.ci_proyectos = [{ id: OBRA }];
    const dup = await buscarCompraDuplicadaParaRecepcion(db as unknown as SupabaseClient, base);
    assert.ok(dup);
    const r = await registrarRecepcionEnlazadaACompra(db as unknown as SupabaseClient, {
      compra: dup,
      proyectoId: OBRA,
      ubicacionId: ALM,
      proveedorNombre: base.proveedorNombre,
      numDoc: base.numDoc,
      tipoRecepcion: 'nota_entrega',
      idempotencyKey: 'k-2',
      lineas: [{ material_id: PEGO, cantidad: 50, descripcion: 'PEGO GRIS NEO' }],
    });
    assert.equal(r.ok, true);
    const rec = db.tablas.ci_recepciones_campo[0];
    assert.equal(rec.contabilidad_compra_id, COMPRA);
    assert.equal(rec.tipo, 'factura_canal'); // no queda como «nota sin conciliar»
    assert.equal(rec.idempotency_key, 'k-2');
    assert.match(String(rec.observaciones), /Duplicado evitado/);
    assert.equal(db.tablas.ci_recepciones_campo_lineas.length, 1);
    assert.equal(db.tablas.contabilidad_compras.length, 1);
    assert.equal(Number(db.tablas.inventario_stock[0].cantidad_disponible), 50);

    // reintento: misma fila
    const otra = await registrarRecepcionEnlazadaACompra(db as unknown as SupabaseClient, {
      compra: dup,
      proyectoId: OBRA,
      ubicacionId: ALM,
      proveedorNombre: base.proveedorNombre,
      numDoc: base.numDoc,
      tipoRecepcion: 'nota_entrega',
      idempotencyKey: 'k-2',
      lineas: [{ material_id: PEGO, cantidad: 50 }],
    });
    assert.deepEqual(otra, { ok: true, recepcionId: String(rec.id) });
    assert.equal(db.tablas.ci_recepciones_campo.length, 1);
  });
});
