import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  diasLaboradosDesdeResumen,
  fechasDeSemanaIso,
  resumirSemanaEmpleado,
  type MarcaResumen,
} from './resumenSemanal';

/** Semana lun 3–dom 9 ago 2026 (sin feriados bancarios VE). */
const LUNES = '2026-08-03';

describe('resumen semanal de asistencia', () => {
  it('lunesDeSemanaIso cubre lun–dom', () => {
    const dias = fechasDeSemanaIso(LUNES);
    assert.equal(dias.length, 7);
    assert.equal(dias[0], '2026-08-03');
    assert.equal(dias[6], '2026-08-09');
  });

  it('cuenta presentes, reposo, faltas, extra, nocturno y feriados', () => {
    const marcas: MarcaResumen[] = [
      { empleado_id: 'e1', fecha: '2026-08-03', estado: 'presente', horas_extra: 2 },
      { empleado_id: 'e1', fecha: '2026-08-04', estado: 'presente', nocturno: true, horas_nocturnas: 3 },
      { empleado_id: 'e1', fecha: '2026-08-05', estado: 'permiso' },
      { empleado_id: 'e1', fecha: '2026-08-06', estado: 'reposo' },
      { empleado_id: 'e1', fecha: '2026-08-07', estado: 'falta_injustificada' },
      { empleado_id: 'e1', fecha: '2026-08-08', estado: 'presente' }, // sábado
    ];
    const r = resumirSemanaEmpleado('e1', LUNES, marcas);
    assert.equal(r.dias_trabajados, 3);
    assert.equal(r.dias_laborables, 2, 'lun y mar; sáb no cuenta para nómina');
    assert.equal(r.dias_descanso_trabajado, 1, 'sábado presente');
    assert.equal(r.dias_permiso, 1);
    assert.equal(r.dias_reposo, 1);
    assert.equal(r.dias_falta_injustificada, 1);
    assert.equal(r.dias_ausente, 1);
    assert.equal(r.horas_extra, 2);
    assert.equal(r.horas_nocturnas, 3);
    assert.equal(r.dias_nocturnos, 1);
    assert.equal(r.dias_descanso, 3, 'permiso + reposo + domingo sin marca');
    assert.equal(diasLaboradosDesdeResumen(r), 2);
  });

  it('Nochebuena (feriado LOTTT) se cuenta aunque no esté marcado', () => {
    // 2026-12-24 es Nochebuena (jueves) — semana lun 21
    const r = resumirSemanaEmpleado('e1', '2026-12-21', [
      { empleado_id: 'e1', fecha: '2026-12-21', estado: 'presente' },
      { empleado_id: 'e1', fecha: '2026-12-24', estado: 'presente', feriado: true },
    ]);
    assert.ok(r.dias_feriado >= 1);
    assert.equal(r.dias_feriado_trabajados, 1);
    assert.equal(r.dias_laborables, 1, 'el feriado presente no suma día laborable de nómina');
  });

  it('ignora marcas de otro empleado u otra semana', () => {
    const r = resumirSemanaEmpleado('e1', LUNES, [
      { empleado_id: 'e2', fecha: '2026-08-03', estado: 'presente' },
      { empleado_id: 'e1', fecha: '2026-07-27', estado: 'presente' },
    ]);
    assert.equal(r.dias_trabajados, 0);
    assert.equal(r.dias_laborables, 0);
  });
});
