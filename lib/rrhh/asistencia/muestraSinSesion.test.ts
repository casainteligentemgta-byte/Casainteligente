import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { respuestaPideMuestraLocal } from './muestraSinSesion';

describe('muestra local de asistencia/ficha', () => {
  it('401 y 503 pintan muestra; 403 no', () => {
    assert.equal(respuestaPideMuestraLocal(new Response(null, { status: 401 })), true);
    assert.equal(respuestaPideMuestraLocal(new Response(null, { status: 503 })), true);
    assert.equal(respuestaPideMuestraLocal(new Response(null, { status: 403 })), false);
    assert.equal(respuestaPideMuestraLocal(new Response(null, { status: 200 })), false);
  });
});
