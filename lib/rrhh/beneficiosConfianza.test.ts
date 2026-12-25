import test from 'node:test';
import assert from 'node:assert/strict';
import { calcularBeneficios, combinarBeneficios, normalizarBeneficios } from './beneficiosConfianza';

test('vacío por defecto', () => {
  const c = calcularBeneficios(combinarBeneficios({}, {}), 1000, 100);
  assert.equal(c.lineas.length, 0);
});

test('trabajador prevalece sobre entidad y separa salarial', () => {
  const ent = normalizarBeneficios({ bono_fijo_semanal: { monto: 10, moneda: 'USD', salarial: false }, porcentaje_tabulador: { porcentaje: 20 } });
  const trab = normalizarBeneficios({ bono_fijo_semanal: { monto: 500, moneda: 'VES', salarial: true } });
  const c = calcularBeneficios(combinarBeneficios(ent, trab), 1000, 100);
  assert.equal(c.salarialVes, 700);
  assert.equal(c.noSalarialVes, 0);
  const c2 = calcularBeneficios(combinarBeneficios(ent, {}), 1000, 100);
  assert.equal(c2.noSalarialVes, 1000);
  assert.equal(c2.salarialVes, 200);
});
