import test from 'node:test';
import assert from 'node:assert/strict';
import { montoConceptoVes, type ConceptoAplicado } from '@/lib/nomina/conceptosAplicados';

const base: ConceptoAplicado = {
  codigo: 'BONOTR',
  nombre: 'Bono de transporte',
  tipo: 'asignacion',
  salarial: false,
  modo_monto: 'fijo',
  monto: 100,
  moneda: 'VES',
  cantidad: null,
};

test('concepto fijo usa el monto del período', () => {
  assert.equal(montoConceptoVes(base, 5, 40), 100);
});

test('concepto por día multiplica por los días laborados', () => {
  assert.equal(montoConceptoVes({ ...base, modo_monto: 'por_dia', monto: 10 }, 5, 40), 50);
});

test('concepto en USD se convierte con la tasa BCV', () => {
  assert.equal(montoConceptoVes({ ...base, moneda: 'USD', monto: 2 }, 5, 40), 80);
});
