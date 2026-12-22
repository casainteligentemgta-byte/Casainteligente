import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { actorPuedeRegistrarAsistencia } from './permisoAsistencia';
import type { ActorPermisos } from '@/lib/auth/permisos';

function actor(partial: Partial<ActorPermisos>): ActorPermisos {
  return {
    tipo: 'web',
    rolesEmpresa: [],
    rolesObra: [],
    permisos: new Set(),
    ...partial,
  };
}

describe('permiso de asistencia', () => {
  it('RRHH con equipo.gestionar puede marcar', () => {
    const a = actor({ rolesEmpresa: ['rrhh'] });
    assert.equal(actorPuedeRegistrarAsistencia(a, 'p1'), true);
  });

  it('capataz solo en su obra', () => {
    const a = actor({
      rolesObra: [{ proyectoId: 'obra-a', rol: 'ingeniero_residente' }],
    });
    assert.equal(actorPuedeRegistrarAsistencia(a, 'obra-a'), true);
    assert.equal(actorPuedeRegistrarAsistencia(a, 'obra-b'), false);
  });

  it('ayudante de nómina no marca', () => {
    const a = actor({ rolesObra: [{ proyectoId: 'obra-a', rol: 'ayudante' }] });
    assert.equal(actorPuedeRegistrarAsistencia(a, 'obra-a'), false);
  });
});
