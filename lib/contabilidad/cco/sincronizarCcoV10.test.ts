import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  CCO_V10_COLUMNAS_44,
  csvV10AObjetos,
  leerCsvV10,
  normalizarLoteV10,
  fechaV10,
  numeroV10,
  campoV10DesdeClave,
} from './sincronizarCcoV10';

const csvArchivo = readFileSync(join(__dirname, 'fixtures', 'cco_v10_muestra_real.csv'), 'utf8');
// La muestra real viene en UTF-8 con BOM; se asegura el BOM aquí por si el archivo se guardó sin él.
const csv = csvArchivo.charCodeAt(0) === 0xfeff ? csvArchivo : '﻿' + csvArchivo;
const muestra = csvV10AObjetos(csv);

describe('CCO V10 · muestra real (13 filas, 44 columnas)', () => {
  it('con BOM, reconoce los 44 encabezados en el orden real', () => {
    assert.equal(csv.charCodeAt(0), 0xfeff);
    assert.equal(muestra.encabezados.length, 44);
    assert.deepEqual(muestra.encabezados, CCO_V10_COLUMNAS_44.map((c) => c.csv));
    assert.equal(muestra.filas.length, 13);
  });

  it('todas las columnas del CSV real se reconocen (encabezado o snake_case)', () => {
    for (const c of CCO_V10_COLUMNAS_44) {
      assert.equal(campoV10DesdeClave(c.csv)?.db, c.db, c.csv);
      assert.equal(campoV10DesdeClave(c.db)?.db, c.db, c.db);
    }
    assert.equal(campoV10DesdeClave('mes_año')?.db, 'mes_anio');
  });

  it('respeta comillas RFC-4180 en DESCRIPCION con coma', () => {
    const f = muestra.filas.find((x) => x.CCO_ROW_UID === '50aac585-24aa-429a-870c-e1588530b5b8');
    assert.equal(f?.DESCRIPCION, 'PLOMERIA Y EQUIPOS PARA EL JACUZZI, MODULO C');
    assert.deepEqual(leerCsvV10('a,"b ""x"", c",d')[0], ['a', 'b "x", c', 'd']);
  });

  it('normaliza las 13 filas sin errores', () => {
    const r = normalizarLoteV10(muestra.filas);
    assert.deepEqual(r.errores, []);
    assert.equal(r.filas.length, 13);
    const clases = r.filas.reduce<Record<string, number>>((a, f) => {
      a[String(f.clase)] = (a[String(f.clase)] ?? 0) + 1;
      return a;
    }, {});
    assert.deepEqual(clases, { GASTO: 6, INGRESO: 2, CONTRATO: 3, PRESUPUESTO_METADATA: 2 });
  });

  it('FECHA: toma los primeros 10 caracteres en los tres formatos', () => {
    const r = normalizarLoteV10(muestra.filas);
    assert.equal(r.filas[0].fecha, '2026-08-14');
    assert.equal(r.filas[3].fecha, '2026-02-13');
    assert.equal(r.filas[11].fecha, '2026-12-25');
    assert.equal(fechaV10('2026-12-25 07:02:45.655743'), '2026-12-25');
    assert.equal(fechaV10(''), null);
    assert.equal(fechaV10('31/12/2026'), undefined);
    assert.equal(fechaV10('2026-02-30'), undefined);
  });

  it('CONCILIADO_OK se conserva como texto (vacío, APROBADO_EXCEL)', () => {
    const r = normalizarLoteV10(muestra.filas);
    assert.equal(r.filas[0].conciliado_ok, null);
    assert.equal(r.filas[3].conciliado_ok, 'APROBADO_EXCEL');
    const extra = normalizarLoteV10([
      { CLASE: 'GASTO', CONCILIADO_OK: 'True', CCO_ROW_UID: '11111111-1111-4111-8111-111111111111' },
      { CLASE: 'GASTO', CONCILIADO_OK: false, CCO_ROW_UID: '22222222-2222-4222-8222-222222222222' },
    ]);
    assert.equal(extra.filas[0].conciliado_ok, 'True');
    assert.equal(extra.filas[1].conciliado_ok, 'False');
  });

  it('números con punto decimal y vacíos', () => {
    const r = normalizarLoteV10(muestra.filas);
    assert.equal(r.filas[0].monto_bs, 84817.854);
    assert.equal(r.filas[2].porcentaje_dist_real, 100);
    assert.equal(r.filas[0].monto_factura_orig, null);
    assert.equal(r.filas[11].porcentaje_brecha_real, null);
    assert.equal(r.filas[6].monto_bs, 9354800);
    assert.equal(numeroV10('abc'), undefined);
  });

  it('guarda las columnas nuevas de las 44 (EMPRESA, OBRA, MES_AÑO, ADMINISTRADORA, FECHA_INICIO_OBRA, ADMIN_PCT_GLOBAL)', () => {
    const r = normalizarLoteV10(muestra.filas);
    const f = r.filas[2];
    assert.equal(f.empresa, 'LUIS AZMOUZ');
    assert.equal(f.obra, 'RANCHO FLAMBOYANT');
    assert.equal(f.mes_anio, '03-2026');
    assert.equal(f.monto_factura_orig, 2000);
    assert.equal(f.administradora, 'DIMAQUINAS C.A.');
    assert.equal(f.fecha_inicio_obra, '09/02/2026');
    assert.equal(f.admin_pct_global, 15);
    assert.equal(f.recipiente_vinculado, 'DEPOSITO POR ASIGNAR - MARYEXCI OROPEZA');
    assert.equal(f.cco_row_uid, '83c08c4b-ff47-4c23-8fe9-a48c3b6051a1');
  });

  it('acepta también claves snake_case (mismo resultado)', () => {
    const a = normalizarLoteV10([muestra.filas[0]]);
    const snake: Record<string, unknown> = {};
    for (const c of CCO_V10_COLUMNAS_44) snake[c.db] = muestra.filas[0][c.csv];
    const b = normalizarLoteV10([snake]);
    assert.deepEqual(b.filas, a.filas);
  });
});

describe('CCO V10 · validación de filas', () => {
  it('rechaza CCO_ROW_UID faltante, inválido o repetido', () => {
    const r = normalizarLoteV10([
      { CLASE: 'GASTO' },
      { CLASE: 'GASTO', CCO_ROW_UID: 'no-uuid' },
      { CLASE: 'GASTO', CCO_ROW_UID: '11111111-1111-4111-8111-111111111111' },
      { CLASE: 'GASTO', cco_row_uid: '11111111-1111-4111-8111-111111111111' },
    ]);
    assert.deepEqual(r.errores.map((e) => e.indice), [0, 1, 3]);
  });

  it('rechaza CLASE desconocida y avisa de AUDITORIA', () => {
    const r = normalizarLoteV10([
      { CLASE: 'OTRA', CCO_ROW_UID: '11111111-1111-4111-8111-111111111111' },
      { CLASE: 'AUDITORIA', CCO_ROW_UID: '22222222-2222-4222-8222-222222222222' },
    ]);
    assert.equal(r.errores.length, 1);
    assert.equal(r.errores[0].campo, 'CLASE');
    assert.ok(r.advertencias.some((a) => a.mensaje.includes('AUDITORIA')));
  });

  it('avisa de columnas desconocidas sin fallar', () => {
    const r = normalizarLoteV10([
      { CLASE: 'GASTO', CCO_ROW_UID: '11111111-1111-4111-8111-111111111111', RARA: 'x' },
    ]);
    assert.equal(r.errores.length, 0);
    assert.ok(r.advertencias.some((a) => a.mensaje.includes('RARA')));
  });
});
