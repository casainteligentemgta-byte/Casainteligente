import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { requireAlgunPermisoWeb } from '@/lib/auth/requirePermisoRoute';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { generarRecibosDelPeriodo } from '@/lib/nomina/generarRecibosPeriodo';
import { resumirNominaPeriodo } from '@/lib/nomina/resumenNominaPeriodo';
import { esResultadoCompleto } from '@/lib/nomina/reciboMeta';
import { buildUrlReciboTrabajador, mensajeWhatsappRecibo } from '@/lib/nomina/reciboMeta';
import { urlPublicaDesdeRequest } from '@/lib/contratos-obra/urlPublica';
import { enlaceWhatsApp } from '@/lib/rrhh/cargaMasivaObreros';
import { cargarEmpresa, cargarObra } from '@/lib/contratos-obra/mapearEntidadObra';
import type { ResultadoNominaCompleta } from '@/lib/nomina/calcularNominaCompleta';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

async function dbDeRuta() {
  const admin = supabaseAdminForRoute();
  return admin.ok ? admin.client : await createClient();
}

export async function GET(req: Request) {
  const acceso = await requireAlgunPermisoWeb(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const url = new URL(req.url);
  const periodoId = url.searchParams.get('periodo_id')?.trim() ?? '';
  const empleadoId = url.searchParams.get('empleado_id')?.trim() ?? '';
  if (!periodoId && !empleadoId) {
    return NextResponse.json({ error: 'Falta periodo_id o empleado_id.' }, { status: 400 });
  }
  const db = await dbDeRuta();
  let q = db
    .from('ci_nomina_obra_recibos')
    .select('id, periodo_id, item_id, empleado_id, estado, token, token_expires_at, neto_usd, neto_ves, pdf_path, pdf_firmado_path, observacion_nota, observado_at, enviado_at, visto_at, firma_at, email_enviado_at, snapshot, created_at');
  if (periodoId) q = q.eq('periodo_id', periodoId);
  if (empleadoId) q = q.eq('empleado_id', empleadoId);
  const { data, error } = await q.order('created_at', { ascending: true });
  if (error) {
    return NextResponse.json(
      { error: error.message, hint: 'Migración 428 pendiente (recibos de pago).' },
      { status: 503 },
    );
  }

  const ids = Array.from(new Set(((data ?? []) as Array<{ empleado_id: string }>).map((r) => r.empleado_id)));
  const emps: Record<string, { nombre: string; cedula: string; whatsapp: string; email: string }> = {};
  if (ids.length) {
    const { data: rows } = await db
      .from('ci_empleados')
      .select('id, nombre_completo, cedula, documento, celular, telefono, email')
      .in('id', ids);
    for (const e of rows ?? []) {
      const r = e as Record<string, unknown>;
      emps[String(r.id)] = {
        nombre: String(r.nombre_completo ?? ''),
        cedula: String(r.cedula ?? r.documento ?? ''),
        whatsapp: String(r.celular ?? r.telefono ?? ''),
        email: String(r.email ?? ''),
      };
    }
  }

  let periodo: Record<string, unknown> | null = null;
  if (periodoId) {
    const { data: p } = await db
      .from('ci_nomina_obra_periodos')
      .select('id, proyecto_id, semana_inicio, semana_fin, estado, tasa_bcv_pago, tasa_bcv_fecha, forma_pago')
      .eq('id', periodoId)
      .maybeSingle();
    periodo = (p as Record<string, unknown> | null) ?? null;
  }

  const calcs: ResultadoNominaCompleta[] = [];
  const base = urlPublicaDesdeRequest(req);
  const obra = periodo?.proyecto_id ? await cargarObra(db, String(periodo.proyecto_id)) : null;
  const empresa = obra?.entidadId ? await cargarEmpresa(db, obra.entidadId) : null;

  const recibos = ((data ?? []) as Array<Record<string, unknown>>).map((r) => {
    const emp = emps[String(r.empleado_id)] ?? { nombre: '', cedula: '', whatsapp: '', email: '' };
    const snap = r.snapshot;
    if (esResultadoCompleto(snap)) calcs.push(snap);
    const token = String(r.token ?? '');
    const urlRecibo = token ? buildUrlReciboTrabajador(base, String(r.id), token) : '';
    const waMsg = mensajeWhatsappRecibo({
      nombre: emp.nombre,
      empresa: empresa?.razonSocial ?? '',
      obra: obra?.nombre ?? '',
      semanaInicio: String(periodo?.semana_inicio ?? ''),
      semanaFin: String(periodo?.semana_fin ?? ''),
      url: urlRecibo,
    });
    return {
      ...r,
      trabajador: emp,
      url_firma: urlRecibo,
      wa_me: emp.whatsapp && urlRecibo ? enlaceWhatsApp(emp.whatsapp, waMsg) : urlRecibo ? `https://wa.me/?text=${encodeURIComponent(waMsg)}` : null,
    };
  });

  const resumen = calcs.length
    ? resumirNominaPeriodo(calcs, {
        tasaBcvPago: Number(periodo?.tasa_bcv_pago ?? 0),
        tasaBcvFecha: periodo?.tasa_bcv_fecha ? String(periodo.tasa_bcv_fecha) : null,
      })
    : null;

  return NextResponse.json({
    periodo,
    empresa: empresa ? { razon_social: empresa.razonSocial, rif: empresa.rif } : null,
    obra: obra?.nombre ?? null,
    recibos,
    resumen,
  });
}

export async function POST(req: Request) {
  const acceso = await requireAlgunPermisoWeb(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  let body: { periodo_id?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  const periodoId = String(body.periodo_id ?? '').trim();
  if (!periodoId) return NextResponse.json({ error: 'Falta periodo_id.' }, { status: 400 });
  const db = await dbDeRuta();
  const { data: per, error } = await db
    .from('ci_nomina_obra_periodos')
    .select('id, estado')
    .eq('id', periodoId)
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message, hint: 'Migración 428 pendiente.' }, { status: 503 });
  if (!per) return NextResponse.json({ error: 'Periodo no encontrado.' }, { status: 404 });
  const estado = String((per as { estado?: string }).estado ?? '');
  if (estado !== 'aprobado' && estado !== 'pagado') {
    return NextResponse.json({ error: 'Los recibos se generan a partir de un periodo aprobado.' }, { status: 409 });
  }
  try {
    const recibos = await generarRecibosDelPeriodo(db, periodoId);
    return NextResponse.json({ ok: true, recibos });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'No se generaron recibos.', hint: 'Migración 428 pendiente.' },
      { status: 503 },
    );
  }
}
