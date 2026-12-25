import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizarPlantilla, plantillaBase, validarRespuestasPlantilla, faltantesBaseRequeridos, grupoDeTipo } from './plantillasHojaVida';
import { gacetaAHojaEstandar, normalizarGacetaObrero } from './hojaVidaObreroGaceta';
import { validarPostulacion } from './postulacionesLogica';
import { HOJA_VIDA_LEGAL_VISTA_FILAS } from '@/lib/talento/hojaVidaLegalVistaMeta';

test('plantilla base tiene núcleo obligatorio', () => {
  const b = plantillaBase();
  for (const k of ['nombres', 'apellidos', 'cedula', 'telefono']) {
    const c = b.find((x) => x.clave === k);
    assert.ok(c?.nucleo && c.requerido, k);
  }
});

test('normalizar: núcleo no se puede quitar ni volver opcional; campos propios válidos', () => {
  const n = normalizarPlantilla([
    { clave: 'cedula', etiqueta: 'Cédula', requerido: false },
    { clave: 'c_licencia', etiqueta: 'Licencia de conducir', tipo: 'si_no', requerido: true },
    { clave: 'c_nivel', etiqueta: 'Nivel', tipo: 'lista', opciones: ['A', 'B'] },
  ]);
  assert.ok(n.ok);
  if (!n.ok) return;
  for (const k of ['nombres', 'apellidos', 'cedula', 'telefono']) assert.ok(n.campos.some((c) => c.clave === k && c.requerido), k);
  assert.equal(n.campos.find((c) => c.clave === 'direccion'), undefined);
  assert.ok(n.campos.some((c) => c.clave === 'c_licencia' && c.requerido));
});

test('normalizar rechaza lista corta y tipos de grupo propios', () => {
  assert.equal(normalizarPlantilla([{ clave: 'c_x', etiqueta: 'X', tipo: 'lista', opciones: ['A'] }]).ok, false);
  assert.equal(normalizarPlantilla([{ clave: 'c_y', etiqueta: 'Y', tipo: 'formacion' }]).ok, false);
});

test('respuestas propias: requeridos, número, sí/no y lista', () => {
  const n = normalizarPlantilla([
    ...plantillaBase(),
    { clave: 'c_anios', etiqueta: 'Años', tipo: 'numero', requerido: true },
    { clave: 'c_lic', etiqueta: 'Licencia', tipo: 'si_no' },
    { clave: 'c_turno', etiqueta: 'Turno', tipo: 'lista', opciones: ['Día', 'Noche'] },
  ]);
  assert.ok(n.ok);
  if (!n.ok) return;
  const mal = validarRespuestasPlantilla(n.campos, { c_anios: 'dos', c_lic: 'si', c_turno: 'Tarde' });
  assert.equal(mal.errores.length, 2);
  const bien = validarRespuestasPlantilla(n.campos, { c_anios: '3', c_lic: 'si', c_turno: 'Día' });
  assert.deepEqual(bien.errores, []);
  assert.equal(bien.valores.c_lic, 'Sí');
  const falta = validarRespuestasPlantilla(n.campos, {});
  assert.ok(falta.errores.some((e) => e.includes('Años')));
});

test('base requerido marcado en plantilla', () => {
  const campos = plantillaBase().map((c) => (c.clave === 'direccion' ? { ...c, requerido: true } : c));
  const e = faltantesBaseRequeridos(campos, { datosPersonales: { direccion: '' }, contacto: {} }, []);
  assert.equal(e.length, 1);
});

test('gaceta: nombres compuestos y validación estándar del núcleo', () => {
  const g = normalizarGacetaObrero({ datosPersonales: { primerNombre: 'José', segundoNombre: 'Luis', primerApellido: 'Pérez', segundoApellido: 'Díaz', celular: '0414-1234567', inscripcionIvss: 'si' } }, 'V-12345678');
  const hoja = gacetaAHojaEstandar(g);
  const v = validarPostulacion({ hoja_vida: hoja, cargo_codigo: '1.1' });
  assert.deepEqual(v.errores, []);
  assert.equal(v.nombre, 'José Luis Pérez Díaz');
  assert.equal(g.datosPersonales.inscripcionIvss, 'si');
});

test('gaceta cubre los campos legales documentados', () => {
  const g = normalizarGacetaObrero({}, '') as unknown as Record<string, Record<string, unknown>>;
  const mapa: Record<string, [string, string]> = {
    telHabitacion: ['datosPersonales', 'telHabitacion'],
    inscripcionIvss: ['datosPersonales', 'inscripcionIvss'],
    claseVisa: ['datosPersonales', 'claseVisa'],
    lugarCap: ['certificadoAntecedentesPenales', 'lugar'],
    tecnica: ['instruccionCapacitacion', 'tecnica'],
    profesionUOficioActual: ['instruccionCapacitacion', 'profesionUOficioActual'],
    federacionSindicatoGremio: ['actividadGremial', 'federacionSindicatoGremio'],
    incapacidadesFisicasOFuncionales: ['antecedentesMedicos', 'incapacidadesFisicasOFuncionales'],
    medidaBotas: ['pesoMedidas', 'medidaBotas'],
    observacionesMedidas: ['pesoMedidas', 'observaciones'],
  };
  for (const fila of HOJA_VIDA_LEGAL_VISTA_FILAS) {
    if (['fotoUrl', 'fotoCedulaUrl', 'cargoUOficio'].includes(fila.id)) continue;
    const [sec, key] = mapa[fila.id] ?? [null, fila.id];
    const secciones = sec ? [sec] : Object.keys(g);
    assert.ok(secciones.some((s) => key in (g[s] ?? {})), fila.id);
  }
});

test('grupos por tipo', () => {
  assert.equal(grupoDeTipo('obrero'), 'obra');
  assert.equal(grupoDeTipo('tecnico'), 'tecnico');
});
