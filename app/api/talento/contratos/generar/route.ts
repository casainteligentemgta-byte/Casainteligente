import { cargoOficialPorCodigo } from '@/lib/constants/cargosObreros';
import { camposRegistroMercantilContrato, fechaLargaEsDesdeCampoRm } from '@/lib/talento/registroMercantilCamposPdf';
import { textoTrasLaPalabraOficinaDe } from '@/lib/talento/textoOficinaRegistroMercantil';
import { createClient } from '@/lib/supabase/server';
import { NextResponse } from 'next/server';
import {
  denominacionOficioGaceta,
  objetoContratoDesdeOficio,
  salarioBasicoDiarioVesDesdeNivel,
} from '@/lib/talento/contratoGacetaLaboral';
import { domicilioPatronoParaEntidad } from '@/lib/talento/patronoDomicilioReglas';
import { emptyHojaVidaObreroCompleta } from '@/lib/talento/hojaVidaObreroCompleta';
import {
  fusionarEmpleadoContratoDesdePlanilla,
  parseHojaVidaObrero,
  patronEmpresaDomicilioDesdeHojaJson,
} from '@/lib/talento/empleadoContratoDesdeHojaPlanilla';
import { resolvePlanillaPatronoParaEmpleado } from '@/lib/talento/resolvePlanillaPatronoPdf';
import { numeroALetrasHastaMiles } from '@/lib/talento/numeroALetrasVe';
import { nacionalidadRepresentanteSegunGenero } from '@/lib/talento/nacionalidadRepresentanteSegunGenero';
import {
  domicilioContratoObrero,
  estadoCivilContratoObrero,
  trabajadorFemeninoDesdeEstadoCivil,
} from '@/lib/talento/cedulaAuth';
import { laboresContratoDesdeCargo } from '@/lib/talento/laboresOficioContrato';
import { construirCodigoExpedienteContrato } from '@/lib/talento/codigoExpedienteContrato';
import { EntidadConNombre, SELECT_NOMBRE_ENTIDAD, conNombreEntidad, conNombreFila, nombreEntidad } from '@/lib/entidades/nombreEntidad';

function strOrNull(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const t = value.trim();
  return t.length ? t : null;
}

function toUpperSafe(value: string | null | undefined, fallback: string): string {
  return strOrNull(value)?.toUpperCase() ?? fallback;
}

function soloDosDecimales(n: number): string {
  return Number.isFinite(n) ? n.toFixed(2) : '0.00';
}

function montoVesEnLetras(valor: number): string {
  const abs = Math.abs(Number.isFinite(valor) ? valor : 0);
  const enteros = Math.floor(abs);
  const dec = Math.round((abs - enteros) * 100);
  const enterosTxt = numeroALetrasHastaMiles(enteros);
  const decTxt = String(dec).padStart(2, '0');
  return `${enterosTxt} con ${decTxt}/100`;
}

function nonEmpty(...values: Array<unknown>): string | null {
  for (const v of values) {
    const t = strOrNull(v);
    if (t) return t;
  }
  return null;
}

/** Primer representante en `registro_mercantil.representantes[]` (jsonb). */
function primerRepresentanteRegistroMercantil(raw: unknown): {
  nombre?: string;
  cedula?: string;
  cargo?: string;
  profesion?: string;
  domicilio?: string;
  genero?: string;
  nacionalidad?: string;
} {
  try {
    let o: unknown = raw;
    if (typeof raw === 'string') {
      try {
        o = JSON.parse(raw) as unknown;
      } catch {
        return {};
      }
    }
    if (!o || typeof o !== 'object' || Array.isArray(o)) return {};
    const arr = (o as { representantes?: unknown }).representantes;
    if (!Array.isArray(arr) || !arr[0] || typeof arr[0] !== 'object' || Array.isArray(arr[0])) return {};
    const r = arr[0] as Record<string, unknown>;
    return {
      nombre: typeof r.nombre === 'string' ? r.nombre : undefined,
      cedula: typeof r.cedula === 'string' ? r.cedula : undefined,
      cargo: typeof r.cargo === 'string' ? r.cargo : undefined,
      profesion: typeof r.profesion === 'string' ? r.profesion : undefined,
      domicilio: typeof r.domicilio === 'string' ? r.domicilio : undefined,
      genero: typeof r.genero === 'string' ? r.genero : undefined,
      nacionalidad: typeof r.nacionalidad === 'string' ? r.nacionalidad : undefined,
    };
  } catch {
    return {};
  }
}

/** Si el texto sigue el patrón “… de la Circunscripción Judicial del Estado X”, lo separa para el encabezado legal. */
function partesCircunscripcionJudicial(circ: string): { oficina: string; estado: string } | null {
  const t = circ.trim();
  const re = /^(.*?)\s+de\s+la\s+Circunscripción\s+Judicial\s+del\s+Estado\s+(.+)$/i;
  const m = t.match(re);
  if (!m) return null;
  return { oficina: m[1].trim(), estado: m[2].trim() };
}

/**
 * Texto para el hueco [datos_registro] del encabezado: clave explícita en JSON o parte “oficina”
 * deducida de `circunscripcion` (equivalente a lo guardado desde Configuración → Entidad).
 */
function datosRegistroOficinaRm(raw: unknown): string {
  let o: unknown = raw;
  if (typeof raw === 'string') {
    try {
      o = JSON.parse(raw) as unknown;
    } catch {
      return '';
    }
  }
  if (!o || typeof o !== 'object' || Array.isArray(o)) return '';
  const r = o as Record<string, unknown>;
  const s = (k: string) => (typeof r[k] === 'string' ? r[k].trim() : '');
  const explicit = s('datos_registro');
  if (explicit) return explicit;
  const circ = s('circunscripcion') || s('registro_mercantil_oficina') || s('oficina') || s('registro');
  const partes = circ ? partesCircunscripcionJudicial(circ) : null;
  if (partes?.oficina) return partes.oficina;
  return circ;
}

export async function POST(req: Request) {
  try {
    const supabase = await createClient();
    const {
      empleadoId,
      empleado_id,
      fechaIngreso,
      fecha_ingreso,
      tipoPlazo,
      tipo_contrato,
      jornadaTrabajo,
      jornada_trabajo,
      forma_pago,
      lugar_pago,
      cuenta_bancaria,
      banco,
      duracion_valor,
      duracion_unidad,
      proyecto_modulo_id,
      proyecto_id,
      datos_consolidados,
    } = (await req.json()) as {
      empleadoId?: string;
      empleado_id?: string;
      fechaIngreso?: string;
      fecha_ingreso?: string;
      tipoPlazo?: string;
      tipo_contrato?: string;
      jornadaTrabajo?: string;
      jornada_trabajo?: string;
      forma_pago?: string;
      lugar_pago?: string;
      cuenta_bancaria?: string;
      banco?: string;
      duracion_valor?: number;
      duracion_unidad?: 'dias' | 'meses';
      proyecto_modulo_id?: string;
      proyecto_id?: string;
      datos_consolidados?: {
        proyecto?: {
          id?: string | null;
          nombre?: string | null;
          ubicacion?: string | null;
          etapa_actual?: string | null;
        } | null;
        entidad_empleador?: {
          nombre_legal?: string | null;
          nombre?: string | null;
          rif?: string | null;
          domicilio_fiscal?: string | null;
          representante_legal?: string | null;
          cargo_representante?: string | null;
          cedula_representante?: string | null;
          datos_registro?: unknown;
        } | null;
      };
    };

    const empleadoIdFinal = strOrNull(empleadoId) ?? strOrNull(empleado_id);
    if (!empleadoIdFinal) {
      throw new Error('ID de empleado requerido');
    }

    const { data: workerRaw, error: workerError } = await supabase
      .from('ci_empleados')
      .select('*')
      .eq('id', empleadoIdFinal)
      .maybeSingle();

    type EntidadPatronoRow = {
      nombre_legal?: string | null;
      nombre?: string | null;
      nombre_abreviado?: string | null;
      rif?: string | null;
      domicilio_fiscal?: string | null;
      direccion_fiscal?: string | null;
      representante_legal?: string | null;
      rep_legal_nombre?: string | null;
      rep_legal_cedula?: string | null;
      rep_legal_cargo?: string | null;
      rep_legal_femenino?: boolean | null;
      registro_mercantil?: unknown;
    };

    const worker = workerRaw as {
      nombres?: string | null;
      nombre_completo?: string | null;
      nacionalidad?: string | null;
      estado_civil?: string | null;
      cedula?: string | null;
      documento?: string | null;
      direccion_domicilio?: string | null;
      direccion_habitacion?: string | null;
      tareas_especificas?: string | null;
      cargo_nombre?: string | null;
      cargo_codigo?: string | null;
      cargo_nivel?: number | null;
      hoja_vida_obrero?: unknown;
      proyecto_modulo_id?: string | null;
      recruitment_need_id?: string | null;
    } | null;

    if (workerError) {
      throw new Error(workerError.message || 'Error al consultar el empleado');
    }
    if (!worker) {
      throw new Error('Empleado no encontrado');
    }

    // Luis (23-12-2026): el contrato de un obrero exige el código oficial del cargo en la ficha.
    {
      const w = worker as { cargo_codigo?: string | null; rol_examen?: string | null };
      if (String(w.rol_examen ?? 'obrero') !== 'empleado' && !cargoOficialPorCodigo(w.cargo_codigo)) {
        return NextResponse.json(
          {
            error:
              'Cargo sin código, no se puede calcular el salario. Asigna en la ficha el oficio de la lista oficial del tabulador antes de generar el contrato.',
          },
          { status: 400 },
        );
      }
    }

    let proyectoId =
      nonEmpty(proyecto_modulo_id, proyecto_id, datos_consolidados?.proyecto?.id) ??
      strOrNull(worker.proyecto_modulo_id);
    if (!proyectoId) {
      const needId = strOrNull(worker.recruitment_need_id);
      if (needId) {
        const { data: need } = await supabase
          .from('recruitment_needs')
          .select('proyecto_modulo_id,proyecto_id')
          .eq('id', needId)
          .maybeSingle();
        const n = need as { proyecto_modulo_id?: string | null; proyecto_id?: string | null } | null;
        proyectoId = strOrNull(n?.proyecto_modulo_id) ?? strOrNull(n?.proyecto_id);
      }
    }

    let proyecto: {
      id?: string | null;
      entidad_id?: string | null;
      nombre?: string | null;
      obra_codigo?: string | null;
      ubicacion?: string | null;
      ubicacion_texto?: string | null;
      obra_ubicacion?: string | null;
      ci_entidades?: EntidadPatronoRow | EntidadPatronoRow[] | null;
    } | null = null;
    let entidadDesdeProyecto: EntidadPatronoRow | null = null;

    if (proyectoId) {
      const { data: pr } = await supabase
        .from('ci_proyectos')
        .select(
          'id,entidad_id,proyecto_modulo_origen_id,nombre,obra_codigo,ubicacion,ubicacion_texto,obra_ubicacion,ci_entidades(nombre,nombre_legal,nombre_comercial,nombre_abreviado,rif,direccion_fiscal,rep_legal_nombre,rep_legal_cedula,rep_legal_cargo,registro_mercantil)',
        )
        .eq('id', proyectoId)
        .maybeSingle();
      if (pr) {
        const p = pr as {
          id?: string | null;
          entidad_id?: string | null;
          proyecto_modulo_origen_id?: string | null;
          nombre?: string | null;
          obra_codigo?: string | null;
          ubicacion?: string | null;
          ubicacion_texto?: string | null;
          obra_ubicacion?: string | null;
          ci_entidades?: EntidadPatronoRow | EntidadPatronoRow[] | null;
        };
        proyecto = p;
        const nested = p.ci_entidades;
        entidadDesdeProyecto = nested ? (Array.isArray(nested) ? (nested[0] ?? null) : nested) : null;

        let eidRes = strOrNull(p.entidad_id);
        if (!eidRes && strOrNull(p.proyecto_modulo_origen_id)) {
          const { data: prPadre } = await supabase
            .from('ci_proyectos')
            .select('entidad_id')
            .eq('id', strOrNull(p.proyecto_modulo_origen_id)!)
            .maybeSingle();
          eidRes = strOrNull((prPadre as { entidad_id?: string | null } | null)?.entidad_id);
        }
        if (!entidadDesdeProyecto && eidRes) {
          const { data: entExtra } = await supabase
            .from('ci_entidades')
            .select(
              'nombre,customer_id,customers!ci_entidades_customer_id_fkey(nombre),nombre_legal,nombre_comercial,rif,direccion_fiscal,rep_legal_nombre,rep_legal_cedula,rep_legal_cargo,registro_mercantil',
            )
            .eq('id', eidRes)
            .maybeSingle();
          if (entExtra) {
            entidadDesdeProyecto = conNombreFila(entExtra as EntidadConNombre) as EntidadPatronoRow;
            proyecto = { ...p, entidad_id: eidRes };
          }
        }
      }
    }

    if (!proyecto) {
      const p = datos_consolidados?.proyecto;
      if (p) {
        proyecto = {
          id: strOrNull(p.id),
          entidad_id: null,
          nombre: strOrNull(p.nombre),
          ubicacion: strOrNull(p.ubicacion),
          ubicacion_texto: strOrNull(p.ubicacion),
          obra_ubicacion: strOrNull(p.ubicacion),
          ci_entidades: null,
        };
      }
    }

    const { data: cargoConfig } = await supabase
      .from('ci_config_nomina')
      .select('funciones_oficiales, salario_base_mensual, cargo_codigo')
      .ilike('cargo_nombre', worker.cargo_nombre ?? '')
      .maybeSingle();

    const conf = (cargoConfig ?? null) as {
      funciones_oficiales?: string | null;
      salario_base_mensual?: number | null;
      cargo_codigo?: string | null;
    } | null;

    const entidadBody = datos_consolidados?.entidad_empleador ?? null;
    const entBody: EntidadPatronoRow | null = entidadBody
      ? {
          nombre_legal: strOrNull(entidadBody.nombre_legal),
          nombre: strOrNull(entidadBody.nombre),
          domicilio_fiscal: strOrNull(entidadBody.domicilio_fiscal),
          direccion_fiscal: strOrNull(entidadBody.domicilio_fiscal),
          representante_legal: strOrNull(entidadBody.representante_legal),
          rep_legal_nombre: strOrNull(entidadBody.representante_legal),
          rep_legal_cedula: strOrNull(entidadBody.cedula_representante),
          rep_legal_cargo: strOrNull(entidadBody.cargo_representante),
          registro_mercantil: entidadBody.datos_registro ?? null,
        }
      : null;

    const entDir = entidadDesdeProyecto;
    let entPatrono: EntidadPatronoRow | null = entDir ?? null;
    let nombreEntidad =
      strOrNull(entDir?.nombre_legal) ?? strOrNull(entDir?.nombre) ?? 'LA ENTIDAD';
    let domicilioEntidad = entDir
      ? domicilioPatronoParaEntidad({
          nombre_legal: entDir.nombre_legal,
          nombre: entDir.nombre,
          domicilio_fiscal: entDir.domicilio_fiscal,
          direccion_fiscal: entDir.direccion_fiscal,
          registro_mercantil: entDir.registro_mercantil,
        })
      : null;

    if (entBody) {
      entPatrono = entBody;
      nombreEntidad = nonEmpty(entBody.nombre_legal, entBody.nombre, nombreEntidad) ?? 'LA ENTIDAD';
      domicilioEntidad = domicilioPatronoParaEntidad({
        nombre_legal: entBody.nombre_legal,
        nombre: entBody.nombre,
        domicilio_fiscal: entBody.domicilio_fiscal,
        direccion_fiscal: entBody.direccion_fiscal,
        registro_mercantil: entBody.registro_mercantil,
      }) ?? domicilioEntidad;
    }

    // Fallback: si la relación directa no trae entidad, resolver por la entidad vinculada al proyecto.
    const entidadIdProyecto = strOrNull(proyecto?.entidad_id);
    if (entidadIdProyecto && (!domicilioEntidad || nombreEntidad === 'LA ENTIDAD')) {
      const { data: entidadProyecto } = await supabase
        .from('ci_entidades')
        .select(
          'nombre,customer_id,customers!ci_entidades_customer_id_fkey(nombre),nombre_comercial,rif,direccion_fiscal,registro_mercantil,rep_legal_nombre,rep_legal_cedula,rep_legal_cargo',
        )
        .eq('id', entidadIdProyecto)
        .maybeSingle();

      const ep = (entidadProyecto ?? null) as
        | {
            nombre_legal?: string | null;
            nombre?: string | null;
            domicilio_fiscal?: string | null;
            direccion_fiscal?: string | null;
            registro_mercantil?: unknown;
            representante_legal?: string | null;
            rep_legal_nombre?: string | null;
            rep_legal_cedula?: string | null;
            rep_legal_cargo?: string | null;
          }
        | null;

      if (ep) {
        nombreEntidad = strOrNull(ep.nombre_legal) ?? strOrNull(ep.nombre) ?? nombreEntidad;
        domicilioEntidad =
          domicilioPatronoParaEntidad(ep) ?? domicilioEntidad;
        if (!entPatrono) {
          entPatrono = ep;
        }
      }
    }

    const entidadPatronoTieneNombre = Boolean(
      strOrNull(entPatrono?.nombre_legal) || strOrNull(entPatrono?.nombre),
    );
    if (proyectoId && !entidadPatronoTieneNombre) {
      throw new Error(
        'Deben cargarse los datos del empleador (entidad patrono): asocie entidad_id al proyecto en ci_proyectos o complete la entidad en Configuración → Entidades.',
      );
    }

    const salarioBase = Number(conf?.salario_base_mensual ?? 0);
    const salarioDiarioNum = salarioBase > 0 ? salarioBase / 30 : Number(salarioBasicoDiarioVesDesdeNivel(worker.cargo_nivel) ?? 0);
    const salarioDiario = soloDosDecimales(salarioDiarioNum);
    const salarioDiarioLetras = montoVesEnLetras(salarioDiarioNum);

    const domDesdeHoja = patronEmpresaDomicilioDesdeHojaJson(worker.hoja_vida_obrero);
    const planillaPatronoGen = await resolvePlanillaPatronoParaEmpleado(
      supabase,
      worker as unknown as Record<string, unknown>,
      { proyectoModuloIdAlternativo: strOrNull(proyecto?.id ?? undefined) },
    );
    const domPlanilla = String(planillaPatronoGen.empresaDomicilio ?? '').trim() || null;
    domicilioEntidad = domDesdeHoja ?? domPlanilla ?? domicilioEntidad ?? '[DOMICILIO FISCAL NO REGISTRADO]';

    nombreEntidad = nombreEntidad.toUpperCase();

    const hvPlanilla = parseHojaVidaObrero(worker.hoja_vida_obrero) ?? emptyHojaVidaObreroCompleta();
    const empPlanilla = fusionarEmpleadoContratoDesdePlanilla(worker, hvPlanilla);

    const estadoCivilTrab = estadoCivilContratoObrero(
      empPlanilla.estado_civil ?? strOrNull(worker.estado_civil),
    );
    const trabFemenino = trabajadorFemeninoDesdeEstadoCivil(estadoCivilTrab);
    const nacionalidad = nacionalidadRepresentanteSegunGenero(
      empPlanilla.nacionalidad ?? strOrNull(worker.nacionalidad),
      trabFemenino,
    );
    const articuloCiudadanoTrab = trabFemenino ? 'la ciudadana' : 'el ciudadano';
    const domicilioTrabajador = domicilioContratoObrero(
      empPlanilla.direccion ??
        strOrNull(worker.direccion_domicilio) ??
        strOrNull(worker.direccion_habitacion),
    );
    const cargoMayus = worker.cargo_nombre?.toUpperCase() || 'TRABAJADOR';
    const funcionesManual = laboresContratoDesdeCargo({
      cargoCodigo: strOrNull(conf?.cargo_codigo) ?? strOrNull(worker.cargo_codigo),
      cargoNombre: worker.cargo_nombre,
      funcionesOficiales: strOrNull(conf?.funciones_oficiales),
      tareasEspecificas: strOrNull(worker.tareas_especificas),
      conFallbackGenerico: true,
    });
    const nombreProyecto = proyecto?.nombre || 'OBRA NO REGISTRADA';
    const ubicacionProyecto =
      proyecto?.ubicacion || proyecto?.ubicacion_texto || proyecto?.obra_ubicacion || 'UBICACION NO REGISTRADA';
    const tipoRaw = strOrNull(tipoPlazo ?? tipo_contrato) ?? 'DETERMINADO';
    const tipoNorm = tipoRaw.trim().toLowerCase();
    const esIndeterminado = tipoNorm.includes('indetermin');
    const tipo = toUpperSafe(tipoPlazo ?? tipo_contrato, 'DETERMINADO');
    const jornada = toUpperSafe(jornadaTrabajo ?? jornada_trabajo, 'DIURNA');
    const dv = Number(duracion_valor);
    const du = (duracion_unidad ?? '').trim().toLowerCase();
    const duracionTexto =
      !esIndeterminado &&
      Number.isFinite(dv) &&
      dv > 0 &&
      (du === 'dias' || du === 'meses')
        ? ` La duración pactada es de **${Math.floor(dv)}** ${du === 'meses' ? 'mes(es) calendario' : 'día(s) calendario'}.`
        : '';
    const fecha = strOrNull(fechaIngreso ?? fecha_ingreso) ?? 'POR DEFINIR';
    const nombreTrabajador = empPlanilla.nombre_completo ?? worker.nombres ?? worker.nombre_completo ?? 'TRABAJADOR NO REGISTRADO';
    const cedula = empPlanilla.cedula ?? empPlanilla.documento ?? worker.cedula ?? worker.documento ?? 'NO REGISTRADA';
    const codigoTabulador = strOrNull(conf?.cargo_codigo) ?? strOrNull(worker.cargo_codigo) ?? 'NO DEFINIDO';
    const denominacionGaceta = denominacionOficioGaceta(strOrNull(worker.cargo_codigo) ?? strOrNull(conf?.cargo_codigo)) ?? cargoMayus;
    const objetoContrato = objetoContratoDesdeOficio({
      denominacionTrabajo: denominacionGaceta,
      codigoTabulador: codigoTabulador === 'NO DEFINIDO' ? null : codigoTabulador,
    });

    const rmRep = primerRepresentanteRegistroMercantil(entPatrono?.registro_mercantil);
    const cargoRep =
      strOrNull(entPatrono?.rep_legal_cargo) ?? strOrNull(rmRep.cargo) ?? 'Presidente';
    const nombreRep =
      strOrNull(entPatrono?.rep_legal_nombre) ??
      strOrNull(entPatrono?.representante_legal) ??
      strOrNull(rmRep.nombre) ??
      '[REPRESENTANTE NO REGISTRADO]';
    const cedulaRep =
      strOrNull(entPatrono?.rep_legal_cedula) ?? strOrNull(rmRep.cedula) ?? '[CÉDULA NO REGISTRADA]';
    const repFemenino = rmRep.genero === 'F' || entPatrono?.rep_legal_femenino === true;
    const articuloCiudadanoRep = repFemenino ? 'ciudadana' : 'ciudadano';
    const nacionalidadRep = nacionalidadRepresentanteSegunGenero(rmRep.nacionalidad, repFemenino);
    const rmCampos = camposRegistroMercantilContrato(entPatrono?.registro_mercantil);
    const fechaRmMd = fechaLargaEsDesdeCampoRm(rmCampos.fecha) ?? '[FECHA NO REGISTRADA]';
    const numeroRmMd = rmCampos.numero.trim() || '[Nº NO REGISTRADO]';
    const tomoRmMd = rmCampos.tomo.trim() || '[TOMO NO REGISTRADO]';

    /** Código sencillo: AÑO-MES-ENTIDAD-OBRA (sin correlativo en markdown puntual). */
    const expediente = construirCodigoExpedienteContrato({
      fecha: new Date(),
      entidadAbreviado: strOrNull(entPatrono?.nombre_abreviado),
      entidadNombre: strOrNull(entPatrono?.nombre_legal) ?? strOrNull(entPatrono?.nombre) ?? nombreEntidad,
      obraCodigo: strOrNull(proyecto?.obra_codigo),
      obraNombre: strOrNull(proyecto?.nombre) ?? nombreProyecto,
    });

    /** `nombre_legal` de la entidad del proyecto (`ci_entidades` vía `ci_proyectos`), sin forzar mayúsculas en este párrafo. */
    const nombreLegalEntidadParrafo =
      strOrNull(entPatrono?.nombre_legal) ?? strOrNull(entPatrono?.nombre) ?? nombreEntidad;
    const datosRegistroRaw = datosRegistroOficinaRm(entPatrono?.registro_mercantil).trim();

    const textoOficinaRm = textoTrasLaPalabraOficinaDe(
      rmCampos.circunscripcion.trim() || datosRegistroRaw || null,
    );

    const rifLine = strOrNull(entPatrono?.rif)?.trim() || '_____________';

    const parrafoAperturaRm = `Entre, la sociedad mercantil **${nombreLegalEntidadParrafo}**, inscrita por ante la Oficina de **${textoOficinaRm}**, constando en el Tomo **${tomoRmMd}**, bajo el Nº **${numeroRmMd}**, de fecha **${fechaRmMd}**, de los Libros de Registro de Comercio, inscrita en el Registro de Información Fiscal bajo el número: **${rifLine}**, representada en este acto por su **${cargoRep}**, ${articuloCiudadanoRep} **"${nombreRep}"**, ${nacionalidadRep}, mayor de edad, titular de la cédula de identidad Nº **${cedulaRep}**, quien en lo sucesivo y a los solos efectos del presente contrato se denominará **EL EMPLEADOR**, por una parte y por la otra, ${articuloCiudadanoTrab} **"${nombreTrabajador}"**, de nacionalidad **${nacionalidad}**, mayor de edad, titular de la cédula de identidad **${cedula}** y domiciliado en **"${domicilioTrabajador}"**, quien a los mismos efectos se denominará **EL TRABAJADOR**; y en virtud de la naturaleza del servicio que prestará EL TRABAJADOR y conforme al carácter especialísimo de la naturaleza de los servicios a desempeñarse por parte de él, se ha convenido en celebrar el presente contrato laboral, el cual se regirá por las siguientes cláusulas:`;

    const clausulaObjeto = `### PRIMERA: OBJETO
**EL TRABAJADOR** se obliga a prestar sus servicios personales en el cargo u oficio de **${cargoMayus}**, con las funciones inherentes al mismo, tales como: **${funcionesManual}**, de conformidad con el Manual de Cargos y las instrucciones de **EL EMPLEADOR**.`;

    const clausulaJornadaLugar = `### SEGUNDA: JORNADA Y LUGAR
**EL TRABAJADOR** cumplirá una jornada **${jornada}** en el proyecto **${nombreProyecto}**, ubicado en **${ubicacionProyecto}**.`;

    const hv = (worker.hoja_vida_obrero ?? null) as Record<string, unknown> | null;
    const pagoBanco = strOrNull(banco) ?? strOrNull((hv?.['banco'] as string | undefined) ?? '');
    const pagoCuenta = strOrNull(cuenta_bancaria) ?? strOrNull((hv?.['cuenta_bancaria'] as string | undefined) ?? '');
    const formaPago = toUpperSafe(forma_pago ?? 'transferencia', 'TRANSFERENCIA');
    const detallePago = pagoBanco || pagoCuenta
      ? `${pagoBanco ? `Banco: ${pagoBanco}` : ''}${pagoBanco && pagoCuenta ? ' · ' : ''}${pagoCuenta ? `Cuenta: ${pagoCuenta}` : ''}`
      : 'Datos bancarios del trabajador por completar';
    const lugarPago = strOrNull(lugar_pago) ?? ubicacionProyecto;

    const formaPagoBreve =
      formaPago === 'TRANSFERENCIA'
        ? 'transferencia bancaria'
        : formaPago.toLowerCase();

    const clausulaRemuneracion = `### TERCERA: REMUNERACIÓN
Se acuerda un salario básico diario de **${salarioDiario} VES** (**${salarioDiarioLetras} bolívares**), pagadero mediante **${formaPagoBreve}**, sin perjuicio del detalle operativo previsto en la cláusula séptima.`;

    const contratoMarkdown = `
# CONTRATO INDIVIDUAL DE TRABAJO

**Número de expediente:** **${expediente}**

${parrafoAperturaRm}

${clausulaObjeto}

${clausulaJornadaLugar}

${clausulaRemuneracion}

### CUARTA: TIPO Y PLAZO
El presente contrato se celebra por tiempo **${tipo}**.${duracionTexto}

### QUINTA: TABULADOR Y DENOMINACIÓN DEL OFICIO (GACETA)
Cargo en tabulador: **${codigoTabulador}**. Denominación oficial según Gaceta: **${denominacionGaceta}**.

### SEXTA: OBJETO DEL CONTRATO
${objetoContrato}

### SÉPTIMA: FORMA Y LUGAR DE PAGO
Forma de pago: **${formaPago}**. Detalle: **${detallePago}**.
Lugar del pago: **${lugarPago}**.

### OCTAVA: FECHA DE INGRESO
**EL TRABAJADOR** iniciará la prestación de sus servicios a partir del **${fecha}**, sin perjuicio del lugar de trabajo indicado en la cláusula segunda.
`;

    return NextResponse.json({ success: true, expediente, contrato: contratoMarkdown.trim() });
  } catch (error) {
    console.error('Error generando contrato:', error);
    const message = error instanceof Error ? error.message : 'Error interno';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
