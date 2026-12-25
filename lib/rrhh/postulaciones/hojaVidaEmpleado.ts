import { normalizarTipoSangre } from '@/lib/registro/tipoSangre';
import { normalizarParentesco } from '@/lib/registro/parentesco';
/**
 * Hoja de vida de EMPLEADO: adaptación de la hoja de vida del obrero (Gaceta) para personal
 * empleado. Luis (25-12-2026): «por ahora deja la de obrero para empleado, revísala y
 * adecúala a empleados. De todos modos después la revisamos.»
 *
 * Cambios respecto a la del obrero:
 *  - Se quitan campos propios de obra: zurdo, peso y medidas (tallas), bragas/botas.
 *  - La instrucción pasa a nivel académico + título obtenido + cursos.
 *  - Se agregan experiencia laboral (con funciones), referencias laborales/personales,
 *    idiomas, manejo de herramientas informáticas y disponibilidad.
 *  - Se conservan identificación, contacto, IVSS, visa, antecedentes penales, actividad gremial
 *    y datos médicos básicos (tipo de sangre, alergias/enfermedades) y familiares.
 */

type SiNoG = '' | 'si' | 'no';

export type HojaEmpleado = {
  datosPersonales: {
    primerNombre: string; segundoNombre: string; primerApellido: string; segundoApellido: string;
    cedulaIdentidad: string; fechaNacimiento: string; edad: string; estadoCivil: string;
    lugarNacimiento: string; paisNacimiento: string; nacionalidad: string;
    celular: string; telHabitacion: string; correoElectronico: string; direccionDomicilio: string;
    inscripcionIvss: SiNoG; claseVisa: string; visaValidezHasta: string;
  };
  formacion: {
    nivelAcademico: string; tituloObtenido: string; institucion: string; anioGraduacion: string;
    cursosCertificaciones: string; idiomas: string; herramientasInformaticas: string;
  };
  experiencia: Array<{ empresa: string; cargo: string; desde: string; hasta: string; funciones: string; motivoRetiro: string }>;
  referencias: Array<{ nombre: string; relacion: string; empresa: string; telefono: string }>;
  certificadoAntecedentesPenales: { antecedentesPenales: SiNoG; expedidoPor: string; fechaExpedicion: string };
  actividadGremial: { realizaActividad: SiNoG; federacionSindicatoGremio: string };
  salud: { tipoSangre: string; enfermedadesOAlergias: string };
  familiaresDependientes: Array<{ nombre: string; apellido: string; parentesco: string; fechaNacimiento: string }>;
  disponibilidad: string;
  aspiracionSalarial: string;
};

export const NIVELES_ACADEMICOS = ['Primaria', 'Bachillerato', 'Técnico medio', 'TSU', 'Universitario', 'Postgrado'] as const;

const s = (v: unknown, max = 200) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const obj = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const sino = (v: unknown): SiNoG => {
  const n = String(v ?? '').trim().toLowerCase();
  if (n === 'si' || n === 'sí' || n === 'true') return 'si';
  if (n === 'no' || n === 'false') return 'no';
  return '';
};
const arr = (v: unknown) => (Array.isArray(v) ? (v as unknown[]) : []);

export function normalizarHojaEmpleado(entrada: unknown, cedula: string): HojaEmpleado {
  const h = obj(entrada);
  const dp = obj(h.datosPersonales);
  const fo = obj(h.formacion);
  const ap = obj(h.certificadoAntecedentesPenales);
  const gr = obj(h.actividadGremial);
  const sa = obj(h.salud);
  return {
    datosPersonales: {
      primerNombre: s(dp.primerNombre, 60),
      segundoNombre: s(dp.segundoNombre, 60),
      primerApellido: s(dp.primerApellido, 60),
      segundoApellido: s(dp.segundoApellido, 60),
      cedulaIdentidad: cedula,
      fechaNacimiento: s(dp.fechaNacimiento, 20),
      edad: s(dp.edad, 3).replace(/\D/g, ''),
      estadoCivil: s(dp.estadoCivil, 30),
      lugarNacimiento: s(dp.lugarNacimiento, 120),
      paisNacimiento: s(dp.paisNacimiento, 60),
      nacionalidad: s(dp.nacionalidad, 40),
      celular: s(dp.celular, 30),
      telHabitacion: s(dp.telHabitacion, 30),
      correoElectronico: s(dp.correoElectronico, 120).toLowerCase(),
      direccionDomicilio: s(dp.direccionDomicilio, 300),
      inscripcionIvss: sino(dp.inscripcionIvss),
      claseVisa: s(dp.claseVisa, 60),
      visaValidezHasta: s(dp.visaValidezHasta, 30),
    },
    formacion: {
      nivelAcademico: s(fo.nivelAcademico, 40),
      tituloObtenido: s(fo.tituloObtenido, 120),
      institucion: s(fo.institucion, 120),
      anioGraduacion: s(fo.anioGraduacion, 10),
      cursosCertificaciones: s(fo.cursosCertificaciones, 1000),
      idiomas: s(fo.idiomas, 300),
      herramientasInformaticas: s(fo.herramientasInformaticas, 500),
    },
    experiencia: arr(h.experiencia).slice(0, 8).map((x) => {
      const r = obj(x);
      return { empresa: s(r.empresa, 120), cargo: s(r.cargo, 120), desde: s(r.desde, 20), hasta: s(r.hasta, 20), funciones: s(r.funciones, 600), motivoRetiro: s(r.motivoRetiro, 200) };
    }).filter((r) => r.empresa || r.cargo),
    referencias: arr(h.referencias).slice(0, 6).map((x) => {
      const r = obj(x);
      return { nombre: s(r.nombre, 120), relacion: s(r.relacion, 80), empresa: s(r.empresa, 120), telefono: s(r.telefono, 30) };
    }).filter((r) => r.nombre || r.telefono),
    certificadoAntecedentesPenales: {
      antecedentesPenales: sino(ap.antecedentesPenales),
      expedidoPor: s(ap.expedidoPor, 120),
      fechaExpedicion: s(ap.fechaExpedicion, 20),
    },
    actividadGremial: { realizaActividad: sino(gr.realizaActividad), federacionSindicatoGremio: s(gr.federacionSindicatoGremio, 160) },
    salud: { tipoSangre: s(normalizarTipoSangre(sa.tipoSangre), 10), enfermedadesOAlergias: s(sa.enfermedadesOAlergias, 400) },
    familiaresDependientes: arr(h.familiaresDependientes).slice(0, 8).map((x) => {
      const r = obj(x);
      return { nombre: s(r.nombre, 80), apellido: s(r.apellido, 80), parentesco: s(normalizarParentesco(r.parentesco), 40), fechaNacimiento: s(r.fechaNacimiento, 20) };
    }).filter((r) => r.nombre || r.apellido),
    disponibilidad: s(h.disponibilidad, 60),
    aspiracionSalarial: s(h.aspiracionSalarial, 60),
  };
}

/** Pasa la hoja de empleado al formato estándar de la postulación. */
export function empleadoAHojaEstandar(h: HojaEmpleado): Record<string, unknown> {
  const d = h.datosPersonales;
  const f = h.formacion;
  return {
    datosPersonales: {
      nombres: [d.primerNombre, d.segundoNombre].filter(Boolean).join(' '),
      apellidos: [d.primerApellido, d.segundoApellido].filter(Boolean).join(' '),
      cedula: d.cedulaIdentidad,
      fechaNacimiento: d.fechaNacimiento,
      estadoCivil: d.estadoCivil,
      nacionalidad: d.nacionalidad,
      direccion: d.direccionDomicilio,
    },
    contacto: { telefono: d.celular, email: d.correoElectronico, emergenciaNombre: '', emergenciaTelefono: '' },
    formacion: f.nivelAcademico || f.tituloObtenido || f.institucion ? [{ nivel: f.nivelAcademico, institucion: f.institucion, titulo: f.tituloObtenido, anio: f.anioGraduacion }] : [],
    cursos: f.cursosCertificaciones,
    experiencia: h.experiencia.map((x) => ({ empresa: x.empresa, cargo: x.cargo, desde: x.desde, hasta: x.hasta, descripcion: [x.funciones, x.motivoRetiro ? 'Motivo de retiro: ' + x.motivoRetiro : ''].filter(Boolean).join(' · ') })),
    referencias: h.referencias.map((r) => ({ nombre: r.nombre, relacion: [r.relacion, r.empresa].filter(Boolean).join(' · '), telefono: r.telefono })),
    habilidades: [f.herramientasInformaticas, f.idiomas ? 'Idiomas: ' + f.idiomas : ''].filter(Boolean).join(' · '),
    disponibilidad: h.disponibilidad,
    aspiracionSalarial: h.aspiracionSalarial,
    empleado: h,
  };
}

export function erroresHojaEmpleado(h: HojaEmpleado): string[] {
  const e: string[] = [];
  if (h.datosPersonales.primerNombre.length < 2) e.push('Escribe tu primer nombre.');
  if (h.datosPersonales.primerApellido.length < 2) e.push('Escribe tu primer apellido.');
  return e;
}
