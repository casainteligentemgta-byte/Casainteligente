import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import {
  buscarEnlacePrestacionesEnHtml,
  fuenteTasaBcv,
  mesAnteriorCaracas,
  parseFechaGaceta,
  parseLibroPrestacionesBcv,
  parsePorcentaje,
} from './bcvPrestacionesTasas';
import { planificarSyncTasas } from './bcvPrestacionesTasasSync';

function libro(filas: unknown[][], titulo = 'TASA DE INTERÉS APLICABLE AL CÁLCULO DE LOS INTERESES SOBRE PRESTACIONES SOCIALES '): Buffer {
  const aoa: unknown[][] = [
    [],
    ['BANCO CENTRAL DE VENEZUELA'],
    [titulo],
    ['(Porcentajes)'],
    [],
    [null, null, 'GACETA OFICIAL', null, 'Promedio entre   Activa y Pasiva 2/', 'Activa 1/'],
    [null, null, 'Número', 'Fecha'],
    [],
    ...filas,
    [],
    ['1/ nota al pie'],
    ['FIN'],
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), '2020 - 19 jun 1997');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

describe('tasas de interés BCV sobre prestaciones', () => {
  it('lee años, meses, promedio, activa y gaceta', () => {
    const buf = libro([
      [2026],
      ['Octubre', null, 43510, new Date(Date.UTC(2026, 10, 26)), 52.39, 58.78],
      ['Septiembre ', null, 43481, '16/10/2026', '52,43', 58.86],
      [2025],
      ['Diciembre', null, 43302, 46045, 47.3, 58.59],
      ['Noviembre'],
    ]);
    const p = parseLibroPrestacionesBcv(buf);
    assert.equal(p.tasas.length, 3);
    assert.deepEqual(
      p.tasas.map((t) => [t.anio, t.mes, t.tasa_promedio, t.tasa_activa, t.gaceta_numero]),
      [
        [2026, 10, 52.39, 58.78, '43510'],
        [2026, 9, 52.43, 58.86, '43481'],
        [2025, 12, 47.3, 58.59, '43302'],
      ],
    );
    assert.equal(p.tasas[0].gaceta_fecha, '2026-11-26');
    assert.equal(p.tasas[1].gaceta_fecha, '2026-10-16');
    assert.equal(fuenteTasaBcv(p.tasas[0]), 'BCV (descarga automática 1_3_18.xlsx) · G.O. 43.510 del 26/11/2026');
  });

  it('rechaza un archivo que no es la tabla de prestaciones', () => {
    assert.throws(() => parseLibroPrestacionesBcv(libro([[2026], ['Enero', null, 1, null, 10, 12]], 'OTRA TABLA')));
  });

  it('encuentra el enlace de la fila Prestaciones sociales', () => {
    const html = `<table><tr><td>Tasa de interés. Refinanciamiento.</td><td><a href="https://www.bcv.org.ve/sites/default/files/x.xls">x</a></td></tr>
      <tr><td>Tasa de interés. Prestaciones sociales.</td><td></td><td><span class="file"><a href="https://www.bcv.org.ve/sites/default/files/GEE%20-%20Tasas%20de%20Interes/1_3_18.xlsx">d</a></span></td></tr></table>`;
    assert.equal(
      buscarEnlacePrestacionesEnHtml(html),
      'https://www.bcv.org.ve/sites/default/files/GEE%20-%20Tasas%20de%20Interes/1_3_18.xlsx',
    );
    assert.equal(buscarEnlacePrestacionesEnHtml('<html></html>'), null);
    assert.equal(
      buscarEnlacePrestacionesEnHtml('<tr><td>Prestaciones sociales</td><td><a href="https://malo.com/a.xlsx">x</a></td></tr>'),
      null,
    );
  });

  it('parsea porcentajes y fechas', () => {
    assert.equal(parsePorcentaje('47,46'), 47.46);
    assert.equal(parsePorcentaje('47.46 %'), 47.46);
    assert.equal(parsePorcentaje(''), null);
    assert.equal(parseFechaGaceta('30/01/2025'), '2025-01-30');
  });

  it('mes anterior en hora de Caracas', () => {
    assert.deepEqual(mesAnteriorCaracas(new Date('2026-12-23T15:00:00Z')), { anio: 2026, mes: 11 });
    assert.deepEqual(mesAnteriorCaracas(new Date('2027-01-01T02:00:00Z')), { anio: 2026, mes: 11 });
    assert.deepEqual(mesAnteriorCaracas(new Date('2027-01-01T05:00:00Z')), { anio: 2026, mes: 12 });
  });

  it('planifica: inserta faltantes, corrige solo automáticas y respeta manuales', () => {
    const bcv = [
      { anio: 2026, mes: 10, tasa_promedio: 52.39, tasa_activa: 58.78, gaceta_numero: '43510', gaceta_fecha: '2026-11-26' },
      { anio: 2026, mes: 9, tasa_promedio: 52.43, tasa_activa: 58.86, gaceta_numero: null, gaceta_fecha: null },
      { anio: 2026, mes: 8, tasa_promedio: 47.46, tasa_activa: 58.93, gaceta_numero: null, gaceta_fecha: null },
      { anio: 2026, mes: 7, tasa_promedio: 47.52, tasa_activa: 59.04, gaceta_numero: null, gaceta_fecha: null },
    ];
    const ex = [
      { anio: 2026, mes: 9, tasa_promedio: '52.4300', tasa_activa: '58.8600', fuente: 'BCV (descarga automática 1_3_18.xlsx)' },
      { anio: 2026, mes: 8, tasa_promedio: 40, tasa_activa: null, fuente: 'BCV (descarga automática 1_3_18.xlsx)' },
      { anio: 2026, mes: 7, tasa_promedio: 41, tasa_activa: null, fuente: 'Carga manual (BCV)' },
    ];
    const p = planificarSyncTasas(bcv, ex);
    assert.deepEqual(p.insertar.map((f) => f.mes), [10]);
    assert.deepEqual(p.actualizar.map((f) => f.mes), [8]);
    assert.equal(p.sinCambios, 1);
    assert.equal(p.manuales, 1);
    const p2 = planificarSyncTasas(bcv, ex, { sobrescribirManuales: true });
    assert.deepEqual(p2.actualizar.map((f) => f.mes), [8, 7]);
  });
});
