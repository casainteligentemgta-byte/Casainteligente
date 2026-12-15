import { NextResponse } from 'next/server';
import { requireAlgunPermisoWeb } from '@/lib/auth/requirePermisoRoute';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { enviarCorreoContrato, resendConfigurado } from '@/lib/contratos-obra/email';
import { ESTADO_CONTRATO_OBRA, type DatosTrabajadorContrato } from '@/lib/contratos-obra/tipos';
import {
  buildUrlContratoTrabajador,
  mensajeEmailContratoObra,
  mensajeWhatsappContratoObra,
  urlPublicaDesdeRequest,
} from '@/lib/contratos-obra/urlPublica';
import { enlaceWhatsApp } from '@/lib/rrhh/cargaMasivaObreros';
import { cargarEmpresa, cargarObra } from '@/lib/contratos-obra/mapearEntidadObra';

export const runtime = 'nodejs';
export const maxDuration = 120;

/**
 * Envío explícito por RRHH (nunca automático).
 * WhatsApp: no se dispara solo; se devuelven enlaces wa.me para que RRHH los abra.
 * Email: se envía con Resend solo si canal_email=true y hay RESEND_API_KEY.
 */
export async function POST(req: Request) {
  const acceso = await requireAlgunPermisoWeb(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;

  let body: {
    contrato_ids?: string[];
    canal_whatsapp?: boolean;
    canal_email?: boolean;
    confirmar?: boolean;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }

  const ids = Array.from(new Set((body.contrato_ids ?? []).map((x) => String(x).trim()).filter(Boolean)));
  if (!ids.length) return NextResponse.json({ error: 'Seleccione contratos.' }, { status: 400 });
  if (!body.confirmar) {
    return NextResponse.json(
      { error: 'Debe confirmar el envío (paso de revisión). No hay envío automático.' },
      { status: 400 },
    );
  }
  if (!body.canal_whatsapp && !body.canal_email) {
    return NextResponse.json({ error: 'Elija WhatsApp y/o correo.' }, { status: 400 });
  }

  const { data: rows, error } = await admin.client
    .from('ci_contratos_empleado_obra')
    .select('id,obra_id,proyecto_id,token_aceptacion,datos_trabajador,estado_contrato')
    .in('id', ids);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const base = urlPublicaDesdeRequest(req);
  const ahora = new Date().toISOString();
  const salidas: Array<{
    id: string;
    nombre: string;
    wa_me?: string | null;
    email?: string | null;
    email_resultado?: string;
  }> = [];

  for (const r of rows ?? []) {
    const row = r as unknown as {
      id: string;
      obra_id?: string | null;
      proyecto_id?: string | null;
      token_aceptacion?: string | null;
      datos_trabajador?: DatosTrabajadorContrato | null;
      estado_contrato?: string | null;
    };
    const t = row.datos_trabajador;
    const nombre = `${t?.nombre ?? ''} ${t?.apellido ?? ''}`.trim();
    const token = String(row.token_aceptacion ?? '');
    const urlAcept = token ? buildUrlContratoTrabajador(base, row.id, token) : '';
    const proyectoId = (row.obra_id ?? row.proyecto_id ?? '').trim();
    const obra = proyectoId ? await cargarObra(admin.client, proyectoId) : null;
    const empresa = obra?.entidadId ? await cargarEmpresa(admin.client, obra.entidadId) : null;
    const msg = mensajeWhatsappContratoObra({
      nombre,
      empresa: empresa?.razonSocial ?? '',
      obra: obra?.nombre ?? '',
      url: urlAcept,
    });
    let wa: string | null = null;
    if (body.canal_whatsapp && t?.whatsapp && urlAcept) {
      wa = enlaceWhatsApp(t.whatsapp, msg);
    }
    let emailRes = '';
    if (body.canal_email && t?.email) {
      const mail = mensajeEmailContratoObra({
        nombre,
        empresa: empresa?.razonSocial ?? '',
        obra: obra?.nombre ?? '',
        url: urlAcept,
      });
      const sent = await enviarCorreoContrato({ to: t.email, subject: mail.subject, text: mail.text });
      emailRes = sent.ok ? 'enviado' : sent.skipped ? sent.motivo : sent.error;
    } else if (body.canal_email) {
      emailRes = 'Sin email en la ficha';
    }

    const patch: Record<string, unknown> = {
      estado_contrato:
        row.estado_contrato === ESTADO_CONTRATO_OBRA.FIRMADO_POR_TRABAJADOR ||
        row.estado_contrato === ESTADO_CONTRATO_OBRA.CONTRAFIRMADO
          ? row.estado_contrato
          : ESTADO_CONTRATO_OBRA.ENVIADO,
    };
    if (body.canal_whatsapp) patch.whatsapp_enviado_at = ahora;
    if (body.canal_email && emailRes === 'enviado') patch.email_enviado_at = ahora;
    await admin.client.from('ci_contratos_empleado_obra').update(patch as never).eq('id', row.id);

    salidas.push({
      id: row.id,
      nombre,
      wa_me: wa,
      email: t?.email ?? null,
      email_resultado: emailRes || undefined,
    });
  }

  return NextResponse.json({
    ok: true,
    resend_configurado: resendConfigurado(),
    envios: salidas,
  });
}
