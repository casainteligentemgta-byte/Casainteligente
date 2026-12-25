import { normalizarTipoSangre } from '@/lib/registro/tipoSangre';
import { normalizarParentesco } from '@/lib/registro/parentesco';
/**
 * Hoja de vida FIJA del obrero (formato de la Gaceta Oficial, CCT de la rama construcción).
 *
 * Campos tomados de la definición legal que ya existe en el CRM:
 *   lib/talento/hojaVidaLegalVistaMeta.ts  (HOJA_VIDA_LEGAL_VISTA_FILAS)
 *   lib/registro/gacetaPostulacionTypes.ts (formulario de registro Gaceta)
 *   lib/talento/hojaVidaObreroCompleta.ts  (familiares dependientes y trabajos previos)
 *
 * No es editable por entidad ni por usuario: todos los obreros de todas las entidades
 * llenan exactamente estos campos. Se guarda en hoja_vida.gaceta con la misma estructura
 * de HojaVidaObreroCompleta, y además en los campos estándar (datosPersonales, contacto…)
 * para que el panel y el paso a trabajador sigan funcionando.
 */

export type SiNoG = '' | 'si' | 'no';

export type GacetaObrero = {
  datosPersonales: {
    primerNombre: string;
    segundoNombre: string;
    primerApellido: string;
    segundoApellido: string;
    cedulaIdentidad: string;
    edad: string;
    estadoCivil: string;
    lugarNacimiento: string;
    paisNacimiento: string;
    fechaNacimiento: string;
    nacionalidad: string;
    celular: string;
    telHabitacion: string;
    correoElectronico: string;
    direccionDomicilio: string;
    inscripcionIvss: SiNoG;
    zurdo: SiNoG;
    claseVisa: string;
    visaValidezHasta: string;
  };
  certificadoAntecedentesPenales: { antecedentesPenales: SiNoG; expedidoPor: string; lugar: string; fechaExpedicion: string };
  instruccionCapacitacion: {
    sabeLeer: SiNoG;
    instruccionPrimaria: boolean;
    instruccionSecundaria: boolean;
    tecnica: boolean;
    superior: boolean;
    profesionUOficioActual: string;
  };
  actividadGremial: { realizaActividad: SiNoG; federacionSindicatoGremio: string; cargoQueEjerce: string };
  antecedentesMedicos: {
    examenMedicoPrevio: SiNoG;
    efectuadoPor: string;
    fechaExamenMedico: string;
    tipoSangre: string;
    enfermedadesPadecidas: string;
    incapacidadesFisicasOFuncionales: string;
  };
  pesoMedidas: {
    peso: string;
    estatura: string;
    tallaCamisa: string;
    tallaPantalon: string;
    tallaBragas: string;
    medidaBotas: string;
    observaciones: string;
  };
  familiaresDependientes: Array<{ nombre: string; apellido: string; parentesco: string; fechaNacimiento: string; noAplica: boolean; observaciones: string }>;
  trabajosPrevios: Array<{ empresaPatrono: string; lugar: string; oficioOCargo: string; duracion: string; fechaRetiro: string; motivoRetiro: string }>;
};

const s = (v: unknown, max = 200) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const obj = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const sino = (v: unknown): SiNoG => {
  const n = String(v ?? '').trim().toLowerCase();
  if (n === 'si' || n === 'sí' || n === 'true') return 'si';
  if (n === 'no' || n === 'false') return 'no';
  return '';
};
const bool = (v: unknown) => v === true || v === 'true' || v === 'si' || v === 'sí';

export function normalizarGacetaObrero(entrada: unknown, cedula: string): GacetaObrero {
  const g = obj(entrada);
  const dp = obj(g.datosPersonales);
  const ap = obj(g.certificadoAntecedentesPenales);
  const ins = obj(g.instruccionCapacitacion);
  const gr = obj(g.actividadGremial);
  const me = obj(g.antecedentesMedicos);
  const pm = obj(g.pesoMedidas);
  const fam = Array.isArray(g.familiaresDependientes) ? (g.familiaresDependientes as unknown[]) : [];
  const trab = Array.isArray(g.trabajosPrevios) ? (g.trabajosPrevios as unknown[]) : [];
  return {
    datosPersonales: {
      primerNombre: s(dp.primerNombre, 60),
      segundoNombre: s(dp.segundoNombre, 60),
      primerApellido: s(dp.primerApellido, 60),
      segundoApellido: s(dp.segundoApellido, 60),
      cedulaIdentidad: cedula,
      edad: s(dp.edad, 3).replace(/\D/g, ''),
      estadoCivil: s(dp.estadoCivil, 30),
      lugarNacimiento: s(dp.lugarNacimiento, 120),
      paisNacimiento: s(dp.paisNacimiento, 60),
      fechaNacimiento: s(dp.fechaNacimiento, 20),
      nacionalidad: s(dp.nacionalidad, 40),
      celular: s(dp.celular, 30),
      telHabitacion: s(dp.telHabitacion, 30),
      correoElectronico: s(dp.correoElectronico, 120).toLowerCase(),
      direccionDomicilio: s(dp.direccionDomicilio, 300),
      inscripcionIvss: sino(dp.inscripcionIvss),
      zurdo: sino(dp.zurdo),
      claseVisa: s(dp.claseVisa, 60),
      visaValidezHasta: s(dp.visaValidezHasta, 30),
    },
    certificadoAntecedentesPenales: {
      antecedentesPenales: sino(ap.antecedentesPenales),
      expedidoPor: s(ap.expedidoPor, 120),
      lugar: s(ap.lugar, 120),
      fechaExpedicion: s(ap.fechaExpedicion, 20),
    },
    instruccionCapacitacion: {
      sabeLeer: sino(ins.sabeLeer),
      instruccionPrimaria: bool(ins.instruccionPrimaria),
      instruccionSecundaria: bool(ins.instruccionSecundaria),
      tecnica: bool(ins.tecnica),
      superior: bool(ins.superior),
      profesionUOficioActual: s(ins.profesionUOficioActual, 120),
    },
    actividadGremial: {
      realizaActividad: sino(gr.realizaActividad),
      federacionSindicatoGremio: s(gr.federacionSindicatoGremio, 160),
      cargoQueEjerce: s(gr.cargoQueEjerce, 120),
    },
    antecedentesMedicos: {
      examenMedicoPrevio: sino(me.examenMedicoPrevio),
      efectuadoPor: s(me.efectuadoPor, 120),
      fechaExamenMedico: s(me.fechaExamenMedico, 20),
      tipoSangre: s(normalizarTipoSangre(me.tipoSangre), 10),
      enfermedadesPadecidas: s(me.enfermedadesPadecidas, 400),
      incapacidadesFisicasOFuncionales: s(me.incapacidadesFisicasOFuncionales, 400),
    },
    pesoMedidas: {
      peso: s(pm.peso, 10),
      estatura: s(pm.estatura, 10),
      tallaCamisa: s(pm.tallaCamisa, 10),
      tallaPantalon: s(pm.tallaPantalon, 10),
      tallaBragas: s(pm.tallaBragas, 10),
      medidaBotas: s(pm.medidaBotas, 10),
      observaciones: s(pm.observaciones, 300),
    },
    familiaresDependientes: fam.slice(0, 8).map((x) => {
      const r = obj(x);
      return {
        nombre: s(r.nombre, 80),
        apellido: s(r.apellido, 80),
        parentesco: s(normalizarParentesco(r.parentesco), 40),
        fechaNacimiento: s(r.fechaNacimiento, 20),
        noAplica: bool(r.noAplica),
        observaciones: s(r.observaciones, 200),
      };
    }).filter((r) => r.noAplica || r.nombre || r.apellido || r.parentesco),
    trabajosPrevios: trab.slice(0, 8).map((x) => {
      const r = obj(x);
      return {
        empresaPatrono: s(r.empresaPatrono, 120),
        lugar: s(r.lugar, 120),
        oficioOCargo: s(r.oficioOCargo, 120),
        duracion: s(r.duracion, 40),
        fechaRetiro: s(r.fechaRetiro, 20),
        motivoRetiro: s(r.motivoRetiro, 200),
      };
    }).filter((r) => r.empresaPatrono || r.oficioOCargo || r.lugar),
  };
}

/** Pasa la hoja Gaceta al formato estándar de la postulación (para validar núcleo y mostrar en el panel). */
export function gacetaAHojaEstandar(g: GacetaObrero): Record<string, unknown> {
  const d = g.datosPersonales;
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
    formacion: [],
    cursos: '',
    experiencia: g.trabajosPrevios.map((t) => ({
      empresa: t.empresaPatrono,
      cargo: t.oficioOCargo,
      desde: t.duracion,
      hasta: t.fechaRetiro,
      descripcion: [t.lugar, t.motivoRetiro ? 'Motivo de retiro: ' + t.motivoRetiro : ''].filter(Boolean).join(' · '),
    })),
    referencias: [],
    habilidades: '',
    disponibilidad: '',
    gaceta: g,
  };
}

export function erroresGacetaObrero(g: GacetaObrero): string[] {
  const e: string[] = [];
  if (g.datosPersonales.primerNombre.length < 2) e.push('Escribe tu primer nombre.');
  if (g.datosPersonales.primerApellido.length < 2) e.push('Escribe tu primer apellido.');
  return e;
}
