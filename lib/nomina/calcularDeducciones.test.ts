/**
 * Ejecutar: npx tsx --test lib/nomina/calcularDeducciones.test.ts
 *
 * Ejemplo A — topes (default 2026, SM Bs 130):
 *   IVSS semanal = 5 × 130 × 12 ÷ 52 = 150,00; RPE semanal = 10 × 130 × 12 ÷ 52 = 300,00
 *   salario normal Bs 21.129,70 (básico 7 días ayudante + recargos del test de recargos)
 *   IVSS 4% × 150,00 = 6,00
 *   RPE 0,5% × 300,00 = 1,50
 *   FAOV 1% × salario integral (21.129,70 × (1 + 163/360)) = 306,97 (sin tope)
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
  it('5 SM × 12 ÷ 52 = 150,00 con SM 130', () => {
    assert.equal(topeIvssSemanalVes(CONFIG_NOMINA_LEGAL_2026), 150);
  });
});

describe('calcularDeducciones', () => {
  it('Ejemplo A: tope IVSS se aplica; cesta no está en la base', () => {
    const d = calcularDeducciones({
      salarioNormalVes: SALARIO,
      tasaBcvPago: TASA,
    });
    assert.equal(d.topeAplicado, true);
    assert.equal(d.baseIvssVes, 150);
    assert.equal(d.ivssVes, 6);
    assert.equal(d.rpeVes, 1.5);
    assert.equal(d.faovVes, 306.97);
    assert.equal(d.totalTrabajadorVes, 314.47);
    assert.ok(d.aportesPatronales.ivssVes > d.ivssVes);
    assert.equal(d.aportesPatronales.ivssVes, 16.5); // 150 × 11%
    assert.equal(d.aportesPatronales.rpeVes, 6); // 300 × 2%
    assert.equal(d.aportesPatronales.faovVes, 613.94); // integral × 2%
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
    assert.equal(d.faovVes, 306.97);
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
    assert.equal(d.totalTrabajadorVes, 40 + 5 + 14.53 + 50);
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
    assert.equal(soloBasico.faovVes, 145.28);
  });
});
