import test from 'node:test';
import assert from 'node:assert/strict';
import { beneficiosAplicables, calcularBeneficiosCatalogo, normalizarBeneficioCatalogo, semanaDe, vigenteEnSemana, type BeneficioCatalogo } from './beneficiosConfianza';

const base = (p: Partial<BeneficioCatalogo>): BeneficioCatalogo => ({
  id: 'a', entidad_id: 'E', empleado_id: null, reemplaza_id: null, nombre: 'Bono', tipo: 'monto_fijo', valor: 10,
  moneda: 'USD', frecuencia: 'semanal', salarial: false, vigencia_desde: null, vigencia_hasta: null, activo: true, ...p,
});

test('semana lunes-domingo', () => {
  assert.deepEqual(semanaDe('2026-12-25'), { lunes: '2026-12-21', domingo: '2026-12-27' });
});

test('vigencia y frecuencia única', () => {
  assert.equal(vigenteEnSemana({ vigencia_desde: '2026-12-28', vigencia_hasta: null, frecuencia: 'semanal' }, '2026-12-25'), false);
  assert.equal(vigenteEnSemana({ vigencia_desde: null, vigencia_hasta: '2026-12-20', frecuencia: 'semanal' }, '2026-12-25'), false);
  assert.equal(vigenteEnSemana({ vigencia_desde: '2026-12-23', vigencia_hasta: null, frecuencia: 'unica' }, '2026-12-25'), true);
  assert.equal(vigenteEnSemana({ vigencia_desde: '2026-12-30', vigencia_hasta: null, frecuencia: 'unica' }, '2026-12-25'), false);
});

test('excepción por trabajador y beneficio propio', () => {
  const cat = [
    base({ id: 'b1', valor: 10 }),
    base({ id: 'x1', empleado_id: 'T', reemplaza_id: 'b1', valor: 20 }),
    base({ id: 'p1', empleado_id: 'T', valor: 5 }),
    base({ id: 'b2', valor: 7 }),
    base({ id: 'x2', empleado_id: 'T', reemplaza_id: 'b2', activo: false }),
  ];
  const t = beneficiosAplicables(cat, 'E', 'T', '2026-12-25');
  assert.deepEqual(t.map((b) => [b.id, b.origen]), [['x1', 'excepcion'], ['p1', 'trabajador']]);
  const otro = beneficiosAplicables(cat, 'E', 'U', '2026-12-25');
  assert.deepEqual(otro.map((b) => b.id), ['b1', 'b2']);
});

test('cálculo semanal por tipo y frecuencia', () => {
  const r = calcularBeneficiosCatalogo([
    base({ valor: 10, moneda: 'USD' }),
    base({ tipo: 'porcentaje_salario', valor: 10 }),
    base({ tipo: 'dias_adicionales', valor: 52, frecuencia: 'anual', salarial: true }),
    base({ valor: 520, moneda: 'VES', frecuencia: 'mensual' }),
  ], 700, 100, 100);
  assert.equal(r.lineas[0].ves, 1000);
  assert.equal(r.lineas[1].ves, 70);
  assert.equal(r.lineas[2].ves, 100);
  assert.equal(r.lineas[2].dias, 1);
  assert.equal(r.lineas[3].ves, 120);
  assert.equal(r.salarialVes, 100);
});

test('validación', () => {
  assert.ok(normalizarBeneficioCatalogo({ nombre: '', valor: 1 }).error);
  assert.ok(normalizarBeneficioCatalogo({ nombre: 'x', valor: 1, frecuencia: 'unica' }).error);
  assert.equal(normalizarBeneficioCatalogo({ nombre: 'x', valor: '2,5', moneda: 'usd' }).valor, 2.5);
});
