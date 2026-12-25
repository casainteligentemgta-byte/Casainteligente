import { mensajeErrorGuardadoPostulacion, normalizarEstaturaM, normalizarPesoKg } from '@/lib/registro/medidasCorporales';
import { normalizarParentesco } from '@/lib/registro/parentesco';
import { normalizarTipoSangre } from '@/lib/registro/tipoSangre';
import { randomUUID } from 'crypto';
import { NextResponse } from 'next/server';
import { antecedentesPenalesJson, buildHojaVidaFromGacetaForm } from '@/lib/registro/buildHojaVidaFromGacetaForm';
import { captacionCompletarBodySchema } from '@/lib/registro/captacionPlanillaSchema';
import type { GacetaPostulacionFormState } from '@/lib/registro/gacetaPostulacionTypes';
import { hojaVidaDesdeRow, nombreCompletoDesde } from '@/lib/talento/hojaVidaObreroCompleta';
import { persistirPdfHojaLegalEmpleado } from '@/lib/talento/persistirPdfHojaLegalEmpleado';
import { resolvePlanillaPatronoPdf } from '@/lib/talento/resolvePlanillaPatronoPdf';
import { nombresLegadoDesdeGaceta } from '@/lib/registro/ciEmpleadosNombresLegado';
import { ensureCiExamenInviteForEmpleado } from '@/lib/talento/ensureCiExamenInviteForEmpleado';
import {
  recomendarPruebasPsique,
  rolExamenDesdePsique,
} from '@/lib/talento/psique/recomendarPruebasPsique';
import { alinearRolExamenConTipoVacante } from '@/lib/talento/rolesExamenCatalogo';
import { snapshotPsiqueRecomendacion } from '@/lib/talento/psique/snapshotRecomendacion';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { friendlyStorageError } from '@/lib/supabase/friendlyStorageError';
import { refStorageATexto } from '@/lib/storage/signedUrlRrhh';

export const runtime = 'nodejs';

function trimBase(u: string): string {
  return u.trim().replace(/\/$/, '');
}

function publicBaseFromReq(req: Request): string {
  const origin = trimBase(req.headers.get('origin') ?? '');
  if (origin && /^https?:\/\//i.test(origin)) return origin;
  const env = trimBase(process.env.NEXT_PUBLIC_BASE_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? '');
  if (env && /^https?:\/\//i.test(env)) return env;
  try {
    return trimBase(new URL(req.url).origin);
  } catch {
    return '';
  }
}

/**
 * POST — Cierra captación: persiste obrero + fotos, genera PDF hoja de vida (no empleo),
 * Storage, invitación a examen y notificación. La hoja de empleo se genera al contratar.
 */
export async function POST(req: Request) {
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }

  const parsed = captacionCompletarBodySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'validación', details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const { token, form: fj, fotoPerfilUrl, fotoCedulaUrl, firma } = parsed.data;

  const { data: need, error: nErr } = await admin.client
    .from('recruitment_needs')
    .select('id,title,cargo_nombre,cargo_codigo,cargo_nivel,tipo_vacante,protocol_active,proyecto_modulo_id')
    .eq('captacion_token', token)
    .maybeSingle();

  if (nErr) {
    return NextResponse.json({ error: nErr.message }, { status: 500 });
  }
  if (!need) {
    return NextResponse.json({ error: 'Token no válido' }, { status: 404 });
  }

  const n = need as {
    id: string;
    title: string | null;
    cargo_nombre: string | null;
    cargo_codigo: string | null;
    cargo_nivel: number | null;
    tipo_vacante: string | null;
    protocol_active: boolean | null;
    proyecto_modulo_id: string | null;
  };

  if (n.protocol_active === false) {
    return NextResponse.json({ error: 'Vacante cerrada' }, { status: 410 });
  }

  const formState = {
    ...fj,
    fotoPerfilFile: null,
    fotoCedulaFile: null,
  } as GacetaPostulacionFormState;

  const cargoEtiqueta =
    (n.cargo_nombre ?? '').trim() || (n.title ?? '').trim() || 'Vacante';

  const hojaBase = buildHojaVidaFromGacetaForm(formState, { fotoPerfil: fotoPerfilUrl, fotoCedula: fotoCedulaUrl }, cargoEtiqueta);
  const planillaSnapCapt = await resolvePlanillaPatronoPdf(admin.client, n.proyecto_modulo_id);
  const empDomCapt = String(planillaSnapCapt.empresaDomicilio ?? '').trim();
  const hoja = empDomCapt ? { ...hojaBase, planillaPatrono: { empresaDomicilio: empDomCapt } } : hojaBase;
  const nombreCompleto =
    `${formState.primerApellido.trim()} ${formState.segundoApellido.trim()}, ${formState.primerNombre.trim()} ${formState.segundoNombre.trim()}`
      .replace(/\s+/g, ' ')
      .trim();

  const familiaresJson = formState.familiares
    .filter((r) => r.nombre.trim() || r.apellido.trim() || r.parentesco.trim())
    .map((r) => ({
      nombre: r.nombre.trim(),
      apellido: r.apellido.trim(),
      parentesco: normalizarParentesco(r.parentesco),
      fecha_nacimiento: r.fechaNacimiento.trim(),
      no_aplica: r.noAplica,
    }));

  const experienciaJson = formState.experiencia
    .filter((r) => r.empresa.trim() || r.cargo.trim())
    .map((r) => ({
      empresa: r.empresa.trim(),
      lugar: r.lugar.trim(),
      cargo: r.cargo.trim(),
      duracion: r.duracion.trim(),
      fecha_retiro: r.fechaRetiro.trim(),
      motivo_retiro: r.motivoRetiro.trim(),
    }));

  const edadInt = parseInt(formState.edad.trim(), 10);
  const edad = Number.isFinite(edadInt) ? edadInt : null;
  const pesoN = normalizarPesoKg(formState.peso);
  const estN = normalizarEstaturaM(formState.estatura);
  if (pesoN.error || estN.error) {
    return NextResponse.json({ error: pesoN.error ?? estN.error }, { status: 400 });
  }
  const peso = pesoN.valor ?? NaN;
  const est = estN.valor ?? NaN;

  const nombresLegado = nombresLegadoDesdeGaceta(
    { primerNombre: formState.primerNombre, segundoNombre: formState.segundoNombre },
    nombreCompleto || undefined,
  );
  const tokenRegistro = randomUUID();

  /** Psique elige banco; la vacante alinea campo (ABC) vs oficina. */
  const psique = await recomendarPruebasPsique(admin.client, {
    textoSolicitud: `${cargoEtiqueta} ${n.tipo_vacante ?? ''}`.trim(),
  });
  const rolExamen = alinearRolExamenConTipoVacante(
    rolExamenDesdePsique(psique.rol_examen_sugerido),
    n.tipo_vacante,
  );
  const psiqueSnap = snapshotPsiqueRecomendacion({
    ...psique,
    rol_examen_sugerido: rolExamen,
  });

  const insertPayload: Record<string, unknown> = {
    recruitment_need_id: n.id,
    proyecto_modulo_id: n.proyecto_modulo_id,
    cargo_codigo: n.cargo_codigo,
    cargo_nombre: n.cargo_nombre,
    cargo_nivel: n.cargo_nivel,
    tipo_vacante: n.tipo_vacante,
    nombre_completo: nombreCompleto || 'Postulante',
    nombres: nombresLegado,
    cargo: cargoEtiqueta,
    email: formState.correo.trim(),
    telefono: formState.celular.trim(),
    documento: formState.cedula.trim(),
    cedula: formState.cedula.trim(),
    celular: formState.celular.trim(),
    rol_examen: rolExamen,
    rol_buscado: cargoEtiqueta,
    psique_recomendacion: psiqueSnap,
    respuestas_personalidad: [],
    respuestas_logica: [],
    estado: 'evaluacion_pendiente',
    estado_proceso: 'cv_completado',
    primer_nombre: formState.primerNombre.trim() || null,
    segundo_nombre: formState.segundoNombre.trim() || null,
    primer_apellido: formState.primerApellido.trim() || null,
    segundo_apellido: formState.segundoApellido.trim() || null,
    edad,
    estado_civil: formState.estadoCivil.trim() || null,
    lugar_nacimiento: formState.lugarNacimiento.trim() || null,
    fecha_nacimiento_date: formState.fechaNacimiento.trim() || null,
    fecha_nacimiento: formState.fechaNacimiento.trim() || null,
    nacionalidad: formState.nacionalidad.trim() || null,
    domicilio_declarado: formState.direccion.trim() || null,
    direccion_habitacion: formState.direccion.trim() || null,
    ciudad_estado: formState.lugarNacimiento.trim() || null,
    zurdo: formState.zurdo,
    ivss_inscrito: formState.ivssInscrito,
    educacion_sabe_leer: formState.sabeLeer,
    educacion_primaria: formState.instruccionPrimaria,
    educacion_secundaria: formState.instruccionSecundaria,
    educacion_tecnica: formState.instruccionTecnica,
    educacion_superior: formState.instruccionSuperior,
    profesion_actual: formState.profesionActual.trim() || null,
    antecedentes_penales: antecedentesPenalesJson(formState),
    examen_medico: formState.examenMedico,
    salud_tipo_sangre: normalizarTipoSangre(formState.tipoSangre) || null,
    salud_enfermedades: formState.enfermedades.trim() || null,
    salud_incapacidades: formState.incapacidades.trim() || null,
    grupo_sanguineo: normalizarTipoSangre(formState.tipoSangre) || null,
    peso_kg: Number.isFinite(peso) ? peso : null,
    estatura_m: Number.isFinite(est) ? est : null,
    talla_camisa: formState.tallaCamisa.trim() || null,
    talla_pantalon: formState.tallaPantalon.trim() || null,
    talla_bragas: formState.tallaBragas.trim() || null,
    talla_botas: formState.tallaBotas.trim() || null,
    familiares: familiaresJson,
    experiencia_previa: experienciaJson,
    foto_perfil_url: fotoPerfilUrl || null,
    cedula_foto_url: fotoCedulaUrl || null,
    hoja_vida_obrero: hoja,
    token: tokenRegistro,
    token_registro: tokenRegistro,
  };

  let { data: ins, error: insErr } = await admin.client
    .from('ci_empleados')
    .insert(insertPayload as never)
    .select('id')
    .single();

  if (
    insErr &&
    ((insErr.message ?? '').includes('psique_recomendacion') ||
      (insErr.message ?? '').includes('schema cache'))
  ) {
    delete insertPayload.psique_recomendacion;
    const retry = await admin.client
      .from('ci_empleados')
      .insert(insertPayload as never)
      .select('id')
      .single();
    ins = retry.data;
    insErr = retry.error;
  }

  if (insErr || !ins) {
    return NextResponse.json(
      {
        error: mensajeErrorGuardadoPostulacion(insErr?.message),
        hint: (insErr?.message ?? '').toLowerCase().includes('column')
          ? 'Ejecuta migraciones 065+ / 293 (psique_recomendacion) en Supabase.'
          : undefined,
      },
      { status: 500 },
    );
  }

  const empleadoId = (ins as { id: string }).id;

  const examInvite = await ensureCiExamenInviteForEmpleado(admin.client, {
    empleadoId,
    token: tokenRegistro,
  });
  if (!examInvite.ok) {
    console.error('[captacion-completar] ci_examenes', examInvite.error);
  }

  const { data: empFull, error: empErr } = await admin.client.from('ci_empleados').select('*').eq('id', empleadoId).maybeSingle();
  if (empErr || !empFull) {
    return NextResponse.json({ ok: true, empleadoId, warning: 'Empleado creado pero no se generó PDF.' });
  }

  const row = empFull as Record<string, unknown>;
  const completa = hojaVidaDesdeRow(row);

  const pdfHv = await persistirPdfHojaLegalEmpleado(admin.client, empleadoId, 'hoja_vida');
  if (!pdfHv.ok) {
    console.error('[captacion-completar] hoja_vida pdf', pdfHv.error);
  }

  if (firma?.dataUrl && firma.eventId && firma.capturedAtIso) {
    const m = /^data:image\/png;base64,(.+)$/i.exec(firma.dataUrl);
    const cedula = formState.cedula.trim();
    if (m && cedula) {
      try {
        const buffer = Buffer.from(m[1], 'base64');
        const fpath = `${empleadoId}/firma.png`;
        const { error: upF } = await admin.client.storage.from('talento-firmas').upload(fpath, buffer, {
          contentType: 'image/png',
          upsert: true,
        });
        if (upF) {
          console.error('[captacion-completar] talento-firmas', friendlyStorageError('talento-firmas', upF.message));
        }
        if (!upF) {
          await admin.client
            .from('ci_empleados')
            .update({
              firma_electronica_url: refStorageATexto({ bucket: 'talento-firmas', path: fpath }),
              firma_electronica_id: firma.eventId,
              firma_electronica_at: firma.capturedAtIso,
            } as never)
            .eq('id', empleadoId);
        }
      } catch (e) {
        console.error('[captacion-completar] firma', e);
      }
    }
  }

  const pid = (n.proyecto_modulo_id ?? '').trim();
  if (pid) {
    const nom = nombreCompletoDesde(completa) || nombreCompleto || 'Postulante';
    await admin.client.from('ci_notificaciones').insert({
      proyecto_id: pid,
      mensaje: `Captación: ${nom} envió hoja de vida${pdfHv.ok ? ' (PDF listo)' : ''}. Hoja de empleo al contratar. Revisión RRHH pendiente.`,
      tipo: 'captacion_firma_pendiente',
      empleado_id: empleadoId,
    } as never);
  }

  const { data: cur } = await admin.client.from('recruitment_needs').select('conteo_postulaciones').eq('id', n.id).maybeSingle();
  const prev = (cur as { conteo_postulaciones?: number } | null)?.conteo_postulaciones ?? 0;
  await admin.client.from('recruitment_needs').update({ conteo_postulaciones: prev + 1 } as never).eq('id', n.id);

  const base = publicBaseFromReq(req);
  const evaluacion_url =
    examInvite.ok && base
      ? `${base}/talento/evaluacion?token=${encodeURIComponent(tokenRegistro)}`
      : undefined;
  const exam_url =
    examInvite.ok && base ? `${base}/talento/examen?token=${encodeURIComponent(tokenRegistro)}` : undefined;

  return NextResponse.json({
    ok: true,
    empleadoId,
    cedula: formState.cedula.trim(),
    ...(evaluacion_url
      ? {
          post_hv_url: evaluacion_url,
          evaluacion_url,
          color_exam_url: evaluacion_url,
          evaluacion_obrero_url: evaluacion_url,
        }
      : {}),
    ...(exam_url ? { exam_url } : {}),
    ...(!examInvite.ok ? { exam_invite_error: examInvite.error } : {}),
  });
}
