import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mensajeErrorGuardadoPostulacion, normalizarEstaturaM, normalizarPesoKg } from './medidasCorporales';

describe('medidas', () => {
  it('estatura en metros o centímetros', () => {
    assert.equal(normalizarEstaturaM('1,70').valor, 1.7);
    assert.equal(normalizarEstaturaM('1.7').valor, 1.7);
    assert.equal(normalizarEstaturaM('170').valor, 1.7);
    assert.equal(normalizarEstaturaM('170 cm').valor, 1.7);
    assert.equal(normalizarEstaturaM('').valor, null);
    assert.ok(normalizarEstaturaM('17').error);
    assert.ok(normalizarEstaturaM('abc').error);
  });
  it('peso', () => {
    assert.equal(normalizarPesoKg('72,5').valor, 72.5);
    assert.ok(normalizarPesoKg('5').error);
    assert.ok(normalizarPesoKg('5000').error);
  });
  it('no muestra errores crudos', () => {
    const m = mensajeErrorGuardadoPostulacion('numeric field overflow');
    assert.ok(!m.includes('numeric'));
    assert.ok(m.includes('estatura'));
  });
});
