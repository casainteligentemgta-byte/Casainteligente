import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { claveDedupeCedula, dedupeCandidatosPorCedula } from '@/lib/rrhh/captacion/dedupeCedula';
import { normalizarCedula } from '@/lib/rrhh/cargaMasivaObreros';

describe('dedupe por cédula', () => {
  it('normaliza variantes a la misma clave', () => {
    assert.equal(normalizarCedula('v12.345.678'), 'V-12345678');
    assert.equal(claveDedupeCedula({ id: 'a', cedula: 'V-12345678' }), 'V-12345678');
    assert.equal(claveDedupeCedula({ id: 'b', cedula: 'v12345678' }), 'V-12345678');
    assert.equal(claveDedupeCedula({ id: 'c', documento: '12.345.678' }), 'V-12345678');
  });

  it('colapsa la misma persona en varias obras a una fila', () => {
    const out = dedupeCandidatosPorCedula([
      { id: 'obra-a', cedula: 'V-12345678' },
      { id: 'obra-b', cedula: '12345678' },
      { id: 'otra', cedula: 'V-999' },
      { id: 'sin', cedula: '' },
    ]);
    assert.equal(out.length, 3);
    assert.equal(
      out.filter((x) => x.cedula === 'V-12345678' || x.cedula === '12345678').length,
      1,
    );
  });

  it('sin cédula válida no mezcla personas', () => {
    const out = dedupeCandidatosPorCedula([
      { id: '1', cedula: '' },
      { id: '2', cedula: 'xx' },
    ]);
    assert.equal(out.length, 2);
  });
});
