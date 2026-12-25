import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { normalizarParentesco, opcionParentesco, textoOtroParentesco } from './parentesco';

describe('parentesco', () => {
  it('reconoce opciones y sinónimos', () => {
    assert.equal(opcionParentesco('hija'), 'Hijo(a)');
    assert.equal(opcionParentesco('ESPOSA'), 'Cónyuge');
    assert.equal(opcionParentesco('Tío(a)'), 'Tío(a)');
    assert.equal(opcionParentesco(''), '');
  });
  it('lo escrito a mano que no coincide queda como Otro y se conserva', () => {
    assert.equal(opcionParentesco('madrina'), 'Otro');
    assert.equal(textoOtroParentesco('madrina'), 'madrina');
    assert.equal(textoOtroParentesco('Otro'), '');
    assert.equal(normalizarParentesco('madrina'), 'madrina');
    assert.equal(normalizarParentesco('hijo'), 'Hijo(a)');
  });
});
