import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { actorPuedeAprobarContratacion, puedeAprobarContratacion } from '@/lib/rrhh/captacion/aprobacion';

describe('permiso de aprobación de contratación', () => {
  it('admin y super_admin pueden aprobar', () => {
    assert.equal(puedeAprobarContratacion(['super_admin']), true);
    assert.equal(puedeAprobarContratacion(['admin']), true);
    assert.equal(puedeAprobarContratacion(['administrador']), true);
    assert.equal(actorPuedeAprobarContratacion({ rolesEmpresa: ['admin', 'rrhh'] }), true);
  });

  it('RRHH y PM no aprueban', () => {
    assert.equal(puedeAprobarContratacion(['rrhh']), false);
    assert.equal(puedeAprobarContratacion(['pm_obra']), false);
    assert.equal(puedeAprobarContratacion([]), false);
    assert.equal(puedeAprobarContratacion(null), false);
    assert.equal(actorPuedeAprobarContratacion({ rolesEmpresa: ['rrhh'] }), false);
  });
});
