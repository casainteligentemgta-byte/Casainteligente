/**
 * Ejecutar: npx tsx --test lib/nomina/calcularRecargos.test.ts
 *
 * Ejemplo documentado (ayudante homologado 2026, diario Bs 2.256,84, jornada 8 h, tasa 200):
 *   hora = 2.256,84 / 8 = 282,11
 *   4 h extra × 1,50 = 1.692,66
 *   3 h nocturnas × 0,30 = 253,90
 *   1 feriado × 1,50 × diario = 3.385,26
 *   1 descanso trabajado igual = 3.385,26
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { calcularRecargos } from './calcularRecargos';
import { CONFIG_NOMINA_LEGAL_2026, recargoEfectivo } from './configNominaLegal';
import { roundHalfUp2 } from './redondeoBcv';

const DIARIO = 2256.84;
const TASA = 200;

describe('recargoEfectivo', () => {
  it('usa el mayor entre LOTTT y convenio', () => {
    assert.equal(recargoEfectivo(0.5, 0.75), 0.75);
    assert.equal(recargoEfectivo(0.5, 0.4), 0.5);
  });
});

describe('calcularRecargos', () => {
  it('horas extra, nocturno, feriado y descanso con cifras fijas', () => {
    const r = calcularRecargos({
      diarioVes: DIARIO,
      tasaBcvPago: TASA,
      horasExtra: 4,
      horasNocturnas: 3,
      diasFeriadoTrabajados: 1,
      diasDescansoTrabajado: 1,
      config: CONFIG_NOMINA_LEGAL_2026,
    });
    const hora = roundHalfUp2(DIARIO / 8);
    assert.equal(hora, 282.11);
    assert.equal(r.horaVes, 282.11);
    assert.equal(r.extraVes, 1692.66);
    assert.equal(r.nocturnoVes, 253.9);
    assert.equal(r.feriadoVes, 3385.26);
    assert.equal(r.descansoVes, 3385.26);
    assert.equal(r.totalVes, roundHalfUp2(1692.66 + 253.9 + 3385.26 + 3385.26));
    assert.equal(r.lineas.length, 4);
    assert.ok(r.lineas.every((l) => l.salarial));
  });

  it('sin asistencia extra no genera líneas', () => {
    const r = calcularRecargos({ diarioVes: DIARIO, tasaBcvPago: TASA });
    assert.equal(r.totalVes, 0);
    assert.equal(r.lineas.length, 0);
  });

  it('convenio más alto que LOTTT se aplica', () => {
    const r = calcularRecargos({
      diarioVes: 1000,
      tasaBcvPago: 100,
      horasExtra: 1,
      config: { ...CONFIG_NOMINA_LEGAL_2026, recargo_hora_extra_convenio: 0.75 },
    });
    // hora = 125; 125 × 1.75 = 218.75
    assert.equal(r.recargoExtra, 0.75);
    assert.equal(r.extraVes, 218.75);
  });
});
