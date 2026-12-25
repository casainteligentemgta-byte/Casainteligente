import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  combinarFeriados,
  FERIADOS_LOTTT_RESPALDO,
  FUENTE_FERIADOS_DEFECTO,
  esFuenteFeriados,
} from './feriadosLaborales';
import { resumirSemanaEmpleado } from './asistencia/resumenSemanal';

describe('fuente de feriados', () => {
  it('por defecto solo LOTTT art. 184', () => {
    assert.equal(FUENTE_FERIADOS_DEFECTO, 'lottt');
    const m = combinarFeriados('lottt', FERIADOS_LOTTT_RESPALDO);
    assert.equal(m.has('2026-12-25'), true);
    assert.equal(m.has('2026-04-19'), true);
    assert.equal(m.has('2026-03-19'), false, 'San José es bancario, no LOTTT');
    assert.equal(m.has('2026-01-12'), false, 'Reyes es bancario, no LOTTT');
  });

  it('LOTTT + bancarios SUDEBAN agrega los bancarios', () => {
    const m = combinarFeriados('lottt_bancarios', FERIADOS_LOTTT_RESPALDO);
    assert.equal(m.has('2026-12-25'), true);
    assert.equal(m.has('2026-03-19'), true);
    assert.equal(m.has('2026-01-12'), true);
  });

  it('lista personalizada de la entidad reemplaza a la LOTTT', () => {
    const m = combinarFeriados('personalizada', FERIADOS_LOTTT_RESPALDO, [
      { fecha: '2026-03-19', nombre: 'San José (convención)' },
    ]);
    assert.equal(m.size, 1);
    assert.equal(m.get('2026-03-19'), 'San José (convención)');
  });

  it('fuentes válidas', () => {
    assert.equal(esFuenteFeriados('lottt'), true);
    assert.equal(esFuenteFeriados('bancarios'), false);
  });
});

describe('resumen semanal de nómina con la lista configurada', () => {
  // Semana lun 16 – dom 22 mar 2026: jueves 19 es San José (bancario, no LOTTT).
  const marcas = [{ empleado_id: 'e1', fecha: '2026-03-19', estado: 'presente', feriado: true }];

  it('por defecto (LOTTT) San José no es feriado aunque la marca diga feriado', () => {
    const r = resumirSemanaEmpleado('e1', '2026-03-16', marcas);
    assert.equal(r.dias_feriado, 0);
    assert.equal(r.dias_feriado_trabajados, 0);
    assert.equal(r.dias_laborables, 1);
  });

  it('con LOTTT + bancarios San José sí es feriado trabajado', () => {
    const fer = new Set(Array.from(combinarFeriados('lottt_bancarios', FERIADOS_LOTTT_RESPALDO).keys()));
    const r = resumirSemanaEmpleado('e1', '2026-03-16', marcas, fer);
    assert.equal(r.dias_feriado_trabajados, 1);
    assert.equal(r.dias_laborables, 0);
  });

  it('Nochebuena (LOTTT) sigue contando como feriado', () => {
    const r = resumirSemanaEmpleado('e1', '2026-12-21', [
      { empleado_id: 'e1', fecha: '2026-12-24', estado: 'presente' },
    ]);
    assert.equal(r.dias_feriado_trabajados, 1);
  });
});
