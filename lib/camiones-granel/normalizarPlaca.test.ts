import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { m3Iguales, normalizarPlaca, placaValida, redondearM3 } from '@/lib/camiones-granel/normalizarPlaca';

describe('normalizarPlaca (camión a granel)', () => {
  it('quita espacios, guiones y pasa a mayúsculas', () => {
    assert.equal(normalizarPlaca('abc-12 d'), 'ABC12D');
    assert.equal(normalizarPlaca(' AB 123 CD '), 'AB123CD');
    assert.equal(normalizarPlaca('a12bc3d'), 'A12BC3D');
  });

  it('rechaza placas demasiado cortas o vacías', () => {
    assert.equal(normalizarPlaca(''), null);
    assert.equal(normalizarPlaca('AB'), null);
    assert.equal(normalizarPlaca('***'), null);
    assert.equal(normalizarPlaca(null), null);
  });

  it('recorta a 12 caracteres alfanuméricos', () => {
    assert.equal(normalizarPlaca('ABC123456789999'), 'ABC123456789');
    assert.equal(placaValida(normalizarPlaca('ABC12D')), true);
    assert.equal(placaValida('abc12d'), false);
  });
});

describe('redondearM3', () => {
  it('compara m³ con 3 decimales', () => {
    assert.equal(redondearM3(12.3456), 12.346);
    assert.equal(m3Iguales(12.340, 12.3404), true);
    assert.equal(m3Iguales(12, 12.001), false);
  });
});
