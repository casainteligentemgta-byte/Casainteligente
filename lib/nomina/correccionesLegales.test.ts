/**
 * Ejecutar: npx tsx --test lib/nomina/correccionesLegales.test.ts
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { calcularDeducciones, incesAplicaPorHeadcount } from './calcularDeducciones';
import {
  CONFIG_NOMINA_LEGAL_2026 as C,
  configDesdeFilaDb,
  factorSalarioIntegral,
  semanasLunesEnPeriodo,
  topeIvssSemanalVes,
  topeRpeSemanalVes,
} from './configNominaLegal';
import { calcularNominaOficinaSemanal } from './nominaOficinaSemanal';

const TASA = 948.9664;

describe('topes semanales × 12 ÷ 52', () => {
  it('IVSS 5 SM y RPE 10 SM por semana', () => {
    assert.equal(Math.round(topeIvssSemanalVes(C) * 100) / 100, 150);
    assert.equal(Math.round(topeRpeSemanalVes(C) * 100) / 100, 300);
  });
  it('cuenta los lunes del período', () => {
    assert.equal(semanasLunesEnPeriodo('2026-12-21', '2026-12-27'), 1);
    assert.equal(semanasLunesEnPeriodo('2026-12-01', '2026-12-31'), 4);
    assert.equal(semanasLunesEnPeriodo('2026-03-01', '2026-03-31'), 5);
    assert.equal(Math.round(topeIvssSemanalVes(C, 5) * 100) / 100, 750);
  });
  it('RPE tiene tope propio: salario entre 150 y 300 cotiza completo en RPE', () => {
    const d = calcularDeducciones({ salarioNormalVes: 250, tasaBcvPago: TASA });
    assert.equal(d.baseIvssVes, 150);
    assert.equal(d.baseRpeVes, 250);
    assert.equal(d.rpeVes, 1.25);
  });
});

describe('FAOV sobre salario integral', () => {
  it('oficina (ley) 30 + 15 días; obrero (convención) 100 + 63 días', () => {
    assert.ok(Math.abs(factorSalarioIntegral(C, 'ley') - 1.125) < 1e-9);
    assert.ok(Math.abs(factorSalarioIntegral(C, 'convencion') - (1 + 163 / 360)) < 1e-9);
    const o = calcularDeducciones({ salarioNormalVes: 1000, tasaBcvPago: TASA, regimen: 'ley' });
    assert.equal(o.baseFaovVes, 1125);
    assert.equal(o.faovVes, 11.25);
  });
});

describe('aportes patronales nuevos', () => {
  it('pensiones 9% sobre salario + bonos no salariales, mínimo ingreso mínimo integral', () => {
    const d = calcularDeducciones({ salarioNormalVes: 100000, tasaBcvPago: TASA, bonosNoSalarialesVes: 5000 });
    assert.equal(d.basePensionesVes, 105000);
    assert.equal(d.aportesPatronales.pensionesVes, 9450);
    const bajo = calcularDeducciones({ salarioNormalVes: 100, tasaBcvPago: TASA });
    const minimo = Math.round(240 * TASA * 12 / 52 * 100) / 100;
    assert.equal(bajo.minimoPensionesVes, minimo);
    assert.equal(bajo.basePensionesVes, minimo);
    // No se descuenta al trabajador
    assert.equal(bajo.totalTrabajadorVes, Math.round((bajo.ivssVes + bajo.rpeVes + bajo.faovVes) * 100) / 100);
  });
  it('INCES se activa desde 5 trabajadores de la entidad', () => {
    assert.equal(incesAplicaPorHeadcount(C, 4), false);
    assert.equal(incesAplicaPorHeadcount(C, 5), true);
    assert.equal(incesAplicaPorHeadcount(C, null), true);
    const d = calcularDeducciones({ salarioNormalVes: 1000, tasaBcvPago: TASA, contextoPatronal: { trabajadoresEntidad: 3 } });
    assert.equal(d.aportesPatronales.incesVes, 0);
  });
  it('LOPCYMAT: tasa de la entidad o la de construcción por defecto', () => {
    const d = calcularDeducciones({ salarioNormalVes: 1000, tasaBcvPago: TASA });
    assert.equal(d.lopcymatTasa, 0.0499875);
    assert.equal(d.aportesPatronales.lopcymatVes, 49.99);
    const e = calcularDeducciones({ salarioNormalVes: 1000, tasaBcvPago: TASA, contextoPatronal: { lopcymatTasa: 0.0344 } });
    assert.equal(e.aportesPatronales.lopcymatVes, 34.4);
  });
  it('config desde BD sin columnas nuevas usa los defaults', () => {
    const c = configDesdeFilaDb({ vigencia_desde: '2026-01-01', salario_minimo_mensual_ves: '130.00' });
    assert.equal(c.rpe_tope_salarios_minimos, 10);
    assert.equal(c.faov_base_integral, true);
    assert.equal(c.inces_min_trabajadores, 5);
  });
});

describe('nómina semanal de oficina', () => {
  it('cestaticket 40 USD/mes y garantía de 240 USD', () => {
    const r = calcularNominaOficinaSemanal({ salarioMensualVes: 130, tasaBcvPago: TASA });
    assert.equal(r.cestaticketUsd, 9.23);
    assert.ok(Math.abs(r.ingresoIntegralUsd - Math.round(240 * 12 / 52 * 100) / 100) <= 0.02);
    assert.ok(r.complementoGarantiaUsd > 0);
    assert.equal(r.deducciones.regimenAlicuotas, 'ley');
  });
  it('sin garantía no hay complemento', () => {
    const r = calcularNominaOficinaSemanal({
      salarioMensualVes: 130,
      tasaBcvPago: TASA,
      config: { ...C, oficina_garantiza_ingreso_minimo: false },
    });
    assert.equal(r.complementoGarantiaUsd, 0);
  });
});
