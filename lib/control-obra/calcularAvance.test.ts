import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  avanceBrutoDia,
  avanceBrutoLinea,
  avanceNetoDia,
  porcentajeContrato,
  porcentajeFisicoObra,
  roundControlObra,
  saldoDisponible,
} from './calcularAvance';
import { MOCK_MEDICIONES_HOY, MOCK_OBRA, MOCK_PARTIDAS } from './mockObra';

describe('control_obra fórmulas (paridad SQL 423)', () => {
  it('saldo_disponible = contratada - acumulada', () => {
    assert.equal(saldoDisponible(12, 5), 7);
    assert.equal(saldoDisponible(12, 12), 0);
    assert.equal(saldoDisponible(80, 32), 48);
  });

  it('porcentaje_contrato es 0 si contratada ≤ 0', () => {
    assert.equal(porcentajeContrato(0, 4), 0);
    assert.equal(porcentajeContrato(-1, 1), 0);
    assert.equal(porcentajeContrato(12, 5), roundControlObra((5 / 12) * 100));
  });

  it('avance_bruto_dia = SUM(cantidad_medida * precio_unitario)', () => {
    assert.equal(avanceBrutoLinea(2, 180), 360);
    assert.equal(avanceBrutoDia(MOCK_MEDICIONES_HOY), 360 + 176);
  });

  it('avance_neto_dia descuenta retención + anticipo', () => {
    const bruto = 536;
    const neto = avanceNetoDia(bruto, MOCK_OBRA.porcentaje_retencion, MOCK_OBRA.porcentaje_anticipo);
    assert.equal(neto, roundControlObra(536 * (1 - 30 / 100)));
    assert.equal(neto, 375.2);
  });

  it('muestra sin costo (0% + 0%) deja neto = bruto', () => {
    assert.equal(avanceNetoDia(100, 0, 0), 100);
  });

  it('% físico de la obra mock es ponderado por precio', () => {
    const pct = porcentajeFisicoObra(MOCK_PARTIDAS);
    const contratado = MOCK_PARTIDAS.reduce((a, p) => a + p.cantidad_contratada * p.precio_unitario, 0);
    const acumulado = MOCK_PARTIDAS.reduce((a, p) => a + p.cantidad_acumulada * p.precio_unitario, 0);
    assert.equal(pct, roundControlObra((acumulado / contratado) * 100));
    assert.ok(pct > 0 && pct < 100);
  });
});
