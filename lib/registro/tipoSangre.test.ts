import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { etiquetaTipoSangre, esTipoSangreConocido, normalizarTipoSangre } from './tipoSangre';

describe('tipoSangre', () => {
  it('normaliza valores escritos a mano', () => {
    assert.equal(normalizarTipoSangre('o+'), 'O+');
    assert.equal(normalizarTipoSangre('A−'), 'A-');
    assert.equal(normalizarTipoSangre('AB positivo'), 'AB+');
    assert.equal(normalizarTipoSangre('0-'), 'O-');
    assert.equal(normalizarTipoSangre('B (negativo)'), 'B-');
    assert.equal(normalizarTipoSangre('no sé'), 'NO_SABE');
    assert.equal(normalizarTipoSangre('No sabe'), 'NO_SABE');
    assert.equal(normalizarTipoSangre(''), '');
  });
  it('conserva lo que no reconoce', () => {
    assert.equal(normalizarTipoSangre('raro'), 'raro');
    assert.equal(esTipoSangreConocido('raro'), false);
    assert.equal(esTipoSangreConocido('O+'), true);
  });
  it('muestra etiquetas legibles', () => {
    assert.equal(etiquetaTipoSangre('A-'), 'A−');
    assert.equal(etiquetaTipoSangre('NO_SABE'), 'No sabe');
  });
});
