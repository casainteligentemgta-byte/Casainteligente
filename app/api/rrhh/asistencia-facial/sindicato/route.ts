import { NextResponse } from 'next/server';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { accesoRrhhObra, resolverSitio, respuestaErrorDb } from '@/lib/rrhh/asistenciaFacial/server';
import { generarToken, hashToken, pistaToken } from '@/lib/rrhh/asistenciaFacial/tokens';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const sesionPermiso = await requireAlgunPermisoWebO503(['equipo.gestionar', 'procura.solicitar', 'almacen.despacho']);
  if (!sesionPermiso.ok) return sesionPermiso.response;
  const url = new URL(req.url);
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const s = await resolverSitio((admin.client as any), {
    obraId: url.searchParams.get('obra_id'),
    proyectoId: url.searchParams.get('proyecto_id'),
  });
  if (!s.sitio) return NextResponse.json({ error: s.error ?? 'Sitio no válido' }, { status: 400 });
  const acc = await accesoRrhhObra(s.sitio.proyecto_id);
  if (!acc.ok) return acc.response;
  const { data, error } = await (admin.client as any)
    .from('rrhh_sindicato_enlaces')
    .select('id,etiqueta,token_pista,activo,expira_at,created_at,revocado_at,ultimo_acceso_at,accesos')
    .eq('proyecto_id', s.sitio.proyecto_id)
    .order('created_at', { ascending: false });
  if (error) return respuestaErrorDb(error);
  const ids = ((data ?? []) as Array<{ id: string }>).map((e) => e.id);
  const logs = ids.length
    ? await (admin.client as any)
        .from('rrhh_sindicato_accesos')
        .select('id,enlace_id,accedido_at,ip,user_agent,semana,resultado')
        .in('enlace_id', ids)
        .order('accedido_at', { ascending: false })
        .limit(100)
    : { data: [] };
  return NextResponse.json({ sitio: s.sitio, enlaces: data ?? [], accesos: logs.data ?? [] });
}

export async function POST(req: Request) {
  const sesionPermiso = await requireAlgunPermisoWebO503(['equipo.gestionar', 'procura.solicitar', 'almacen.despacho']);
  if (!sesionPermiso.ok) return sesionPermiso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const s = await resolverSitio((admin.client as any), {
    obraId: body.obra_id ? String(body.obra_id) : null,
    proyectoId: body.proyecto_id ? String(body.proyecto_id) : null,
  });
  if (!s.sitio) return NextResponse.json({ error: s.error ?? 'Sitio no válido' }, { status: 400 });
  const acc = await accesoRrhhObra(s.sitio.proyecto_id);
  if (!acc.ok) return acc.response;
  let expira: string | null = null;
  if (body.expira_at) {
    const d = new Date(String(body.expira_at));
    if (Number.isNaN(d.getTime())) return NextResponse.json({ error: 'Fecha de vencimiento inválida' }, { status: 400 });
    expira = d.toISOString();
  }
  const token = generarToken();
  const { data, error } = await (admin.client as any)
    .from('rrhh_sindicato_enlaces')
    .insert({
      proyecto_id: s.sitio.proyecto_id,
      obra_id: s.sitio.obra_id,
      etiqueta: body.etiqueta ? String(body.etiqueta).slice(0, 120) : null,
      token_hash: hashToken(token),
      token_pista: pistaToken(token),
      expira_at: expira,
      creado_por: acc.userId ?? null,
    })
    .select('id')
    .maybeSingle();
  if (error) return respuestaErrorDb(error);
  return NextResponse.json({ enlace: data, token, ruta: `/sindicato/${token}` });
}

/** Revoca un enlace. */
export async function PATCH(req: Request) {
  const sesionPermiso = await requireAlgunPermisoWebO503(['equipo.gestionar', 'procura.solicitar', 'almacen.despacho']);
  if (!sesionPermiso.ok) return sesionPermiso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const id = String(body.id ?? '');
  const { data: e } = await (admin.client as any).from('rrhh_sindicato_enlaces').select('proyecto_id').eq('id', id).maybeSingle();
  if (!e) return NextResponse.json({ error: 'Enlace no encontrado' }, { status: 404 });
  const acc = await accesoRrhhObra((e as { proyecto_id: string }).proyecto_id);
  if (!acc.ok) return acc.response;
  const { error } = await (admin.client as any)
    .from('rrhh_sindicato_enlaces')
    .update({ activo: false, revocado_at: new Date().toISOString() })
    .eq('id', id);
  if (error) return respuestaErrorDb(error);
  return NextResponse.json({ ok: true });
}
