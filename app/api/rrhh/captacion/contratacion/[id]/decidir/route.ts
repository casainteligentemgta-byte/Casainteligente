import { NextResponse } from 'next/server';
import { requireAlgunPermisoWeb } from '@/lib/auth/requirePermisoRoute';
import { actorPuedeAprobarContratacion, MENSAJE_SOLO_ADMIN_APRUEBA } from '@/lib/rrhh/captacion/aprobacion';
import { mapEmpleadoATrabajadorContrato } from '@/lib/rrhh/captacion/mapEmpleadoContrato';
import { esErrorTablaCaptacion, HINT_MIGRACION_425, registrarEtapa } from '@/lib/rrhh/captacion/server';
import { generarContratoObraDeterminada } from '@/lib/contratos-obra/generar';
import type { CategoriaContratoObra } from '@/lib/contratos-obra/tipos';
import { mensajeWhatsappContratoObra, urlPublicaDesdeRequest } from '@/lib/contratos-obra/urlPublica';
import { whatsappInternacional } from '@/lib/rrhh/cargaMasivaObreros';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 120;

type Ctx = { params: { id: string } };

export async function POST(req: Request, ctx: Ctx) {
  const acceso = await requireAlgunPermisoWeb(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const id = (ctx.params.id ?? '').trim();
  if (!id) return NextResponse.json({ error: 'Falta la contratación' }, { status: 400 });

  let body: { accion?: string; nota?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  const accion = (body.accion ?? '').trim().toLowerCase();
  if (accion !== 'aprobar' && accion !== 'rechazar') {
    return NextResponse.json({ error: 'Acción no válida' }, { status: 400 });
  }

  const { data: row, error } = await admin.client.from('rrhh_contrataciones').select('*').eq('id', id).maybeSingle();
  if (error) {
    const status = esErrorTablaCaptacion(error.message) ? 503 : 500;
    return NextResponse.json(
      { error: error.message, hint: status === 503 ? HINT_MIGRACION_425 : undefined },
      { status },
    );
  }
  if (!row) return NextResponse.json({ error: 'Contratación no encontrada' }, { status: 404 });
  const c = row as {
    id: string;
    empleado_id: string;
    proyecto_id: string | null;
    entidad_id: string | null;
    categoria: string | null;
    fecha_inicio: string | null;
    estado: string;
    contrato_id: string | null;
  };
  if (c.estado === 'contratado' || c.estado === 'rechazado') {
    return NextResponse.json({ error: `Ya está ${c.estado}` }, { status: 409 });
  }

  if (accion === 'rechazar') {
    const { error: up } = await admin.client
      .from('rrhh_contrataciones')
      .update({ estado: 'rechazado', updated_at: new Date().toISOString() } as never)
      .eq('id', id);
    if (up) return NextResponse.json({ error: up.message }, { status: 500 });
    await registrarEtapa(admin.client, {
      empleadoId: c.empleado_id,
      etapa: 'rechazado',
      actorId: acceso.userId,
      nota: body.nota ?? 'Contratación rechazada',
    });
    return NextResponse.json({ ok: true, estado: 'rechazado' });
  }

  if (!actorPuedeAprobarContratacion(acceso.actor)) {
    return NextResponse.json({ error: MENSAJE_SOLO_ADMIN_APRUEBA }, { status: 403 });
  }
  if (!c.proyecto_id) {
    return NextResponse.json({ error: 'La propuesta no tiene obra' }, { status: 400 });
  }

  const { data: emp } = await admin.client.from('ci_empleados').select('*').eq('id', c.empleado_id).maybeSingle();
  if (!emp) return NextResponse.json({ error: 'Candidato no encontrado' }, { status: 404 });
  const trabajador = mapEmpleadoATrabajadorContrato(emp as Record<string, unknown>, {
    categoria: (c.categoria as CategoriaContratoObra | null) ?? undefined,
    fechaInicio: c.fecha_inicio,
  });
  if (!trabajador.cedula || !trabajador.nombre) {
    return NextResponse.json({ error: 'Faltan nombre o cédula para el contrato' }, { status: 400 });
  }

  await admin.client
    .from('rrhh_contrataciones')
    .update({
      estado: 'aprobado',
      aprobado_por: acceso.userId,
      aprobado_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    } as never)
    .eq('id', id);
  await registrarEtapa(admin.client, {
    empleadoId: c.empleado_id,
    etapa: 'aprobado',
    actorId: acceso.userId,
    nota: body.nota ?? 'Aprobado por administrador',
  });

  const gen = await generarContratoObraDeterminada(admin.client, {
    proyectoId: c.proyecto_id,
    entidadId: c.entidad_id,
    trabajador,
    publicBaseUrl: urlPublicaDesdeRequest(req),
    loteId: id,
    correlativo: 1,
    createdBy: acceso.userId,
  });
  if ('error' in gen) {
    return NextResponse.json({ error: gen.error, estado: 'aprobado' }, { status: gen.status ?? 500 });
  }

  await admin.client
    .from('rrhh_contrataciones')
    .update({
      estado: 'contratado',
      contrato_id: gen.contratoId,
      updated_at: new Date().toISOString(),
    } as never)
    .eq('id', id);
  await registrarEtapa(admin.client, {
    empleadoId: c.empleado_id,
    etapa: 'contratado',
    actorId: acceso.userId,
    nota: `Contrato generado (${gen.contratoId}). Envío manual.`,
  });

  const { data: obra } = await admin.client.from('ci_proyectos').select('nombre').eq('id', c.proyecto_id).maybeSingle();
  const { data: ent } = c.entidad_id
    ? await admin.client.from('ci_entidades').select('nombre').eq('id', c.entidad_id).maybeSingle()
    : { data: null };
  const waMsg = mensajeWhatsappContratoObra({
    nombre: `${trabajador.nombre} ${trabajador.apellido}`.trim(),
    empresa: String((ent as { nombre?: string } | null)?.nombre ?? ''),
    obra: String((obra as { nombre?: string } | null)?.nombre ?? ''),
    url: gen.urlAceptacion,
  });
  const waDigits = whatsappInternacional(trabajador.whatsapp);
  const waMe = waDigits
    ? `https://wa.me/${waDigits}?text=${encodeURIComponent(waMsg)}`
    : `https://api.whatsapp.com/send?text=${encodeURIComponent(waMsg)}`;

  return NextResponse.json({
    ok: true,
    estado: 'contratado',
    contrato_id: gen.contratoId,
    url_contrato: gen.urlAceptacion,
    href_contratos: `/rrhh/contratos-obra?proyecto_modulo=${encodeURIComponent(c.proyecto_id)}`,
    wa_me: waMe,
    aviso:
      'Contrato generado. No se envió correo ni WhatsApp. RRHH debe abrir el enlace o wa.me y enviarlo a mano.',
  });
}
