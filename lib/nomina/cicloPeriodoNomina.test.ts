/**
 * Ejecutar: npx tsx --test lib/nomina/cicloPeriodoNomina.test.ts
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  estadoAlGuardarCalculo,
  periodoCongelado,
  periodoEditable,
  puedeAprobarNomina,
  transicionPermitida,
  MENSAJE_SOLO_ADMIN_APRUEBA_NOMINA,
} from './cicloPeriodoNomina';

describe('ciclo periodo nómina', () => {
  it('borrador/abierto/calculado se editan; aprobado/pagado no', () => {
    assert.equal(periodoEditable('borrador'), true);
    assert.equal(periodoEditable('abierto'), true);
    assert.equal(periodoEditable('calculado'), true);
    assert.equal(periodoEditable('aprobado'), false);
    assert.equal(periodoEditable('pagado'), false);
    assert.equal(periodoCongelado('aprobado'), true);
  });

  it('RRHH calcula; solo admin aprueba', () => {
    assert.equal(transicionPermitida('borrador', 'calculado').ok, true);
    assert.equal(transicionPermitida('calculado', 'aprobado', { esAdmin: false }).ok, false);
    const noAdmin = transicionPermitida('calculado', 'aprobado', { esAdmin: false });
    assert.equal(noAdmin.ok, false);
    if (!noAdmin.ok) assert.equal(noAdmin.error, MENSAJE_SOLO_ADMIN_APRUEBA_NOMINA);
    assert.equal(transicionPermitida('calculado', 'aprobado', { esAdmin: true }).ok, true);
    assert.equal(transicionPermitida('aprobado', 'pagado').ok, true);
    assert.equal(transicionPermitida('aprobado', 'borrador').ok, false);
    assert.equal(transicionPermitida('pagado', 'calculado').ok, false);
  });

  it('guardar cálculo deja calculado, no reabre aprobado ni salta a pagado', () => {
    assert.equal(estadoAlGuardarCalculo('borrador', false), 'calculado');
    assert.equal(estadoAlGuardarCalculo('aprobado', false), 'aprobado');
    assert.equal(estadoAlGuardarCalculo('calculado', true), 'calculado');
    assert.equal(transicionPermitida('calculado', 'pagado').ok, false);
  });

  it('admin / super_admin pueden aprobar', () => {
    assert.equal(puedeAprobarNomina(['super_admin']), true);
    assert.equal(puedeAprobarNomina(['admin']), true);
    assert.equal(puedeAprobarNomina(['pm_obra']), false);
  });
});
