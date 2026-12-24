/**
 * Ejecutar: npx tsx --test lib/nomina/nominaOficinaPeriodo.test.ts
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG_NOMINA_LEGAL_2026 as C } from './configNominaLegal';
import { calcularNominaOficinaSemanal } from './nominaOficinaSemanal';
import {
  calcularNominaOficinaPeriodo,
  moverPeriodoOficina,
  periodoOficina,
  salarioMensualFichaOficina,
} from './nominaOficinaPeriodo';

const TASA = 948.9664;

describe('períodos de oficina', () => {
  it('quincenas', () => {
    const a = periodoOficina('quincenal', '2026-12-10');
    assert.equal(a.inicio, '2026-12-01');
    assert.equal(a.fin, '2026-12-15');
    assert.equal(a.clave, '2026-12-Q1');
    assert.equal(a.fraccionMes, 0.5);
    const b = periodoOficina('quincenal', '2026-12-24');
    assert.equal(b.inicio, '2026-12-16');
    assert.equal(b.fin, '2026-12-31');
    assert.equal(b.semanas, 2);
    assert.equal(moverPeriodoOficina(b, 1), '2027-01-01');
    assert.equal(moverPeriodoOficina(a, -1), '2026-11-30');
  });
  it('semana y mes', () => {
    const s = periodoOficina('semanal', '2026-12-24');
    assert.equal(s.inicio, '2026-12-21');
    assert.equal(s.fin, '2026-12-27');
    const m = periodoOficina('mensual', '2026-02-10');
    assert.equal(m.fin, '2026-02-28');
    assert.equal(m.fraccionMes, 1);
  });
  it('semanal coincide con la nómina semanal de oficina', () => {
    const s = periodoOficina('semanal', '2026-12-24');
    const a = calcularNominaOficinaSemanal({ salarioMensualVes: 20000, tasaBcvPago: TASA, config: C });
    const b = calcularNominaOficinaPeriodo({
      salarioMensualVes: 20000,
      fraccionMes: s.fraccionMes,
      semanasPeriodo: s.semanas,
      tasaBcvPago: TASA,
      config: C,
    });
    assert.equal(b.salarioPeriodoVes, a.salarioSemanalVes);
    assert.equal(b.netoVes, a.netoVes);
    assert.equal(b.deducciones.aportesPatronales.totalVes, a.deducciones.aportesPatronales.totalVes);
  });
  it('lee el salario de la ficha', () => {
    assert.deepEqual(salarioMensualFichaOficina({ registro_nomina: { salario_mensual: 150, salario_mensual_moneda: 'USD' } }), {
      monto: 150,
      moneda: 'USD',
    });
    assert.equal(salarioMensualFichaOficina({}).monto, null);
  });
});
