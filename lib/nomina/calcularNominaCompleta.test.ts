/**
 * Ejecutar: npx tsx --test lib/nomina/calcularNominaCompleta.test.ts
 *
 * Recibo = nómina: bruto − deducciones = neto; líneas legales cuadran.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { calcularNominaCompleta, totalesReciboIgualNomina } from './calcularNominaCompleta';
import { resumirNominaPeriodo } from './resumenNominaPeriodo';
import { CONFIG_NOMINA_LEGAL_2026 } from './configNominaLegal';
import { roundHalfUp2 } from './redondeoBcv';

const TASA = 200;
const ANCLA = 772.5441;

describe('calcularNominaCompleta', () => {
  it('neto = asignaciones − deducciones y el recibo cuadra', () => {
    const r = calcularNominaCompleta({
      clase: 'ayudante',
      tipo: 'semanal',
      diasLaborados: 5,
      tasaBcvPago: TASA,
      tasaAnclaCestaBcv: ANCLA,
      tasaBcvFecha: '2026-08-21',
      horasExtra: 4,
      horasNocturnas: 3,
      diasFeriadoTrabajados: 1,
      configLegal: CONFIG_NOMINA_LEGAL_2026,
    });
    assert.equal(r.diasPagados, 7);
    assert.ok(r.recargos.extraVes > 0);
    assert.ok(r.deducciones.topeAplicado);
    assert.equal(r.netoVes, roundHalfUp2(r.brutoVes - r.deducciones.totalTrabajadorVes));
    assert.equal(r.netoUsd, roundHalfUp2(r.brutoUsd - r.deducciones.totalTrabajadorUsd));
    const eq = totalesReciboIgualNomina(r);
    assert.equal(eq.ok, true);
    assert.ok(r.lineasLegal.some((l) => l.codigo === 'CESTA' && !l.salarial));
    assert.ok(r.lineasLegal.some((l) => l.codigo === 'IVSS'));
    assert.ok(r.lineasLegal.some((l) => l.codigo === 'HE'));
    // Cesta no entra a la base IVSS.
    assert.ok(r.deducciones.salarioNormalVes < r.brutoVes);
    assert.equal(
      r.deducciones.salarioNormalVes,
      roundHalfUp2(r.salarioBasicoVes + r.recargos.totalVes),
    );
  });

  it('resumen de periodo: suma de netos = neto del cuadro', () => {
    const a = calcularNominaCompleta({
      clase: 'ayudante',
      tipo: 'semanal',
      diasLaborados: 5,
      tasaBcvPago: TASA,
      tasaAnclaCestaBcv: ANCLA,
    });
    const b = calcularNominaCompleta({
      clase: 'clasificado',
      tipo: 'semanal',
      diasLaborados: 5,
      tasaBcvPago: TASA,
      tasaAnclaCestaBcv: ANCLA,
      cargoCodigo: '5.1',
      horasExtra: 2,
    });
    const res = resumirNominaPeriodo([a, b], { tasaBcvPago: TASA, tasaBcvFecha: '2026-08-21' });
    assert.equal(res.trabajadores, 2);
    assert.equal(res.netoUsd, roundHalfUp2(a.netoUsd + b.netoUsd));
    assert.equal(res.netoVes, roundHalfUp2(a.netoVes + b.netoVes));
    assert.equal(res.asignacionesUsd, roundHalfUp2(a.brutoUsd + b.brutoUsd));
    assert.equal(
      res.aportesPatronalesUsd,
      roundHalfUp2(a.deducciones.aportesPatronales.totalUsd + b.deducciones.aportesPatronales.totalUsd),
    );
  });
});
