/**
 * Plantillas verbatim del Contrato Individual de Trabajo por Obra Determinada.
 * Solo se sustituyen los espacios en blanco (______) y las formas de género
 * DIRECTOR(A) / venezolano(a) / el ciudadano. El resto del texto legal no se altera.
 */

import { cargoPorCodigo } from '@/lib/constants/cargosObreros';
import { resolverOficio } from '@/lib/rrhh/cargaMasivaObreros';
import { construirCodigoExpedienteContrato } from '@/lib/talento/codigoExpedienteContrato';
import { razonSocialPatronoParaContratoPdf } from '@/lib/talento/razonSocialContratoPdf';
import {
  articuloCiudadano,
  cargoDirectorGenero,
  esFemeninoContrato,
  nacionalidadTrabajadorContrato,
} from '@/lib/contratos-obra/genero';
import { formatoBsVe, partesFechaEs } from '@/lib/contratos-obra/fechas';
import type {
  CategoriaContratoObra,
  DatosEmpresaContrato,
  DatosObraContrato,
  DatosTrabajadorContrato,
} from '@/lib/contratos-obra/tipos';
import { INGRESO_SEMANAL_USD } from '@/lib/contratos-obra/tipos';

const CUERPO_COMUN = `CONTRATO INDIVIDUAL DE TRABAJO POR OBRA DETERMINADA
Expediente: {{EXPEDIENTE}}
Entre {{EMPRESA_NOMBRE}}, c.a, Sociedad Mercantil domiciliada en {{EMPRESA_DOMICILIO}}, {{EMPRESA_SECTOR}}, Municipio {{EMPRESA_MUNICIPIO}} del estado Nueva Esparta, inscrita por ante el Registro Mercantil {{RM_OFICINA}} de la Circunscripción Judicial del Estado Nueva Esparta, en fecha {{RM_DIA}} de {{RM_MES}} de {{RM_ANIO}}, quedando anotada bajo el N° {{RM_NUMERO}}, Tomo {{RM_TOMO}}, representada en este acto por su {{REP_CARGO}} {{REP_NOMBRE}}, {{REP_NACIONALIDAD}}, mayor de edad, titular de la cédula de Identidad número {{REP_CEDULA_FMT}}, hábil en derecho, {{REP_ESTADO_CIVIL}} y de este domicilio, quien a los efectos de este contrato se denominará LA ENTIDAD DE TRABAJO, por una parte y por la otra {{TRAB_ARTICULO}} {{TRAB_NOMBRE}}, {{TRAB_NACIONALIDAD}}, mayor de edad, titular de la cédula de identidad número {{TRAB_CEDULA_FMT}}, hábil en derecho, {{TRAB_ESTADO_CIVIL}} y de este domicilio; quien en lo sucesivo se denominará EL TRABAJADOR, se ha convenido en celebrar, como en efecto se celebra, el presente Contrato de Trabajo para una Obra Determinada, conforme a lo establecido en el Artículo 63 de la Ley Orgánica de Trabajo de los Trabajadores y Trabajadoras, y las cláusulas 18 y 19 de la vigente Convención Colectiva de Trabajo para la Rama de la Industria de la Construcción, conexos, afines y similares de la República Bolivariana de Venezuela (en adelante, "la Convención"), el cual se regirá por las Cláusulas que se estipulan a continuación:
PRIMERA: OBJETO Y MODALIDAD. Este contrato se celebra bajo la modalidad de OBRA DETERMINADA (Art. 63 de la LOTTT), específicamente para la ejecución de la fase técnica de: {{FASE_1}}; {{FASE_2}}; {{FASE_3}}; {{FASE_4}}; {{FASE_5}}, dentro de la obra denominada: {{OBRA_NOMBRE}}. LA ENTIDAD DE TRABAJO tiene como objeto la explotación de actividades comerciales y de la industria de la construcción, y a tales efectos contrata a EL TRABAJADOR para que desempeñe el cargo de: {{CARGO}}, cargo establecido en el Tabulador de Oficios y Salarios Básicos de la Convención Colectiva vigente. EL TRABAJADOR se obliga a: 1.- Poner a disposición su capacidad normal de trabajo en las labores propias de su oficio y en las anexas y complementarias a este. 2.- Ejecutar las actividades inherentes al cargo, conforme a la cláusula 12 de la Convención. 3.- Usar obligatoriamente el uniforme y equipos de protección (guantes, lentes, botas, etc.) según la LOPCYMAT. 4.- Mantener el orden del área asignada y el buen estado de maquinarias y herramientas. 5.- Ejecutar las tareas propias del oficio conforme al tabulador de la Convención Colectiva, a saber: {{TAREAS}}. 6.- Aplicar los conocimientos técnicos propios de dicho oficio ({{CONOCIMIENTOS}}) en las labores asignadas por LA ENTIDAD DE TRABAJO.
SEGUNDA: PERIODO DE PRUEBA. Conforme a la cláusula 10 de la Convención, se acuerda un PERIODO DE PRUEBA DE TREINTA (30) DÍAS continuos contados a partir de la fecha de inicio de la prestación del servicio. Durante este lapso, LA ENTIDAD DE TRABAJO apreciará los conocimientos y aptitudes de EL TRABAJADOR para el oficio contratado. Cualquiera de las partes podrá dar por terminada la relación dentro de dicho lapso sin preaviso ni indemnización por terminación, pero LA ENTIDAD DE TRABAJO pagará a EL TRABAJADOR los salarios, beneficios y conceptos legales y convencionales causados hasta la fecha de terminación. Si EL TRABAJADOR ya hubiere prestado servicios a LA ENTIDAD DE TRABAJO en el mismo oficio, no habrá período de prueba.
TERCERA: DURACIÓN Y TERMINACIÓN. La relación de trabajo está sujeta exclusivamente a la culminación física de la fase técnica descrita en la Cláusula Primera (art. 63 LOTTT; cl. 19 de la Convención). El vínculo se extinguirá una vez firmada el Acta de Culminación en el Libro de Obra por el Supervisor, lo cual LA ENTIDAD DE TRABAJO notificará por escrito a EL TRABAJADOR, con su firma y huella. La terminación es independiente de la entrega formal del inmueble al propietario. Conforme al último aparte del art. 63 LOTTT y a la cl. 19 de la Convención, la celebración de contratos sucesivos para otras obras no convierte la relación en una de tiempo indeterminado. La terminación no afecta los derechos legales y convencionales de EL TRABAJADOR.
CUARTA: JORNADA, HORARIO Y RENDIMIENTO. La jornada semanal será de cuarenta (40) horas de trabajo efectivo: De lunes a jueves, de 7:00 a.m. a 5:00 p.m., con una (1) hora de descanso y alimentación, y los viernes de 7:00 a.m. a 11:00 a.m. Conforme al art. 175 de la LOTTT, las partes acuerdan que la jornada diaria de lunes a jueves exceda de ocho (8) horas, compensándose dicho exceso con la menor duración de la jornada del viernes, sin que en ningún caso la jornada semanal exceda de cuarenta (40) horas. CONTROL: EL TRABAJADOR debe firmar diariamente su registro de avance en el Libro de Obra. La inobservancia del horario en 4 oportunidades en un mes o la negativa a firmar el registro constituirá falta grave a las obligaciones que impone la relación de trabajo (Art. 79 literal "i" LOTTT).
QUINTA: LUGAR DE TRABAJO Y DIRECCIÓN. Los servicios se prestarán en: {{LUGAR_TRABAJO}}. LA ENTIDAD DE TRABAJO ejercerá su facultad de dirección para el mejor desempeño de la obra.
SEXTA: REMUNERACIÓN. EL TRABAJADOR percibirá un ingreso semanal total convenido de {{INGRESO_SEMANAL_LETRAS}} (USD {{INGRESO_SEMANAL_USD}}), pagadero semanalmente en bolívares a la tasa oficial del BCV del día de pago, siempre que haya causado íntegramente el bono de asistencia del literal b; en caso contrario, el ingreso de esa semana será el convenido menos el monto de dicho bono.
Se integra por los siguientes conceptos, cada uno con su propia naturaleza y causa:
a.- Salario básico (salarial): el cien por ciento (100 %) del salario básico diario fijado para el oficio contratado (Oficio N° {{OFICIO_N}}, Nivel {{OFICIO_NIVEL}}) en el Tabulador de Oficios y Salarios vigente de la Convención, por siete (7) días, incluidos los descansos (cl. 8). Conforme al acuerdo de la Comisión de Avenimiento del 17/08/2026 (cl. 44: aumento único del 100 % sobre los Salarios Básicos del Tabulador vigente el 26/03/2026), homologado mediante Auto de Homologación N° 2026-021 del 19/08/2026 de la Dirección de Inspectoría Nacional y Otros Asuntos Colectivos del Trabajo del Sector Privado (Exp. N° 082-2022-04-00008), dicho salario es hoy de Bs. {{SALARIO_DIARIO_BS}} diarios (Bs. {{SALARIO_SEMANAL_BS}} semanales). Se ajustará automáticamente a cada nuevo Tabulador, aumento o acta que se homologue en lo sucesivo, sin multiplicadores, y es la base de cálculo de los conceptos salariales.
b.- Bono de asistencia puntual y perfecta (salarial; cl. 41 de la Convención): seis (6) días de salario básico por mes calendario, pagaderos por semana. EL TRABAJADOR lo causa en cada semana en la que asista de manera puntual y perfecta todos los días laborables y cumpla a cabalidad el horario. Lo pierde, y no se le paga, únicamente en la semana en que incurra en una inasistencia injustificada o en un retardo o salida anticipada injustificados. En las semanas siguientes se vuelve a pagar normalmente si se cumple la asistencia, y no se devuelve lo cobrado en semanas anteriores. Se tiene como semana del mes aquella cuyo último día laborable cae en él. No son inasistencias, conforme a la cl. 41, los permisos de la cl. 38 literales A y B, los de la cl. 33 por fallecimiento de familiares y los reposos por accidente de trabajo o enfermedad ocupacional. En el mes de inicio y en el de terminación de la relación, y cuando por causas no imputables a las partes no se haya podido laborar el mes completo, se paga prorrateado por las semanas laboradas con asistencia puntual y perfecta. En cada mes calendario con asistencia puntual y perfecta en todas sus semanas, si lo pagado por este concepto fuere inferior a seis (6) días de salario básico (meses de cuatro pagos), la diferencia se pagará en la primera semana del mes siguiente. En los meses de cinco pagos, lo pagado por encima de seis (6) días se tendrá como anticipo imputable a ese ajuste. En los meses con alguna falta injustificada no hay ajuste, pues la cl. 41 no otorga el beneficio en ese mes. Este régimen es igual o más favorable que la cl. 41, que condiciona el beneficio al mes completo.
c.- Beneficio de alimentación (no remunerativo; art. 105.2 LOTTT, cl. 20 de la Convención, Ley del Cestaticket Socialista y Auto de Homologación N° 2026-021 del 19/08/2026): USD 40,83 semanales, monto convenido entre las partes y pagadero en bolívares a la tasa oficial del BCV del día de pago. Este monto cubre y comprende íntegramente el beneficio de alimentación legal y convencional de Bs. 135.188,00 mensuales por trabajador activo acordado por la Comisión de Avenimiento el 17/08/2026 y homologado por el citado Auto, al que supera. Su equivalente en bolívares nunca será inferior a Bs. 31.543,87 semanales (Bs. 135.188,00 × 7/30), ni al monto legal y convencional que rija en lo sucesivo.
d.- Complemento del beneficio de alimentación o bono extensivo de cestaticket (no remunerativo; art. 105.2 LOTTT; cl. 20 de la Convención): la cantidad que resulte de restar del ingreso semanal convenido los literales a, b y c, calculados como si se hubiese causado el bono de asistencia; hoy, unos USD {{COMPLEMENTO_USD}} semanales a la tasa de referencia de Bs. 914,0218/USD. Se destina exclusivamente a la adquisición de alimentos para EL TRABAJADOR y su núcleo familiar, en atención al mayor requerimiento calórico de la industria de la construcción y a la situación económica general. Las partes lo imputan, hasta su monto concurrente, al beneficio de alimentación legal y convencional acordado por la Comisión de Avenimiento el 17/08/2026 y homologado por el Auto N° 2026-021 del 19/08/2026. No retribuye la prestación del servicio, no depende de la productividad, de la asistencia ni de la jornada, y no aumenta cuando se pierde el bono de asistencia. Se paga en renglón separado y mediante transferencia separada identificada como «alimentación». Absorbe, hasta su monto concurrente, los aumentos de los literales a, b y c, sin disminuirlos nunca. Nunca será negativo: si la suma de los literales a, b y c llegare a superar el ingreso convenido, este complemento será de cero (0) y se pagarán íntegros los conceptos legales y convencionales.
e.- Recibo: cada pago constará en un recibo (art. 106 LOTTT; cl. 46) con las siguientes líneas separadas: (1) salario básico y descansos pagados; (2) bono de asistencia puntual y perfecta de la semana, o la mención «no causado en esta semana», con la fecha y la causa (inasistencia, retardo o salida anticipada injustificados), y el ajuste mensual cuando corresponda; (3) beneficio de alimentación USD 40,83; (4) complemento del beneficio de alimentación; (5) sábados, domingos, feriados y horas extra, si los hubo; (6) deducciones legales; (7) la tasa BCV utilizada y su fecha; y (8) el total en bolívares y su referencia en USD. Su firma solo prueba el pago de esa semana y no constituye finiquito.
PARÁGRAFO ÚNICO: Los literales a y b son salariales e integran el salario normal. Los literales c y d son beneficios sociales de alimentación de carácter no remunerativo (art. 105.2 LOTTT) y no forman parte de la base de cálculo de ningún concepto salarial. EL TRABAJADOR declara recibirlos para su alimentación y la de su núcleo familiar. Todo ello conforme al Acta Convenio suscrita con el Sindicato {{SINDICATO}} en fecha {{ACTA_DIA}} de {{ACTA_MES}} de {{ACTA_ANIO}}.
SÉPTIMA: COMPENSACIÓN POR CULMINACIÓN. PARÁGRAFO ÚNICO: Al cierre de obra o finiquito, se recibirá una compensación de: {{CULMINACION_USD}} USD (a tasa BCV) por cada mes trabajado o fracción. Este monto liquida de forma integral: prestaciones sociales, utilidades, vacaciones y cualquier otro beneficio derivado de este contrato especial y de la Convención Colectiva.
OCTAVA: ÉTICA, CONFIDENCIALIDAD Y JURISDICCIÓN. EL TRABAJADOR guardará reserva absoluta sobre información técnica y se abstendrá de prácticas desleales.
NOVENA (TRANSPORTE GRATUITO - BENEFICIO SOCIAL NO REMUNERATIVO). Con el firme propósito de facilitar la asistencia, puntualidad y resguardar la seguridad de EL TRABAJADOR, LA ENTIDAD DE TRABAJO brindará de manera gratuita un servicio de transporte diario, de ida y vuelta, desde el punto de encuentro establecido en la plaza de Jorge Coll hasta el sitio donde se ejecute la obra determinada. NATURALEZA JURÍDICA: De conformidad con lo establecido en el Artículo 105 de la LOTTT, las partes acuerdan expresamente que este servicio de transporte constituye un beneficio social de carácter no remunerativo. En consecuencia, ambas partes reconocen que: No forma parte del salario bajo ninguna circunstancia. No tiene carácter de salario en especie. No será considerado ni computado para el cálculo de prestaciones sociales, vacaciones, utilidades, bonos ni ningún otro pasivo o derecho laboral derivado de la relación de trabajo. CONDICIONES: El uso de este servicio es opcional para el trabajador y está sujeto al cumplimiento de las normas de conducta y seguridad dictadas por la empresa durante el trayecto.
DECIMA (DOMICILIO PROCESAL). Las partes eligen como domicilio especial la ciudad de Pampatar, Estado Nueva Esparta, sometiéndose a sus Tribunales del Trabajo. Se firman dos (2) ejemplares de un mismo tenor y a un solo efecto en la ciudad de Pampatar, a los {{FIRMA_DIA}} días del mes de {{FIRMA_MES}} del año {{FIRMA_ANIO}}.`;

export const INGRESO_SEMANAL_LETRAS: Record<CategoriaContratoObra, string> = {
  CALIFICADO: 'CIENTO QUINCE DÓLARES DE LOS ESTADOS UNIDOS DE AMÉRICA',
  AYUDANTE: 'NOVENTA DÓLARES DE LOS ESTADOS UNIDOS DE AMÉRICA',
};

export const COMPLEMENTO_ALIMENTACION_USD: Record<CategoriaContratoObra, string> = {
  CALIFICADO: '48,75',
  AYUDANTE: '28,47',
};

const FRASES_LEGALES_VERBATIM = [
  'conforme a lo establecido en el Artículo 63 de la Ley Orgánica de Trabajo de los Trabajadores y Trabajadoras',
  'PERIODO DE PRUEBA DE TREINTA (30) DÍAS continuos',
  'Art. 79 literal "i" LOTTT',
  'Auto de Homologación N° 2026-021 del 19/08/2026',
  'Exp. N° 082-2022-04-00008',
  'Bs. 135.188,00 mensuales',
  'Bs. 31.543,87 semanales',
  'tasa de referencia de Bs. 914,0218/USD',
  'plaza de Jorge Coll',
  'ciudad de Pampatar, Estado Nueva Esparta',
];

export function frasesLegalesVerbatim(): readonly string[] {
  return FRASES_LEGALES_VERBATIM;
}

function blank(v: string | null | undefined, fallback = '________________'): string {
  const t = (v ?? '').trim();
  return t || fallback;
}

function razonSocialSinCa(raw: string): string {
  const conTipo = razonSocialPatronoParaContratoPdf(raw, raw);
  return conTipo
    .replace(/,?\s*c\.?\s*a\.?\s*$/i, '')
    .replace(/,?\s*compa(ñ|n)ía\s+anónima\s*$/i, '')
    .replace(/[,\s]+$/g, '')
    .trim();
}

function cedulaFmtContrato(raw: string | null | undefined): string {
  const t = (raw ?? '').trim().toUpperCase().replace(/\s+/g, '');
  const m = t.match(/^([VE])-?(\d{5,9})$/);
  if (m) return `${m[1]}- ${m[2]}`;
  const digits = t.replace(/\D/g, '');
  if (digits) return `V- ${digits}`;
  return 'V- ________';
}

function splitFases(raw: string | null | undefined): [string, string, string, string, string] {
  const parts = (raw ?? '')
    .split(/[;\n|]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const slot = (i: number) => parts[i] || '____________________';
  return [slot(0), slot(1), slot(2), slot(3), slot(4)];
}

function oficioNumeroYNivel(trabajador: DatosTrabajadorContrato): { numero: string; nivel: string } {
  const num = (trabajador.tabuladorNumero ?? '').trim();
  const niv = (trabajador.tabuladorNivel ?? '').trim();
  if (num && niv) return { numero: num, nivel: niv };
  const cargo = resolverOficio(trabajador.oficio) ?? (num ? cargoPorCodigo(num) : null);
  if (cargo) {
    return {
      numero: num || cargo.codigo,
      nivel: niv || String(cargo.nivel),
    };
  }
  const m = /^(\d+(?:[.,]\d+)?)\s*[/-]?\s*(\d+)?/.exec(`${num} ${niv} ${trabajador.oficio}`);
  return {
    numero: num || m?.[1]?.replace(',', '.') || '______',
    nivel: niv || m?.[2] || '______',
  };
}

export type VarsPlantillaContrato = Record<string, string>;

export function varsPlantillaContrato(opts: {
  empresa: DatosEmpresaContrato;
  obra: DatosObraContrato;
  trabajador: DatosTrabajadorContrato;
  correlativo?: number | null;
  fechaFirmaIso?: string | null;
}): VarsPlantillaContrato {
  const { empresa, obra, trabajador } = opts;
  const femTrab = esFemeninoContrato({ sexo: trabajador.sexo, estadoCivil: trabajador.estadoCivil });
  const femRep = esFemeninoContrato({ sexo: empresa.repSexo, estadoCivil: empresa.repEstadoCivil });
  const rm = partesFechaEs(empresa.rmFecha);
  const acta = partesFechaEs(obra.actaConvenioFecha);
  const firma = partesFechaEs(opts.fechaFirmaIso || trabajador.fechaInicio);
  const fases = splitFases(obra.fasesTecnicas);
  const ofi = oficioNumeroYNivel(trabajador);
  const cat = trabajador.categoria;
  const usd = INGRESO_SEMANAL_USD[cat];
  const diario = trabajador.salarioBasicoDiarioBs;
  const semanal = diario != null && Number.isFinite(diario) ? diario * 7 : null;
  const expediente =
    (obra.expedienteNumero ?? '').trim() ||
    construirCodigoExpedienteContrato({
      fecha: trabajador.fechaInicio || opts.fechaFirmaIso,
      entidadNombre: empresa.razonSocial,
      obraNombre: obra.nombre,
      correlativo: opts.correlativo ?? 12,
    });

  return {
    EXPEDIENTE: expediente,
    EMPRESA_NOMBRE: blank(razonSocialSinCa(empresa.razonSocial), '________________'),
    EMPRESA_DOMICILIO: blank(empresa.domicilio),
    EMPRESA_SECTOR: blank(empresa.sector),
    EMPRESA_MUNICIPIO: blank(empresa.municipio, '________'),
    RM_OFICINA: blank(empresa.rmOficina, '____________'),
    RM_DIA: rm.dia,
    RM_MES: rm.mes,
    RM_ANIO: rm.anio,
    RM_NUMERO: blank(empresa.rmNumero, '__'),
    RM_TOMO: blank(empresa.rmTomo, '____'),
    REP_CARGO: cargoDirectorGenero(empresa.repCargo, femRep),
    REP_NOMBRE: blank(empresa.repNombre),
    REP_NACIONALIDAD: nacionalidadTrabajadorContrato({
      nacionalidad: empresa.repNacionalidad,
      cedula: empresa.repCedula,
      femenino: femRep,
    }),
    REP_CEDULA_FMT: cedulaFmtContrato(empresa.repCedula),
    REP_ESTADO_CIVIL: blank(empresa.repEstadoCivil, '__________'),
    TRAB_ARTICULO: articuloCiudadano(femTrab),
    TRAB_NOMBRE: blank(`${trabajador.nombre} ${trabajador.apellido}`.trim()),
    TRAB_NACIONALIDAD: nacionalidadTrabajadorContrato({
      nacionalidad: trabajador.nacionalidad,
      cedula: trabajador.cedula,
      femenino: femTrab,
    }),
    TRAB_CEDULA_FMT: cedulaFmtContrato(trabajador.cedula),
    TRAB_ESTADO_CIVIL: blank(trabajador.estadoCivil, '__________'),
    FASE_1: fases[0],
    FASE_2: fases[1],
    FASE_3: fases[2],
    FASE_4: fases[3],
    FASE_5: fases[4],
    OBRA_NOMBRE: blank(obra.nombre),
    CARGO: blank(trabajador.oficio),
    TAREAS: blank(trabajador.tareasOficio),
    CONOCIMIENTOS: blank(trabajador.conocimientosTecnicos, '________________________________'),
    LUGAR_TRABAJO: blank(obra.direccion),
    INGRESO_SEMANAL_LETRAS: INGRESO_SEMANAL_LETRAS[cat],
    INGRESO_SEMANAL_USD: usd.toFixed(2).replace('.', ','),
    OFICIO_N: ofi.numero,
    OFICIO_NIVEL: ofi.nivel,
    SALARIO_DIARIO_BS: formatoBsVe(diario),
    SALARIO_SEMANAL_BS: formatoBsVe(semanal),
    COMPLEMENTO_USD: COMPLEMENTO_ALIMENTACION_USD[cat],
    SINDICATO: blank(obra.sindicato),
    ACTA_DIA: acta.dia,
    ACTA_MES: acta.mes,
    ACTA_ANIO: acta.anio,
    CULMINACION_USD: `${usd.toFixed(2).replace('.', ',')}`,
    FIRMA_DIA: firma.dia,
    FIRMA_MES: firma.mes,
    FIRMA_ANIO: firma.anio,
  };
}

export function aplicarVars(cuerpo: string, vars: VarsPlantillaContrato): string {
  return cuerpo.replace(/\{\{([A-Z0-9_]+)\}\}/g, (_, key: string) => vars[key] ?? `{{${key}}}`);
}

export function cuerpoPlantillaCategoria(_categoria: CategoriaContratoObra): string {
  return CUERPO_COMUN;
}

export function textoContratoLleno(opts: {
  empresa: DatosEmpresaContrato;
  obra: DatosObraContrato;
  trabajador: DatosTrabajadorContrato;
  correlativo?: number | null;
  fechaFirmaIso?: string | null;
}): string {
  const vars = varsPlantillaContrato(opts);
  return aplicarVars(CUERPO_COMUN, vars);
}

export type BloqueContrato = {
  tipo: 'titulo' | 'expediente' | 'intro' | 'clausula' | 'parrafo';
  heading?: string;
  body: string;
};

const CLAUSULA_RE =
  /^(PRIMERA|SEGUNDA|TERCERA|CUARTA|QUINTA|SEXTA|PARÁGRAFO ÚNICO|SÉPTIMA|OCTAVA|NOVENA(?:\s*\([^)]+\))?|DECIMA(?:\s*\([^)]+\))?):\s*/i;

export function bloquesContrato(texto: string): BloqueContrato[] {
  const lines = texto.split('\n').map((l) => l.trim()).filter((l) => l.length > 0);
  const out: BloqueContrato[] = [];
  for (const line of lines) {
    if (/^CONTRATO INDIVIDUAL DE TRABAJO POR OBRA DETERMINADA$/i.test(line)) {
      out.push({ tipo: 'titulo', body: line });
      continue;
    }
    if (/^Expediente:/i.test(line)) {
      out.push({ tipo: 'expediente', body: line });
      continue;
    }
    const m = line.match(CLAUSULA_RE);
    if (m) {
      out.push({ tipo: 'clausula', heading: m[0].trim(), body: line.slice(m[0].length).trim() });
      continue;
    }
    if (out.length <= 2) {
      out.push({ tipo: 'intro', body: line });
      continue;
    }
    out.push({ tipo: 'parrafo', body: line });
  }
  return out;
}
