import test from 'node:test';
import assert from 'node:assert/strict';
import { CARGOS_POSTULACION, FAMILIAS_TEST, cargoPostulacionPorCodigo } from './cargosPostulacion';
import { bancoPreguntasInicial } from './bancoPreguntasInicial';
import { corregirTest, preguntaPublica, validarPostulacion, validarPregunta } from './postulacionesLogica';
import { CARGOS_OBREROS } from '@/lib/constants/cargosObreros';
import { esFamiliaTest } from './cargosPostulacion';

test('cada cargo del tabulador y los cargos de oficina/técnicos tienen familia con preguntas', () => {
  const banco = bancoPreguntasInicial();
  for (const c of CARGOS_OBREROS) {
    const p = cargoPostulacionPorCodigo(c.codigo);
    assert.ok(p, c.codigo);
    assert.ok(banco.some((q) => q.familia === p!.familia), c.codigo);
  }
  for (const f of FAMILIAS_TEST) assert.equal(banco.filter((q) => q.familia === f.familia).length, 10, f.familia);
});

test('banco: opciones válidas y categorías', () => {
  for (const q of bancoPreguntasInicial()) {
    assert.ok(q.opciones.length >= 2);
    assert.equal(new Set(q.opciones).size, q.opciones.length, q.enunciado);
    assert.ok(q.correcta >= 0 && q.correcta < q.opciones.length);
    assert.ok(['tecnica', 'seguridad', 'actitud'].includes(q.categoria));
  }
});

test('corrección automática', () => {
  const ps = [
    { id: 'a', familia: 'x', categoria: 'tecnica' as const, enunciado: '', opciones: ['1', '2'], correcta: 1, orden: 1, activa: true },
    { id: 'b', familia: 'x', categoria: 'seguridad' as const, enunciado: '', opciones: ['1', '2'], correcta: 0, orden: 2, activa: true },
    { id: 'c', familia: 'x', categoria: 'actitud' as const, enunciado: '', opciones: ['1', '2'], correcta: 0, orden: 3, activa: true },
  ];
  const r = corregirTest(ps, { a: 1, b: 1 });
  assert.equal(r.puntaje, 1);
  assert.equal(r.puntaje_max, 3);
  assert.equal(r.sin_responder, 1);
  assert.equal(r.detalle.tecnica.correctas, 1);
  assert.equal(r.detalle.seguridad.correctas, 0);
  assert.equal('correcta' in preguntaPublica(ps[0]), false);
});

test('validación de la hoja de vida', () => {
  const ok = validarPostulacion({
    cargo_codigo: '5,1',
    hoja_vida: { datosPersonales: { nombres: 'Juan', apellidos: 'Pérez', cedula: '12.345.678' }, contacto: { telefono: '0414-1234567' } },
    respuestas: { x: 2 },
  });
  assert.deepEqual(ok.errores, []);
  assert.equal(ok.cedula, 'V-12345678');
  assert.equal(ok.cargo?.familia, 'albanil');
  const mal = validarPostulacion({ hoja_vida: { datosPersonales: { nombres: '', apellidos: '', cedula: 'abc' }, contacto: {} } });
  assert.ok(mal.errores.length >= 3);
  const fijo = validarPostulacion({ cargo_codigo: 'OF-VEN', hoja_vida: { datosPersonales: { nombres: 'Ana', apellidos: 'Díaz', cedula: 'E-8123456' }, contacto: { telefono: '04121234567' } } }, { cargoFijo: 'TEC-CCTV' });
  assert.equal(fijo.cargo?.codigo, 'TEC-CCTV');
});

test('validación de preguntas editadas', () => {
  assert.equal(validarPregunta({ familia: 'redes', categoria: 'tecnica', enunciado: '¿Qué es?', opciones: ['a', 'b'], correcta: 1 }, esFamiliaTest).ok, true);
  assert.equal(validarPregunta({ familia: 'nada', categoria: 'tecnica', enunciado: '¿Qué es?', opciones: ['a', 'b'], correcta: 1 }, esFamiliaTest).ok, false);
  assert.equal(validarPregunta({ familia: 'redes', categoria: 'tecnica', enunciado: '¿Qué es?', opciones: ['a', 'b'], correcta: 5 }, esFamiliaTest).ok, false);
  assert.ok(CARGOS_POSTULACION.length > CARGOS_OBREROS.length);
});
