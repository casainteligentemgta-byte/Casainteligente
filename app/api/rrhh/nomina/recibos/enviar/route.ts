import { NextResponse } from 'next/server';
import { requireAlgunPermisoWeb } from '@/lib/auth/requirePermisoRoute';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { enviarCorreoContrato, resendConfigurado } from '@/lib/contratos-obra/email';
import { urlPublicaDesdeRequest } from '@/lib/contratos-obra/urlPublica';
import { buildUrlReciboTrabajador, mensajeWhatsappRecibo } from '@/lib/nomina/reciboMeta';
import { enlaceWhatsApp } from '@/lib/rrhh/cargaMasivaObreros';
import { cargarEmpresa, cargarObra } from '@/lib/contratos-obra/mapearEntidadObra';

export const runtime = 'nodejs';
export const maxDuration = 120;

/**
 * Envío a mano: wa.me se devuelve; el correo solo si canal_email y RESEND_API_KEY.
 * Cada click humano; no hay envío automático al aprobar.
 */
export async function POST(req: Request) {
  const acceso = await requireAlgunPermisoWeb(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;

  let body: { recibo_ids?: string[]; canal_whatsapp?: boolean; canal_email?: boolean; confirmar?: boolean };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  const ids = Array.from(new Set((body.recibo_ids ?? []).map((x) => String(x).trim()).filter(Boolean)));
  if (!ids.length) return NextResponse.json({ error: 'Seleccione recibos.' }, { status: 400 });
  if (!body.confirmar) {
    return NextResponse.json({ error: 'Debe confirmar el envío. No hay envío automático.' }, { status: 400 });
  }
  if (!body.canal_whatsapp && !body.canal_email) {
    return NextResponse.json({ error: 'Elija WhatsApp y/o correo.' }, { status: 400 });
  }

  const { data: rows, error } = await admin.client
    .from('ci_nomina_obra_recibos')
    .select('id, token, estado, empleado_id, periodo_id')
    .in('id', ids);
  if (error) return NextResponse.json({ error: error.message, hint: 'Migración 428 pendiente.' }, { status: 503 });

  const base = urlPublicaDesdeRequest(req);
  const ahora = new Date().toISOString();
  const salidas: Array<{ id: string; nombre: string; wa_me?: string | null; email?: string | null; email_resultado?: string }> = [];

  for (const r of rows ?? []) {
    const row = r as { id: string; token?: string; estado?: string; empleado_id: string; periodo_id: string };
    const { data: emp } = await admin.client
      .from('ci_empleados')
      .select('nombre_completo, celular, telefono, email')
      .eq('id', row.empleado_id)
      .maybeSingle();
    const e = (emp ?? {}) as Record<string, unknown>;
    const nombre = String(e.nombre_completo ?? '');
    const { data: per } = await admin.client
      .from('ci_nomina_obra_periodos')
      .select('proyecto_id, semana_inicio, semana_fin')
      .eq('id', row.periodo_id)
      .maybeSingle();
    const p = (per ?? {}) as Record<string, unknown>;
    const obra = p.proyecto_id ? await cargarObra(admin.client, String(p.proyecto_id)) : null;
    const empresa = obra?.entidadId ? await cargarEmpresa(admin.client, obra.entidadId) : null;
    const urlAcept = row.token ? buildUrlReciboTrabajador(base, row.id, row.token) : '';
    const msg = mensajeWhatsappRecibo({
      nombre,
      empresa: empresa?.razonSocial ?? '',
      obra: obra?.nombre ?? '',
      semanaInicio: String(p.semana_inicio ?? ''),
      semanaFin: String(p.semana_fin ?? ''),
      url: urlAcept,
    });
    const waPhone = String(e.celular ?? e.telefono ?? '');
    const wa = body.canal_whatsapp && urlAcept ? (waPhone ? enlaceWhatsApp(waPhone, msg) : `https://wa.me/?text=${encodeURIComponent(msg)}`) : null;
    let emailRes = '';
    const email = String(e.email ?? '').trim();
    if (body.canal_email && email) {
      const sent = await enviarCorreoContrato({
        to: email,
        subject: `Recibo de pago — ${obra?.nombre || empresa?.razonSocial || 'obra'}`,
        text: msg,
      });
      emailRes = sent.ok ? 'enviado' : sent.skipped ? sent.motivo : sent.error;
    } else if (body.canal_email) {
      emailRes = 'Sin email en la ficha';
    }

    const patch: Record<string, unknown> = {};
    if (row.estado !== 'firmado' && row.estado !== 'observado') patch.estado = 'enviado';
    if (body.canal_whatsapp) patch.enviado_at = ahora;
    if (body.canal_email && emailRes === 'enviado') patch.email_enviado_at = ahora;
    if (Object.keys(patch).length) {
      await admin.client.from('ci_nomina_obra_recibos').update(patch as never).eq('id', row.id);
    }
    salidas.push({ id: row.id, nombre, wa_me: wa, email: email || null, email_resultado: emailRes });
  }

  return NextResponse.json({
    ok: true,
    resend: resendConfigurado(),
    salidas,
    nota: 'WhatsApp no se envía solo: abra cada wa.me. El correo solo sale si hay RESEND_API_KEY.',
  });
}
