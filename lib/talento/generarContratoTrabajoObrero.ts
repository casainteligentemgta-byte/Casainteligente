/**
 * Genera un contrato de trabajo (obrero) — PDF + fila en `ci_contratos_express`
 * (antes «contrato express» / contratos-fast).
 */

import { createElement } from 'react';
import { pdf } from '@react-pdf/renderer';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  cargarPropsContratoObreroPdfExpress,
  type ContratoExpressManualInput,
} from '@/lib/talento/contratoObreroPdfContext';
import {
  BUCKET_CONTRATOS_OBREROS,
  signedUrlContratoLaboralBucket,
} from '@/lib/talento/contratoLaboralRegistroStorage';
import { ContratoObreroPDF } from '@/lib/talento/ContratoObreroPdfStructured';
import {
  CEDULA_VE_NORMALIZADA_REGEX,
  domicilioContratoObrero,
  estadoCivilContratoObrero,
  nacionalidadDesdeCedula,
  normCedulaToken,
  trabajadorFemeninoDesdeEstadoCivil,
} from '@/lib/talento/cedulaAuth';
import { resolverCodigoExpedienteContrato } from '@/lib/talento/codigoExpedienteContrato';
import { expedienteDesdeCedula, registrarExpedienteObraYEntidad } from '@/lib/talento/expedienteCedula';
import { esContratoExpressAdministracionDelegada } from '@/lib/talento/filtrarContratosExpressObrero';
import { montoArregloValido, resolverArregloPago } from '@/lib/nomina/arregloPago';

export type GenerarContratoTrabajoObreroInput = {
  proyecto_id: string;
  config_nomina_id: string;
  obrero_nombre?: string | null;
  obrero_nombres?: string | null;
  obrero_apellidos?: string | null;
  obrero_cedula: string;
  obrero_direccion?: string | null;
  bono_manual_usd?: number;
  /** Arreglo de pago semanal pactado con el trabajador (USD como moneda de cuenta). */
  arreglo_semanal_usd?: number | null;
  /** Arreglo de pago mensual (cada cuatro semanas seguidas trabajadas). */
  arreglo_mensual_usd?: number | null;
  entidad_patrono_id?: string | null;
  fecha_ingreso?: string | null;
  objeto_contrato?: string | null;
  jornada_trabajo?: string | null;
  tipo_contrato?: string | null;
  nacionalidad?: string | null;
  estado_civil?: string | null;
  horario_semanal_texto?: string | null;
  obrero_municipio_residencia?: string | null;
  obrero_estado_residencia?: string | null;
  /** Si el obrero ya tiene expediente (enlace HV), se enlaza el express. */
  formalizado_empleado_id?: string | null;
  /** Salario básico mensual pactado distinto al del tabulador (RRHH lo cambia al contratar). */
  salario_base_mensual_override?: number | null;
};

export type GenerarContratoTrabajoObreroOk = {
  ok: true;
  id: string;
  expediente_label: string;
  pdf_storage_path: string;
  signed_url: string | null;
  signed_url_error: string | null;
};

export type GenerarContratoTrabajoObreroErr = {
  ok: false;
  error: string;
  status: number;
};

function nombreCompleto(input: GenerarContratoTrabajoObreroInput): string {
  const nom = (input.obrero_nombres ?? '').trim();
  const ape = (input.obrero_apellidos ?? '').trim();
  if (nom && ape) return `${nom} ${ape}`.trim();
  return (input.obrero_nombre ?? '').trim();
}

function hoyIsoLocal(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function validarInput(input: GenerarContratoTrabajoObreroInput): string | null {
  if (!input.proyecto_id?.trim()) return 'Falta proyecto_id';
  if (!input.config_nomina_id?.trim()) return 'Falta config_nomina_id (cargo / tabulador)';
  const ced = normCedulaToken(input.obrero_cedula ?? '');
  if (!CEDULA_VE_NORMALIZADA_REGEX.test(ced)) {
    return 'Formato de cédula inválido (Ej: V-12345678)';
  }
  if (nombreCompleto(input).length < 2) {
    return 'Indique nombres y apellidos del trabajador (o un nombre completo).';
  }
  return null;
}

/** Oficio del tabulador elegido (para el arreglo de pago por defecto). */
async function cargoDeConfigNomina(
  admin: SupabaseClient,
  configNominaId: string,
): Promise<{ codigo: string | null; nombre: string | null }> {
  let res: { data: unknown; error: { message?: string } | null } = await admin
    .from('ci_config_nomina')
    .select('cargo_nombre,cargo_codigo')
    .eq('id', configNominaId)
    .maybeSingle();
  if (res.error) {
    res = await admin.from('ci_config_nomina').select('cargo_nombre').eq('id', configNominaId).maybeSingle();
  }
  const row = (res.data ?? null) as { cargo_nombre?: string | null; cargo_codigo?: string | null } | null;
  return { codigo: row?.cargo_codigo?.trim() || null, nombre: row?.cargo_nombre?.trim() || null };
}

/**
 * Genera PDF estructurado, sube a Storage y registra en `ci_contratos_express`.
 */
export async function generarContratoTrabajoObrero(
  admin: SupabaseClient,
  input: GenerarContratoTrabajoObreroInput,
  opts?: { createdBy?: string | null },
): Promise<GenerarContratoTrabajoObreroOk | GenerarContratoTrabajoObreroErr> {
  const errVal = validarInput(input);
  if (errVal) return { ok: false, error: errVal, status: 400 };

  const cedula = normCedulaToken(input.obrero_cedula);
  const fechaFirmaIso = input.fecha_ingreso?.trim() || hoyIsoLocal();
  const obreroNombreCompleto = nombreCompleto(input);

  // Anti-duplicado: misma cédula en el mismo proyecto (salvo filas AD).
  {
    const dupFull = await admin
      .from('ci_contratos_express')
      .select('id,obrero_cedula,obrero_nombre,tipo_contrato')
      .eq('proyecto_id', input.proyecto_id.trim())
      .limit(500);
    let dupRows = (!dupFull.error ? dupFull.data : null) as
      | { id?: string; obrero_cedula?: string | null; obrero_nombre?: string | null; tipo_contrato?: string | null }[]
      | null;
    if (dupFull.error && /tipo_contrato|42703|schema cache|column/i.test(dupFull.error.message ?? '')) {
      const dupLite = await admin
        .from('ci_contratos_express')
        .select('id,obrero_cedula,obrero_nombre')
        .eq('proyecto_id', input.proyecto_id.trim())
        .limit(500);
      dupRows = (!dupLite.error ? dupLite.data : null) as typeof dupRows;
    }
    const yaExiste = (dupRows ?? []).some((r) => {
      if (esContratoExpressAdministracionDelegada(r)) return false;
      return normCedulaToken(r.obrero_cedula ?? '') === cedula;
    });
    if (yaExiste) {
      return {
        ok: false,
        error: `Ya existe un contrato de trabajo (express) con la cédula ${cedula} en este proyecto.`,
        status: 409,
      };
    }
  }

  const nacionalidad =
    nacionalidadDesdeCedula(cedula, trabajadorFemeninoDesdeEstadoCivil(input.estado_civil)) ??
    (input.nacionalidad?.trim() ||
      (trabajadorFemeninoDesdeEstadoCivil(input.estado_civil) ? 'venezolana' : 'venezolano'));
  const estadoCivil = estadoCivilContratoObrero(input.estado_civil);

  // Arreglo de pago: lo pactado; si no se indicó, el monto preestablecido del oficio.
  // Un contrato con bono manual y sin arreglo conserva la fórmula anterior (tabulador + bono).
  let arregloSemanalUsd = montoArregloValido(input.arreglo_semanal_usd);
  let arregloMensualUsd = montoArregloValido(input.arreglo_mensual_usd);
  if (arregloSemanalUsd == null && !((input.bono_manual_usd ?? 0) > 0)) {
    const cargo = await cargoDeConfigNomina(admin, input.config_nomina_id.trim());
    const porDefecto = resolverArregloPago({
      mensualUsd: arregloMensualUsd,
      cargoCodigo: cargo.codigo,
      cargoNombre: cargo.nombre,
    });
    arregloSemanalUsd = porDefecto.semanalUsd;
    arregloMensualUsd = porDefecto.mensualUsd;
  } else if (arregloSemanalUsd != null && arregloMensualUsd == null) {
    arregloMensualUsd = arregloSemanalUsd;
  }

  const manual: ContratoExpressManualInput = {
    obreroNombre: obreroNombreCompleto,
    obreroCedula: cedula,
    obreroDireccion: domicilioContratoObrero(input.obrero_direccion),
    nacionalidad,
    estadoCivil,
    fechaIngreso: fechaFirmaIso,
    fechaFirmaContratoIso: fechaFirmaIso,
    objetoContrato: input.objeto_contrato?.trim() || null,
    jornadaTrabajo: input.jornada_trabajo?.trim() || null,
    tipoContrato: input.tipo_contrato?.trim() || null,
    horarioSemanalTexto: input.horario_semanal_texto?.trim() || null,
    obreroMunicipioResidencia: input.obrero_municipio_residencia?.trim() || null,
    obreroEstadoResidencia: input.obrero_estado_residencia?.trim() || null,
    bonoManualUsd: input.bono_manual_usd ?? 0,
    arregloSemanalUsd,
    arregloMensualUsd,
  };

  const loaded = await cargarPropsContratoObreroPdfExpress(
    admin,
    input.proyecto_id.trim(),
    input.config_nomina_id.trim(),
    manual,
    {
      entidadPatronoId: input.entidad_patrono_id?.trim() || null,
      salarioBaseMensualOverride:
        input.salario_base_mensual_override != null && Number(input.salario_base_mensual_override) > 0
          ? Number(input.salario_base_mensual_override)
          : null,
    },
  );
  if (!loaded.ok) {
    return { ok: false, error: loaded.error, status: 400 };
  }

  const expressId = crypto.randomUUID();
  const expedientePorCedula = expedienteDesdeCedula(cedula);
  const expedienteLabel =
    expedientePorCedula ||
    (await resolverCodigoExpedienteContrato(admin, {
      proyectoId: input.proyecto_id.trim(),
      entidadPatronoId: input.entidad_patrono_id?.trim() || null,
      fecha: fechaFirmaIso,
      expressId: null,
    }));

  let buf: Buffer;
  try {
    const node = createElement(ContratoObreroPDF, {
      ...loaded.props,
      expedienteId: expedienteLabel,
    });
    const blob = await pdf(node as Parameters<typeof pdf>[0]).toBlob();
    buf = Buffer.from(await blob.arrayBuffer());
  } catch (e) {
    console.error('[generarContratoTrabajoObrero] pdf', e);
    return { ok: false, error: 'No se pudo generar el PDF', status: 500 };
  }

  const storagePath = `express/${expressId}/contrato-estructurado.pdf`;
  const { error: upErr } = await admin.storage.from(BUCKET_CONTRATOS_OBREROS).upload(storagePath, buf, {
    contentType: 'application/pdf',
    upsert: true,
  });
  if (upErr) {
    console.error('[generarContratoTrabajoObrero] storage', upErr.message);
    return { ok: false, error: upErr.message, status: 500 };
  }

  const { data: nomSnap } = await admin
    .from('ci_config_nomina')
    .select('cargo_nombre,salario_base_mensual')
    .eq('id', input.config_nomina_id.trim())
    .maybeSingle();
  const snap = nomSnap as { cargo_nombre?: string | null; salario_base_mensual?: unknown } | null;
  const ovSnap = input.salario_base_mensual_override != null ? Number(input.salario_base_mensual_override) : null;
  const salSnap =
    ovSnap != null && Number.isFinite(ovSnap) && ovSnap > 0
      ? ovSnap
      : snap?.salario_base_mensual != null
        ? Number(snap.salario_base_mensual)
        : null;

  const horarioVal =
    (input.horario_semanal_texto?.trim() || loaded.props.parametros.horarioSemanal?.trim() || null) as
      | string
      | null;

  const formalizadoEmpleadoId = input.formalizado_empleado_id?.trim() || null;

  const payloadBase = {
    id: expressId,
    proyecto_id: input.proyecto_id.trim(),
    config_nomina_id: input.config_nomina_id.trim(),
    obrero_nombre: obreroNombreCompleto,
    obrero_cedula: cedula,
    obrero_direccion: input.obrero_direccion?.trim() || null,
    salario_base_mensual_snapshot: salSnap != null && Number.isFinite(salSnap) ? salSnap : null,
    cargo_nombre_snapshot: snap?.cargo_nombre?.trim() || null,
    pdf_storage_path: storagePath,
    created_by: opts?.createdBy ?? null,
    bono_manual_usd: input.bono_manual_usd ?? 0,
    horario_semanal_texto: horarioVal,
  };

  const payloadCompleto = {
    ...payloadBase,
    expediente_codigo: expedienteLabel,
    obrero_nombres: input.obrero_nombres?.trim() || null,
    obrero_apellidos: input.obrero_apellidos?.trim() || null,
    ...(formalizadoEmpleadoId ? { formalizado_empleado_id: formalizadoEmpleadoId, formalizado: true } : {}),
  };
  /**
   * Lo pactado y los datos con que se imprimió el contrato se guardan con él: así la nómina
   * lee el arreglo de pago y «Regenerar PDF» reproduce el mismo documento.
   */
  const datosPactados = {
    arreglo_semanal_usd: arregloSemanalUsd,
    arreglo_mensual_usd: arregloMensualUsd,
    fecha_ingreso: fechaFirmaIso,
    estado_civil: estadoCivil,
    nacionalidad,
    jornada_trabajo: input.jornada_trabajo?.trim() || null,
    objeto_contrato: input.objeto_contrato?.trim() || null,
    obrero_municipio_residencia: input.obrero_municipio_residencia?.trim() || null,
    obrero_estado_residencia: input.obrero_estado_residencia?.trim() || null,
  };

  const intentos: Record<string, unknown>[] = [
    { ...payloadCompleto, ...datosPactados },
    {
      ...payloadCompleto,
      arreglo_semanal_usd: arregloSemanalUsd,
      arreglo_mensual_usd: arregloMensualUsd,
    },
    payloadCompleto,
    {
      ...payloadBase,
      expediente_codigo: expedienteLabel,
    },
    {
      ...payloadBase,
      obrero_nombres: input.obrero_nombres?.trim() || null,
      obrero_apellidos: input.obrero_apellidos?.trim() || null,
    },
    payloadBase,
  ];

  let data: { id?: string } | null = null;
  let insErr: { message?: string; code?: string } | null = null;

  for (const payload of intentos) {
    const res = await admin
      .from('ci_contratos_express')
      .insert(payload as never)
      .select('id')
      .maybeSingle();
    data = res.data as { id?: string } | null;
    insErr = res.error;
    if (!insErr) break;
    const msg = insErr.message ?? '';
    const columnaNueva =
      /obrero_(nombres|apellidos|municipio_residencia|estado_residencia)|expediente_codigo|formalizado|arreglo_(semanal|mensual)_usd|fecha_ingreso|estado_civil|nacionalidad|jornada_trabajo|objeto_contrato/i.test(
        msg,
      ) &&
      /schema cache|could not find|42703/i.test(msg);
    if (!columnaNueva) break;
    console.warn(
      '[generarContratoTrabajoObrero] columna ausente al insertar; reintento con payload reducido. Aplique migraciones 309/311.',
      msg,
    );
  }

  if (insErr) {
    console.error('[generarContratoTrabajoObrero] insert', insErr.message);
    return { ok: false, error: insErr.message ?? 'Error al guardar el contrato', status: 500 };
  }

  if (!data || (data as { id?: string }).id !== expressId) {
    return {
      ok: false,
      error: 'El INSERT no devolvió el id del contrato de trabajo o no se pudo confirmar.',
      status: 500,
    };
  }

  const signed = await signedUrlContratoLaboralBucket(admin, storagePath, 3600);

  await registrarExpedienteObraYEntidad(admin, {
    empleadoId: formalizadoEmpleadoId,
    proyectoId: input.proyecto_id.trim(),
    entidadId: input.entidad_patrono_id?.trim() || null,
    cedula,
    nombreCompleto: obreroNombreCompleto,
  });

  return {
    ok: true,
    id: expressId,
    expediente_label: expedienteLabel,
    pdf_storage_path: storagePath,
    signed_url: 'url' in signed ? signed.url : null,
    signed_url_error: 'error' in signed ? signed.error : null,
  };
}
