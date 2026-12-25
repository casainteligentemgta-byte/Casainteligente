import test from 'node:test';
import assert from 'node:assert/strict';
import { ITEMS_COLORES, corregirColores, faltanColores, itemsColoresPublicos } from './testColores';
import { formatoHojaVida, gruposDeCategoria } from './categoriasReclutamiento';
import { empleadoAHojaEstandar, normalizarHojaEmpleado } from './hojaVidaEmpleado';

test('12 grupos, cada uno con los 4 colores', () => {
  assert.equal(ITEMS_COLORES.length, 12);
  for (const it of ITEMS_COLORES) assert.deepEqual([...it.frases.map((f) => f.color)].sort(), ['amarillo', 'azul', 'rojo', 'verde']);
});

test('la versión pública no revela colores', () => {
  assert.ok(!JSON.stringify(itemsColoresPublicos()).includes('rojo'));
});

test('corrige y detecta dominante', () => {
  const r: Record<string, { mas: number; menos: number }> = {};
  for (const it of ITEMS_COLORES) {
    r[it.id] = { mas: it.frases.findIndex((f) => f.color === 'verde'), menos: it.frases.findIndex((f) => f.color === 'rojo') };
  }
  const c = corregirColores(r);
  assert.equal(c.dominante, 'verde');
  assert.equal(c.completos, 12);
  assert.equal(faltanColores({}), 12);
});

test('categorías', () => {
  assert.deepEqual(gruposDeCategoria('obrero_confianza'), ['obra']);
  assert.deepEqual(gruposDeCategoria('empleado'), ['oficina', 'tecnico']);
  assert.equal(formatoHojaVida('empleado', 'oficina'), 'empleado');
  assert.equal(formatoHojaVida('obrero_confianza', 'obra'), 'gaceta');
  assert.equal(formatoHojaVida(null, 'obra'), 'gaceta');
});

test('hoja empleado', () => {
  const h = normalizarHojaEmpleado({ datosPersonales: { primerNombre: 'Ana', primerApellido: 'Pérez', celular: '04141234567' }, formacion: { nivelAcademico: 'TSU', tituloObtenido: 'Administración' } }, 'V-1');
  const e = empleadoAHojaEstandar(h) as { datosPersonales: { nombres: string } };
  assert.equal(e.datosPersonales.nombres, 'Ana');
});
