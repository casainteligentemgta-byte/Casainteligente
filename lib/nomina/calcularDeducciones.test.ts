/**
 * Ejecutar: npx tsx --test lib/nomina/calcularDeducciones.test.ts
 *
 * Ejemplo A — tope IVSS (default 2026, SM Bs 130, 5 SM, /4 semanas):
 *   tope semanal = 5 × 130 / 4 = 162,50
 *   salario normal Bs 21.129,70 (básico 7 días ayudante + recargos del test de recargos)
 *   IVSS 4% × 162,50 = 6,50
 *   RPE 0,5% × 162,50 = 0,81
 *   FAOV 1% × 21.129,70 = 211,30 (sin tope)
 *
 * Ejemplo B — sin tope (SM alto):
 *   IVSS 4% × 21.129,70 = 845,19
 *   RPE 0,5% = 105,65
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { calcularDeducciones } from './calcularDeducciones';
import { CONFIG_NOMINA_LEGAL_2026, topeIvssSemanalVes } from './configNominaLegal';

const SALARIO = 21129.7;
const TASA = 200;

describe('tope IVSS', () => {
  it('5 SM / 4 semanas = 162,50 con SM 130', () => {
    assert.equal(topeIvssSemanalVes(CONFIG_NOMINA_LEGAL_2026), 162.5);
  });
});

describe('calcularDeducciones', () => {
  it('Ejemplo A: tope IVSS se aplica; cesta no está en la base', () => {
    const d = calcularDeducciones({
      salarioNormalVes: SALARIO,
      tasaBcvPago: TASA,
    });
    assert.equal(d.topeAplicado, true);
    assert.equal(d.baseIvssVes, 162.5);
    assert.equal(d.ivssVes, 6.5);
    assert.equal(d.rpeVes, 0.81);
    assert.equal(d.faovVes, 211.3);
    assert.equal(d.totalTrabajadorVes, 218.61);
    assert.ok(d.aportesPatronales.ivssVes > d.ivssVes);
    assert.equal(d.aportesPatronales.ivssVes, 17.88); // 162.50 × 11%
    assert.equal(d.aportesPatronales.rpeVes, 3.25); // 162.50 × 2%
    assert.equal(d.aportesPatronales.faovVes, 422.59); // 21129.70 × 2%
    assert.equal(d.aportesPatronales.incesVes, 422.59); // 21129.70 × 2%
    assert.match(d.incesUtilidadesNota, /0\.5%/);
  });

  it('Ejemplo B: SM alto, sin tope', () => {
    const d = calcularDeducciones({
      salarioNormalVes: SALARIO,
      tasaBcvPago: TASA,
      config: { ...CONFIG_NOMINA_LEGAL_2026, salario_minimo_mensual_ves: 1_000_000 },
    });
    assert.equal(d.topeAplicado, false);
    assert.equal(d.baseIvssVes, SALARIO);
    assert.equal(d.ivssVes, 845.19);
    assert.equal(d.rpeVes, 105.65);
    assert.equal(d.faovVes, 211.3);
  });

  it('adelantos se suman a las deducciones del trabajador, no a la base IVSS', () => {
    const d = calcularDeducciones({
      salarioNormalVes: 1000,
      tasaBcvPago: TASA,
      adelantosVes: 50,
      config: { ...CONFIG_NOMINA_LEGAL_2026, salario_minimo_mensual_ves: 1_000_000 },
    });
    assert.equal(d.baseIvssVes, 1000);
    assert.equal(d.adelantosVes, 50);
    assert.equal(d.ivssVes, 40);
    assert.equal(d.totalTrabajadorVes, 40 + 5 + 10 + 50);
  });

  it('cestaticket no forma parte del salario normal (el caller lo excluye)', () => {
    const soloBasico = calcularDeducciones({
      salarioNormalVes: 10000,
      tasaBcvPago: TASA,
      config: { ...CONFIG_NOMINA_LEGAL_2026, salario_minimo_mensual_ves: 1_000_000 },
    });
    const conCestaMalIncluida = calcularDeducciones({
      salarioNormalVes: 14000,
      tasaBcvPago: TASA,
      config: { ...CONFIG_NOMINA_LEGAL_2026, salario_minimo_mensual_ves: 1_000_000 },
    });
    assert.ok(conCestaMalIncluida.faovVes > soloBasico.faovVes);
    assert.equal(soloBasico.faovVes, 100);
  });
});
