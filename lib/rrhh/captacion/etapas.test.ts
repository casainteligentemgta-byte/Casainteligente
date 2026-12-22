import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  etapaDesdeEstadoProceso,
  puedeTransicionarEtapa,
  transicionesDisponibles,
} from '@/lib/rrhh/captacion/etapas';

describe('transiciones de etapa', () => {
  it('RRHH avanza postulado → evaluación/documentos y puede rechazar', () => {
    assert.equal(puedeTransicionarEtapa('postulado', 'en_evaluacion'), true);
    assert.equal(puedeTransicionarEtapa('postulado', 'documentos'), true);
    assert.equal(puedeTransicionarEtapa('postulado', 'rechazado'), true);
    assert.equal(puedeTransicionarEtapa('postulado', 'contratado'), false);
    assert.equal(puedeTransicionarEtapa('postulado', 'aprobado'), false);
  });

  it('propuesto no pasa a aprobado ni contratado sin admin', () => {
    assert.equal(puedeTransicionarEtapa('propuesto', 'aprobado'), false);
    assert.equal(puedeTransicionarEtapa('propuesto', 'contratado'), false);
    assert.equal(puedeTransicionarEtapa('propuesto', 'rechazado'), true);
    assert.equal(puedeTransicionarEtapa('propuesto', 'aprobado', { esAdmin: true }), true);
  });

  it('solo admin marca contratado desde aprobado; contratado es terminal', () => {
    assert.equal(puedeTransicionarEtapa('aprobado', 'contratado'), false);
    assert.equal(puedeTransicionarEtapa('aprobado', 'contratado', { esAdmin: true }), true);
    assert.deepEqual(transicionesDisponibles('contratado'), []);
  });

  it('deriva etapa desde estado_proceso existente', () => {
    assert.equal(etapaDesdeEstadoProceso('pendiente_cv'), 'postulado');
    assert.equal(etapaDesdeEstadoProceso('cv_completado'), 'documentos');
    assert.equal(etapaDesdeEstadoProceso('examen_completado'), 'en_evaluacion');
    assert.equal(etapaDesdeEstadoProceso('descartado'), 'rechazado');
  });
});
