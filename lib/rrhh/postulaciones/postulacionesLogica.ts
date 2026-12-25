import { cargoPostulacionPorCodigo, type CargoPostulacion } from './cargosPostulacion';
import { digitosCedula, normalizarCedulaRegistro, normalizarFecha } from '@/lib/rrhh/registroTrabajadores';

/** Validación y corrección de las postulaciones públicas (hoja de vida + test por cargo). */

export type CategoriaPregunta = 'tecnica' | 'seguridad' | 'actitud';

export type PreguntaTest = {
  id: string;
  familia: string;
  categoria: CategoriaPregunta;
  enunciado: string;
  opciones: string[];
  correcta: number;
  orden: number;
  activa: boolean;
};

/** Pregunta tal como se envía al postulante: sin la respuesta correcta. */
export type PreguntaPublica = Omit<PreguntaTest, 'correcta' | 'familia' | 'activa' | 'orden'>;

export type Experiencia = { empresa: string; cargo: string; desde: string; hasta: string; descripcion: string };
export type Referencia = { nombre: string; relacion: string; telefono: string };
export type Formacion = { nivel: string; institucion: string; titulo: string; anio: string };

export type HojaVidaPostulacion = {
  datosPersonales: {
    nombres: string;
    apellidos: string;
    cedula: string;
    fechaNacimiento: string;
    estadoCivil: string;
    nacionalidad: string;
    direccion: string;
  };
  contacto: {
    telefono: string;
    email: string;
    emergenciaNombre: string;
    emergenciaTelefono: string;
  };
  formacion: Formacion[];
  cursos: string;
  experiencia: Experiencia[];
  referencias: Referencia[];
  habilidades: string;
  disponibilidad: string;
  aspiracionSalarial: string;
};

/** tipo: foto | cedula | cv, o campo_<clave> para un campo de archivo propio de una plantilla. */
export type ArchivoPostulacion = { tipo: string; path: string; nombre: string; mime: string };

export const NIVELES_FORMACION = ['Ninguno', 'Primaria', 'Bachillerato', 'Técnico medio', 'TSU', 'Universitario', 'Postgrado'] as const;

const s = (v: unknown, max = 300) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

function lista<T>(v: unknown, map: (x: Record<string, unknown>) => T, max: number): T[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((x) => x && typeof x === 'object')
    .slice(0, max)
    .map((x) => map(x as Record<string, unknown>))
    .filter((x) => Object.values(x as Record<string, string>).some((y) => String(y ?? '').trim()));
}

export type EntradaPostulacion = {
  hoja_vida?: unknown;
  cargo_codigo?: unknown;
  respuestas?: unknown;
  archivos?: unknown;
  sitio_web?: unknown; // honeypot
  inicio_ms?: unknown;
};

export type PostulacionValidada = {
  hoja: HojaVidaPostulacion;
  nombre: string;
  cedula: string;
  cedula_digitos: string;
  cargo: CargoPostulacion | null;
  respuestas: Record<string, number>;
  archivos: ArchivoPostulacion[];
  errores: string[];
};

export function validarPostulacion(e: EntradaPostulacion, opts: { cargoFijo?: string | null } = {}): PostulacionValidada {
  const errores: string[] = [];
  const hv = (e.hoja_vida && typeof e.hoja_vida === 'object' ? e.hoja_vida : {}) as Record<string, unknown>;
  const dp = (hv.datosPersonales && typeof hv.datosPersonales === 'object' ? hv.datosPersonales : {}) as Record<string, unknown>;
  const ct = (hv.contacto && typeof hv.contacto === 'object' ? hv.contacto : {}) as Record<string, unknown>;

  const nombres = s(dp.nombres, 80);
  const apellidos = s(dp.apellidos, 80);
  if (nombres.length < 2) errores.push('Escribe tus nombres.');
  if (apellidos.length < 2) errores.push('Escribe tus apellidos.');

  const { cedula } = normalizarCedulaRegistro(s(dp.cedula, 20));
  const dig = digitosCedula(cedula);
  if (!cedula || dig.length < 5 || dig.length > 9) errores.push('Cédula inválida. Usa V o E y el número, por ejemplo V-12345678.');

  const fnRaw = s(dp.fechaNacimiento, 20);
  const fechaNacimiento = fnRaw ? normalizarFecha(fnRaw) : '';
  if (fnRaw && !fechaNacimiento) errores.push('Fecha de nacimiento inválida.');

  const telefono = s(ct.telefono, 30);
  if (telefono.replace(/\D/g, '').length < 10) errores.push('Escribe un teléfono de contacto válido (con código de área).');
  const email = s(ct.email, 120).toLowerCase();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errores.push('El correo electrónico no es válido.');

  const cargoCod = s(opts.cargoFijo || e.cargo_codigo, 20);
  const cargo = cargoPostulacionPorCodigo(cargoCod);
  if (!cargoCod) errores.push('Elige el cargo al que aspiras.');
  else if (!cargo) errores.push('El cargo elegido no es válido.');

  const hoja: HojaVidaPostulacion = {
    datosPersonales: {
      nombres,
      apellidos,
      cedula: cedula || s(dp.cedula, 20),
      fechaNacimiento,
      estadoCivil: s(dp.estadoCivil, 30),
      nacionalidad: s(dp.nacionalidad, 40),
      direccion: s(dp.direccion, 300),
    },
    contacto: {
      telefono,
      email,
      emergenciaNombre: s(ct.emergenciaNombre, 120),
      emergenciaTelefono: s(ct.emergenciaTelefono, 30),
    },
    formacion: lista(hv.formacion, (x) => ({
      nivel: s(x.nivel, 40),
      institucion: s(x.institucion, 120),
      titulo: s(x.titulo, 120),
      anio: s(x.anio, 10),
    }), 8),
    cursos: s(hv.cursos, 1000),
    experiencia: lista(hv.experiencia, (x) => ({
      empresa: s(x.empresa, 120),
      cargo: s(x.cargo, 120),
      desde: s(x.desde, 20),
      hasta: s(x.hasta, 20),
      descripcion: s(x.descripcion, 600),
    }), 10),
    referencias: lista(hv.referencias, (x) => ({
      nombre: s(x.nombre, 120),
      relacion: s(x.relacion, 80),
      telefono: s(x.telefono, 30),
    }), 6),
    habilidades: s(hv.habilidades, 1000),
    disponibilidad: s(hv.disponibilidad, 60),
    aspiracionSalarial: s(hv.aspiracionSalarial, 60),
  };

  const respuestas: Record<string, number> = {};
  if (e.respuestas && typeof e.respuestas === 'object' && !Array.isArray(e.respuestas)) {
    for (const [k, v] of Object.entries(e.respuestas as Record<string, unknown>)) {
      const n = Number(v);
      if (Number.isInteger(n) && n >= 0 && n < 20) respuestas[k] = n;
    }
  } else if (Array.isArray(e.respuestas)) {
    for (const r of e.respuestas as Array<{ pregunta_id?: unknown; opcion?: unknown }>) {
      const n = Number(r?.opcion);
      if (r?.pregunta_id && Number.isInteger(n) && n >= 0 && n < 20) respuestas[String(r.pregunta_id)] = n;
    }
  }

  const archivos: ArchivoPostulacion[] = [];
  if (Array.isArray(e.archivos)) {
    for (const a of (e.archivos as Array<Record<string, unknown>>).slice(0, 15)) {
      const tipo = String(a?.tipo ?? '');
      const path = String(a?.path ?? '');
      if ((tipo === 'foto' || tipo === 'selfie' || tipo === 'cedula' || tipo === 'cv' || /^campo_c_[a-zA-Z0-9_]{1,50}$/.test(tipo)) && /^postulaciones\/[A-Za-z0-9_./-]+$/.test(path) && !path.includes('..')) {
        archivos.push({ tipo, path, nombre: s(a.nombre, 120), mime: s(a.mime, 80) });
      }
    }
  }

  return {
    hoja,
    nombre: `${nombres} ${apellidos}`.trim(),
    cedula: hoja.datosPersonales.cedula,
    cedula_digitos: dig,
    cargo,
    respuestas,
    archivos,
    errores,
  };
}

export type ResultadoTest = {
  puntaje: number;
  puntaje_max: number;
  porcentaje: number;
  detalle: Record<CategoriaPregunta, { correctas: number; total: number }>;
  respuestas: Array<{
    pregunta_id: string;
    categoria: CategoriaPregunta;
    enunciado: string;
    opciones: string[];
    elegida: number | null;
    correcta: number;
    acierto: boolean;
  }>;
  sin_responder: number;
};

/** Corrige el test: cada pregunta activa vale 1 punto. */
export function corregirTest(preguntas: PreguntaTest[], respuestas: Record<string, number>): ResultadoTest {
  const detalle: ResultadoTest['detalle'] = {
    tecnica: { correctas: 0, total: 0 },
    seguridad: { correctas: 0, total: 0 },
    actitud: { correctas: 0, total: 0 },
  };
  let puntaje = 0;
  let sin = 0;
  const out: ResultadoTest['respuestas'] = [];
  for (const p of preguntas) {
    const elegida = respuestas[p.id];
    const tiene = Number.isInteger(elegida) && elegida >= 0 && elegida < p.opciones.length;
    if (!tiene) sin++;
    const acierto = tiene && elegida === p.correcta;
    detalle[p.categoria].total++;
    if (acierto) {
      puntaje++;
      detalle[p.categoria].correctas++;
    }
    out.push({
      pregunta_id: p.id,
      categoria: p.categoria,
      enunciado: p.enunciado,
      opciones: p.opciones,
      elegida: tiene ? elegida : null,
      correcta: p.correcta,
      acierto,
    });
  }
  const max = preguntas.length;
  return {
    puntaje,
    puntaje_max: max,
    porcentaje: max ? Math.round((puntaje / max) * 10000) / 100 : 0,
    detalle,
    respuestas: out,
    sin_responder: sin,
  };
}

export function preguntaPublica(p: PreguntaTest): PreguntaPublica {
  return { id: p.id, categoria: p.categoria, enunciado: p.enunciado, opciones: p.opciones };
}

/** Valida una pregunta editada por RRHH. */
export function validarPregunta(b: Record<string, unknown>, esFamilia: (f: unknown) => boolean): { ok: true; valor: Omit<PreguntaTest, 'id'> } | { ok: false; error: string } {
  const familia = s(b.familia, 40);
  if (!esFamilia(familia)) return { ok: false, error: 'Familia de cargo inválida.' };
  const categoria = s(b.categoria, 20) as CategoriaPregunta;
  if (!['tecnica', 'seguridad', 'actitud'].includes(categoria)) return { ok: false, error: 'Categoría inválida.' };
  const enunciado = s(b.enunciado, 600);
  if (enunciado.length < 5) return { ok: false, error: 'Escribe el enunciado.' };
  const opciones = Array.isArray(b.opciones) ? (b.opciones as unknown[]).map((o) => s(o, 300)).filter(Boolean) : [];
  if (opciones.length < 2 || opciones.length > 6) return { ok: false, error: 'La pregunta debe tener entre 2 y 6 opciones.' };
  const correcta = Number(b.correcta);
  if (!Number.isInteger(correcta) || correcta < 0 || correcta >= opciones.length) return { ok: false, error: 'Marca cuál es la opción correcta.' };
  const orden = Number.isFinite(Number(b.orden)) ? Math.trunc(Number(b.orden)) : 0;
  return { ok: true, valor: { familia, categoria, enunciado, opciones, correcta, orden, activa: b.activa !== false } };
}

export const ESTADOS_POSTULACION = ['recibida', 'aprobada', 'registrada', 'vinculada', 'rechazada'] as const;
export type EstadoPostulacion = (typeof ESTADOS_POSTULACION)[number];
