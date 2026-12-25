import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CCO_V10_COLUMNAS,
  CCO_V10_ENCABEZADOS_CSV,
  encabezadoCsvV10AColumnaDb,
  columnaDbAEncabezadoCsvV10,
  filaCsvV10ARegistro,
  registroAFilaCsvV10,
  registrosACsvV10,
  revisarEncabezadosCsvV10,
  facturaIdDesdeFirmaBuzonV10,
  numeroCcoV10,
  booleanoCcoV10,
} from './columnasCcoV10';
import { mapRowToGastoRegistro, CCO_V10_ENCABEZADOS_CSV as REEXPORT } from './registrosGastos';

describe('CCO V10 · columnas del CSV maestro', () => {
  it('son exactamente 35 y sin repetidos', () => {
    assert.equal(CCO_V10_COLUMNAS.length, 35);
    assert.equal(new Set(CCO_V10_COLUMNAS.map((c) => c.csv)).size, 35);
    assert.equal(new Set(CCO_V10_COLUMNAS.map((c) => c.db)).size, 35);
  });

  it('incluye las 10 columnas nuevas con su nombre snake_case', () => {
    const esperado: Record<string, string> = {
      'RIF PROVEEDOR': 'rif_proveedor',
      'TELEFONO PROVEEDOR': 'telefono_proveedor',
      'BANCO / REF PAGO': 'banco_ref_pago',
      CONCILIADO_OK: 'conciliado_ok',
      'MONTO BS': 'monto_bs',
      PAGADOR: 'pagador',
      'ESTADO REEMBOLSO': 'estado_reembolso',
      REGLAS_ASIGNACION: 'reglas_asignacion',
      RECIPIENTE_VINCULADO: 'recipiente_vinculado',
      FIRMA_BUZON_V10: 'firma_buzon_v10',
    };
    for (const [csv, db] of Object.entries(esperado)) {
      assert.equal(encabezadoCsvV10AColumnaDb(csv), db, csv);
    }
  });

  it('mapea encabezados con espacios, % y / en ambos sentidos', () => {
    assert.equal(encabezadoCsvV10AColumnaDb('% BRECHA REAL'), 'porcentaje_brecha_real');
    assert.equal(encabezadoCsvV10AColumnaDb('% ADMIN'), 'porcentaje_admin');
    assert.equal(encabezadoCsvV10AColumnaDb('BANCO / REF PAGO'), 'banco_ref_pago');
    assert.equal(encabezadoCsvV10AColumnaDb('\uFEFFtasa binance'), 'tasa_binance');
    assert.equal(encabezadoCsvV10AColumnaDb('CAPÍTULO'), 'capitulo');
    assert.equal(encabezadoCsvV10AColumnaDb('COSTE TOTAL'), 'costo_total');
    assert.equal(encabezadoCsvV10AColumnaDb('monto_base_usd'), 'monto_base_usd');
    assert.equal(encabezadoCsvV10AColumnaDb('OTRA COSA'), null);
    for (const c of CCO_V10_COLUMNAS) assert.equal(columnaDbAEncabezadoCsvV10(c.db), c.csv);
  });

  it('se reexporta desde registrosGastos', () => {
    assert.deepEqual([...REEXPORT], [...CCO_V10_ENCABEZADOS_CSV]);
  });
});

describe('CCO V10 · conversión de valores', () => {
  it('números con formato venezolano, inglés y %', () => {
    assert.equal(numeroCcoV10('1.234,56'), 1234.56);
    assert.equal(numeroCcoV10('1,234.56'), 1234.56);
    assert.equal(numeroCcoV10('12,5'), 12.5);
    assert.equal(numeroCcoV10('15%'), 15);
    assert.equal(numeroCcoV10(42), 42);
    assert.equal(numeroCcoV10(''), null);
    assert.equal(numeroCcoV10('abc'), null);
  });

  it('booleanos tolerantes', () => {
    for (const v of [true, 'TRUE', 'Sí', 'SI', '1', 1, 'X']) assert.equal(booleanoCcoV10(v), true, String(v));
    for (const v of [false, 'FALSE', 'No', '0', 0]) assert.equal(booleanoCcoV10(v), false, String(v));
    assert.equal(booleanoCcoV10(''), null);
    assert.equal(booleanoCcoV10('quizá'), null);
  });
});

describe('CCO V10 · fila CSV <-> registro', () => {
  const filaCsv = {
    CLASE: 'gasto',
    FECHA: '2026-12-20',
    PROVEEDOR: 'Ferretería Ejemplo',
    'RIF PROVEEDOR': 'J-12345678-9',
    'TASA BINANCE': '58,40',
    '% BRECHA REAL': '13,95',
    '% ADMIN': '15',
    'MONTO BS': '25.625,00',
    'MONTO BASE USD': '500',
    CONCILIADO_OK: 'SI',
    PAGADOR: 'DIMAQUINAS C.A.',
    'ESTADO REEMBOLSO': 'no aplica',
    'BANCO / REF PAGO': 'Banesco Ref 998877',
    RECIPIENTE_VINCULADO: 'BOLSA ALBAÑILERIA',
    FIRMA_BUZON_V10: 'CI_FACTURA:550E8400-E29B-41D4-A716-446655440000',
    cco_row_uid: 'rf-000145',
    'COLUMNA RARA': 'x',
  };

  it('convierte una fila del CSV a snake_case', () => {
    const { registro, columnasDesconocidas } = filaCsvV10ARegistro(filaCsv);
    assert.equal(registro.clase, 'GASTO');
    assert.equal(registro.rif_proveedor, 'J-12345678-9');
    assert.equal(registro.tasa_binance, 58.4);
    assert.equal(registro.porcentaje_brecha_real, 13.95);
    assert.equal(registro.porcentaje_admin, 15);
    assert.equal(registro.monto_bs, 25625);
    assert.equal(registro.conciliado_ok, true);
    assert.equal(registro.estado_reembolso, 'NO APLICA');
    assert.equal(registro.banco_ref_pago, 'Banesco Ref 998877');
    assert.equal(registro.recipiente_vinculado, 'BOLSA ALBAÑILERIA');
    assert.equal(registro.cco_row_uid, 'rf-000145');
    assert.equal(registro.honorarios, null);
    assert.deepEqual(columnasDesconocidas, ['COLUMNA RARA']);
  });

  it('acepta también claves snake_case (JSON del endpoint)', () => {
    const { registro } = filaCsvV10ARegistro({ clase: 'INGRESO', monto_bs: 10, conciliado_ok: false });
    assert.equal(registro.clase, 'INGRESO');
    assert.equal(registro.monto_bs, 10);
    assert.equal(registro.conciliado_ok, false);
  });

  it('ida y vuelta CSV -> registro -> CSV conserva los valores', () => {
    const { registro } = filaCsvV10ARegistro(filaCsv);
    const vuelta = registroAFilaCsvV10(registro);
    assert.deepEqual(Object.keys(vuelta), [...CCO_V10_ENCABEZADOS_CSV]);
    const { registro: otra } = filaCsvV10ARegistro(vuelta);
    // cco_row_uid no es una de las 35 columnas: el CSV maestro no lo lleva.
    const { cco_row_uid: _uid, ...sinUid } = registro;
    assert.equal(_uid, 'rf-000145');
    assert.deepEqual(otra, sinUid);
    assert.equal(vuelta.CONCILIADO_OK, 'TRUE');
  });

  it('exporta CSV con 35 encabezados y escapa separadores', () => {
    const { registro } = filaCsvV10ARegistro({ ...filaCsv, DESCRIPCION: 'Cemento, 50 sacos "tipo I"' });
    const csv = registrosACsvV10([registro]);
    const [cab, fila] = csv.trim().split('\r\n');
    assert.equal(cab.split(',').length, 35);
    assert.ok(fila.includes('"Cemento, 50 sacos ""tipo I"""'));
    const conUid = registrosACsvV10([registro], { incluirUid: true, separador: ';' });
    assert.ok(conUid.startsWith(cab.replace(/,/g, ';') + ';cco_row_uid'));
  });

  it('detecta encabezados faltantes y desconocidos', () => {
    const r = revisarEncabezadosCsvV10(['CLASE', 'FECHA', 'cco_row_uid', 'EXTRA']);
    assert.equal(r.faltantes.length, 33);
    assert.deepEqual(r.desconocidos, ['EXTRA']);
    assert.equal(r.tieneUid, true);
    assert.deepEqual(revisarEncabezadosCsvV10([...CCO_V10_ENCABEZADOS_CSV]).faltantes, []);
  });

  it('lee el uuid de CI_FACTURA:<uuid>', () => {
    assert.equal(
      facturaIdDesdeFirmaBuzonV10('CI_FACTURA:550E8400-E29B-41D4-A716-446655440000'),
      '550e8400-e29b-41d4-a716-446655440000',
    );
    assert.equal(facturaIdDesdeFirmaBuzonV10('OTRA:123'), null);
    assert.equal(facturaIdDesdeFirmaBuzonV10(null), null);
  });
});

describe('CCO V10 · mapRowToGastoRegistro', () => {
  it('no agrega campos V10 si la fila no los trae (compatibilidad V4)', () => {
    const r = mapRowToGastoRegistro({ id: 1, clase: 'GASTO' });
    assert.equal('rif_proveedor' in r, false);
  });

  it('incluye los campos V10 cuando vienen de la base', () => {
    const r = mapRowToGastoRegistro({
      id: 1,
      clase: 'GASTO',
      rif_proveedor: ' J-1 ',
      conciliado_ok: true,
      monto_bs: '100.5',
      firma_buzon_v10: 'CI_FACTURA:550e8400-e29b-41d4-a716-446655440000',
      cco_row_uid: 'u1',
    });
    assert.equal(r.rif_proveedor, 'J-1');
    assert.equal(r.conciliado_ok, true);
    assert.equal(r.monto_bs, 100.5);
    assert.equal(r.firma_buzon_v10, 'CI_FACTURA:550e8400-e29b-41d4-a716-446655440000');
    assert.equal(r.cco_row_uid, 'u1');
  });
});
