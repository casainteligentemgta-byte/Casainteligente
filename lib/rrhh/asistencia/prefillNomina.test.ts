import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { aplicarPrefillAFilas, prefillDiasNominaDesdeAsistencia } from './prefillNomina';
import { resumirSemanaEmpleado } from './resumenSemanal';

describe('prefill nómina desde asistencia', () => {
  it('usa días laborables de asistencia y deja default si no hay marcas', () => {
    const resumen = resumirSemanaEmpleado('e1', '2026-08-03', [
      { empleado_id: 'e1', fecha: '2026-08-03', estado: 'presente' },
      { empleado_id: 'e1', fecha: '2026-08-04', estado: 'presente' },
      { empleado_id: 'e1', fecha: '2026-08-05', estado: 'presente' },
      { empleado_id: 'e1', fecha: '2026-08-06', estado: 'falta_injustificada' },
      { empleado_id: 'e1', fecha: '2026-08-07', estado: 'presente' },
    ]);
    const rows = prefillDiasNominaDesdeAsistencia({
      empleadoIds: ['e1', 'e2'],
      resumenes: [resumen],
      defaultDias: 5,
    });
    assert.equal(rows[0].fuente, 'asistencia');
    assert.equal(rows[0].dias_laborados, 4);
    assert.equal(rows[1].fuente, 'default');
    assert.equal(rows[1].dias_laborados, 5);
  });

  it('override manual: aplicarPrefill no pisa filas sin asistencia', () => {
    const filas = [
      { empleadoId: 'e1', dias: 5 },
      { empleadoId: 'e2', dias: 5 },
    ];
    const next = aplicarPrefillAFilas(filas, [
      { empleado_id: 'e1', dias_laborados: 3, horas_extra: 0, horas_nocturnas: 0, dias_feriado: 0, dias_feriado_trabajados: 0, dias_descanso_trabajado: 0, fuente: 'asistencia' },
      { empleado_id: 'e2', dias_laborados: 5, horas_extra: 0, horas_nocturnas: 0, dias_feriado: 0, dias_feriado_trabajados: 0, dias_descanso_trabajado: 0, fuente: 'default' },
    ]);
    assert.equal(next[0].dias, 3);
    assert.equal(next[1].dias, 5);
  });
});
