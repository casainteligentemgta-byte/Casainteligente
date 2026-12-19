import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { MOCK_MEDICIONES_HOY, MOCK_OBRA, MOCK_PARTIDAS } from './mockObra';
import {
  filasExcelMediciones,
  filasExcelObra,
  filasExcelPartidas,
  nombreArchivoValuacion,
  resumenValuacion,
} from './exportarValuacion';
import { buildValuacionPrintHtml } from './valuacionPrintHtml';
import type { MedicionControl } from './tipos';

const mediciones: MedicionControl[] = MOCK_MEDICIONES_HOY.map((m, i) => ({
  client_uuid: `seed-${i}`,
  obra_id: MOCK_OBRA.id,
  partida_id: m.partida_id,
  fecha: '2026-12-19',
  cantidad_medida: m.cantidad_medida,
  observacion: '',
  precio_unitario: m.precio_unitario,
}));

describe('export valuación control de obra', () => {
  it('resumen coincide con bruto 536 y neto 375,20 (retención 10 + anticipo 20)', () => {
    const r = resumenValuacion({ obra: MOCK_OBRA, partidas: MOCK_PARTIDAS, mediciones });
    assert.equal(r.brutoMediciones, 536);
    assert.equal(r.netoUsd, 375.2);
    assert.equal(r.retencionUsd, 53.6);
    assert.equal(r.anticipoUsd, 107.2);
    assert.ok(r.pctFisico > 0);
  });

  it('filas excel incluyen saldo, % contrato y metadatos de obra', () => {
    const partidas = filasExcelPartidas(MOCK_PARTIDAS);
    const cam = partidas.find((p) => p.Código === 'CAM-01');
    assert.ok(cam);
    assert.equal(cam['Saldo disp.'], 7);
    assert.equal(cam.Unidad, 'UND');
    const r = resumenValuacion({ obra: MOCK_OBRA, partidas: MOCK_PARTIDAS, mediciones });
    const meta = filasExcelObra(MOCK_OBRA, r, 'hoy');
    assert.equal(meta.find((f) => f.Campo === 'Obra')?.Valor, MOCK_OBRA.nombre);
    assert.equal(filasExcelMediciones(MOCK_PARTIDAS, mediciones).length, 2);
  });

  it('HTML imprimible incluye valuación, deducciones y partidas', () => {
    const html = buildValuacionPrintHtml({
      obra: MOCK_OBRA,
      partidas: MOCK_PARTIDAS,
      mediciones,
      generadoAt: '19 dic 2026',
    });
    assert.match(html, /Valuación de avance/);
    assert.match(html, /CAM-01/);
    assert.match(html, /retención/);
    assert.match(html, /anticipo/);
    assert.equal(nombreArchivoValuacion('Residencia Los Palos Grandes', 'xlsx'), 'valuacion-residencia-los-palos-grandes.xlsx');
  });
});
