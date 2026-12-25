import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { calcularDia, emparejar, resumirSemanaMotor, siguienteTipo } from './motorHoras';
import { fechaLocalVE } from './tiempo';
import { buscarRostro, similitudEmbedding } from './similitud';
import { hashPin, verificarPin, hashToken, generarToken, tokenConFormatoValido } from './tokens';

// Hora Venezuela = UTC-4. 07:00 VE = 11:00Z
const ve = (fecha: string, hhmm: string) => new Date(`${fecha}T${hhmm}:00-04:00`).toISOString();

describe('motor de horas', () => {
  it('fecha local VE cruza medianoche UTC', () => {
    assert.equal(fechaLocalVE('2026-12-22T02:30:00Z'), '2026-12-21');
  });

  it('día normal de 8 horas sin extra', () => {
    const d = calcularDia({
      empleadoId: 'a',
      fecha: '2026-12-21',
      feriados: new Set(),
      marcajes: [
        { empleado_id: 'a', tipo: 'entrada', marcado_en: ve('2026-12-21', '07:00') },
        { empleado_id: 'a', tipo: 'salida', marcado_en: ve('2026-12-21', '15:00') },
      ],
    });
    assert.equal(d.estado, 'presente');
    assert.equal(d.horas_trabajadas, 8);
    assert.equal(d.horas_normales, 8);
    assert.equal(d.horas_extra, 0);
  });

  it('horas extra y descuento de almuerzo con un solo par', () => {
    const d = calcularDia({
      empleadoId: 'a',
      fecha: '2026-12-21',
      feriados: new Set(),
      config: { minutosDescanso: 60 },
      marcajes: [
        { empleado_id: 'a', tipo: 'entrada', marcado_en: ve('2026-12-21', '07:00') },
        { empleado_id: 'a', tipo: 'salida', marcado_en: ve('2026-12-21', '18:00') },
      ],
    });
    assert.equal(d.horas_trabajadas, 10);
    assert.equal(d.horas_extra, 2);
  });

  it('dos pares (almuerzo marcado) no descuentan descanso', () => {
    const d = calcularDia({
      empleadoId: 'a',
      fecha: '2026-12-21',
      feriados: new Set(),
      config: { minutosDescanso: 60 },
      marcajes: [
        { empleado_id: 'a', tipo: 'entrada', marcado_en: ve('2026-12-21', '07:00') },
        { empleado_id: 'a', tipo: 'salida', marcado_en: ve('2026-12-21', '12:00') },
        { empleado_id: 'a', tipo: 'entrada', marcado_en: ve('2026-12-21', '13:00') },
        { empleado_id: 'a', tipo: 'salida', marcado_en: ve('2026-12-21', '17:00') },
      ],
    });
    assert.equal(d.horas_trabajadas, 9);
    assert.equal(d.horas_extra, 1);
    assert.equal(d.pares, 2);
  });

  it('entrada sin salida queda incompleta', () => {
    const p = emparejar([{ empleado_id: 'a', tipo: 'entrada', marcado_en: ve('2026-12-21', '07:00') }]);
    assert.equal(p.incompleto, true);
  });

  it('sábado y domingo trabajados y feriado', () => {
    const sab = calcularDia({
      empleadoId: 'a',
      fecha: '2026-12-26',
      feriados: new Set(),
      marcajes: [
        { empleado_id: 'a', tipo: 'entrada', marcado_en: ve('2026-12-26', '07:00') },
        { empleado_id: 'a', tipo: 'salida', marcado_en: ve('2026-12-26', '12:00') },
      ],
    });
    assert.equal(sab.sabado_trabajado, true);
    const fer = calcularDia({
      empleadoId: 'a',
      fecha: '2026-12-25',
      feriados: new Set(['2026-12-25']),
      marcajes: [
        { empleado_id: 'a', tipo: 'entrada', marcado_en: ve('2026-12-25', '07:00') },
        { empleado_id: 'a', tipo: 'salida', marcado_en: ve('2026-12-25', '12:00') },
      ],
    });
    assert.equal(fer.feriado_trabajado, true);
    assert.equal(fer.tipo_dia, 'feriado');
  });

  it('falta en día laborable sin marcas; permiso manual no es falta', () => {
    const f = calcularDia({ empleadoId: 'a', fecha: '2026-12-22', feriados: new Set(), marcajes: [] });
    assert.equal(f.falta, true);
    const p = calcularDia({ empleadoId: 'a', fecha: '2026-12-22', feriados: new Set(), marcajes: [], estadoManual: 'permiso' });
    assert.equal(p.falta, false);
    assert.equal(p.estado, 'permiso');
    const dom = calcularDia({ empleadoId: 'a', fecha: '2026-12-27', feriados: new Set(), marcajes: [] });
    assert.equal(dom.falta, false);
  });

  it('marcación PIN rechazada no cuenta', () => {
    const d = calcularDia({
      empleadoId: 'a',
      fecha: '2026-12-21',
      feriados: new Set(),
      marcajes: [
        { empleado_id: 'a', tipo: 'entrada', marcado_en: ve('2026-12-21', '07:00'), revision_estado: 'rechazado' },
        { empleado_id: 'a', tipo: 'salida', marcado_en: ve('2026-12-21', '15:00'), revision_estado: 'rechazado' },
      ],
    });
    assert.equal(d.estado, 'falta_injustificada');
  });

  it('resumen semanal', () => {
    const dias = ['2026-12-21', '2026-12-22', '2026-12-26'].map((fecha) =>
      calcularDia({
        empleadoId: 'a',
        fecha,
        feriados: new Set(),
        marcajes: [
          { empleado_id: 'a', tipo: 'entrada', marcado_en: ve(fecha, '07:00') },
          { empleado_id: 'a', tipo: 'salida', marcado_en: ve(fecha, fecha === '2026-12-21' ? '17:00' : '15:00') },
        ],
      }),
    );
    const r = resumirSemanaMotor('a', dias);
    assert.equal(r.dias_laborados, 2);
    assert.equal(r.horas_extra, 2);
    assert.equal(r.sabados_trabajados, 1);
    assert.equal(r.dias_descanso_trabajado, 1);
  });

  it('sábado, domingo o feriado de más de 8 horas: el exceso también es hora extra (por defecto)', () => {
    const casos: Array<[string, Set<string>]> = [
      ['2026-12-26', new Set<string>()], // sábado
      ['2026-12-27', new Set<string>()], // domingo
      ['2026-12-25', new Set(['2026-12-25'])], // feriado (viernes)
    ];
    for (const [fecha, feriados] of casos) {
      const d = calcularDia({
        empleadoId: 'a',
        fecha,
        feriados,
        marcajes: [
          { empleado_id: 'a', tipo: 'entrada', marcado_en: ve(fecha, '07:00') },
          { empleado_id: 'a', tipo: 'salida', marcado_en: ve(fecha, '17:30') },
        ],
      });
      assert.equal(d.estado, 'presente');
      assert.notEqual(d.tipo_dia, 'laborable');
      assert.equal(d.horas_trabajadas, 10.5);
      assert.equal(d.horas_extra, 2.5, fecha);
      assert.equal(d.horas_normales, 0, 'el día se paga como descanso/feriado trabajado, no como jornada normal');
    }
    const sab = calcularDia({
      empleadoId: 'a',
      fecha: '2026-12-26',
      feriados: new Set(),
      marcajes: [
        { empleado_id: 'a', tipo: 'entrada', marcado_en: ve('2026-12-26', '07:00') },
        { empleado_id: 'a', tipo: 'salida', marcado_en: ve('2026-12-26', '17:30') },
      ],
    });
    assert.equal(sab.sabado_trabajado, true);
  });

  it('se puede desactivar la hora extra en descanso o feriado por obra', () => {
    const d = calcularDia({
      empleadoId: 'a',
      fecha: '2026-12-27',
      feriados: new Set(),
      config: { extraEnDescansoFeriado: false },
      marcajes: [
        { empleado_id: 'a', tipo: 'entrada', marcado_en: ve('2026-12-27', '07:00') },
        { empleado_id: 'a', tipo: 'salida', marcado_en: ve('2026-12-27', '17:00') },
      ],
    });
    assert.equal(d.domingo_trabajado, true);
    assert.equal(d.horas_extra, 0);
  });

  it('alterna entrada y salida', () => {
    assert.equal(siguienteTipo(null), 'entrada');
    assert.equal(siguienteTipo('entrada'), 'salida');
    assert.equal(siguienteTipo('salida'), 'entrada');
  });
});

describe('similitud y tokens', () => {
  it('mismo embedding = 1', () => {
    const a = Array.from({ length: 128 }, (_, i) => Math.sin(i));
    assert.equal(similitudEmbedding(a, a), 1);
  });

  it('elige el mejor y rechaza ambiguos', () => {
    const base = Array.from({ length: 128 }, (_, i) => Math.sin(i) * 0.1);
    const otro = base.map((v) => v + 0.5);
    const r = buscarRostro(base, [
      { empleado_id: 'a', embedding: base },
      { empleado_id: 'b', embedding: otro },
    ], { umbral: 0.55, margen: 0.05 });
    assert.equal(r.aceptado, true);
    assert.equal(r.empleado_id, 'a');
    const amb = buscarRostro(base, [
      { empleado_id: 'a', embedding: base },
      { empleado_id: 'b', embedding: base.map((v) => v + 0.0001) },
    ], { umbral: 0.55, margen: 0.05 });
    assert.equal(amb.aceptado, false);
    assert.equal(amb.motivo, 'ambiguo');
  });

  it('PIN y token', () => {
    const h = hashPin('1234');
    assert.equal(verificarPin('1234', h), true);
    assert.equal(verificarPin('0000', h), false);
    const t = generarToken();
    assert.equal(tokenConFormatoValido(t), true);
    assert.equal(hashToken(t).length, 64);
  });
});
