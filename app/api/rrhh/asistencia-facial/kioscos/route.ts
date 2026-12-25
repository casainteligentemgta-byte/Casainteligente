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
    .from('rrhh_asistencia_kioscos')
    .select('id,nombre,token_pista,activo,created_at,ultimo_uso_at,revocado_at,obra_id')
    .eq('proyecto_id', s.sitio.proyecto_id)
    .order('created_at', { ascending: false });
  if (error) return respuestaErrorDb(error);
  return NextResponse.json({ sitio: s.sitio, kioscos: data ?? [] });
}

/** Crea un kiosco. El token se devuelve una sola vez (en la base solo queda su hash). */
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
  const token = generarToken();
  const { data, error } = await (admin.client as any)
    .from('rrhh_asistencia_kioscos')
    .insert({
      proyecto_id: s.sitio.proyecto_id,
      obra_id: s.sitio.obra_id,
      nombre: String(body.nombre ?? '').trim() || 'Kiosco',
      token_hash: hashToken(token),
      token_pista: pistaToken(token),
      creado_por: acc.userId ?? null,
    })
    .select('id,nombre')
    .maybeSingle();
  if (error) return respuestaErrorDb(error);
  return NextResponse.json({ kiosco: data, token, ruta: `/asistencia/kiosco/${token}` });
}

/** Activa, revoca, renombra o regenera el enlace de un kiosco. El enlace nuevo se devuelve una sola vez. */
export async function PATCH(req: Request) {
  const sesionPermiso = await requireAlgunPermisoWebO503(['equipo.gestionar', 'procura.solicitar', 'almacen.despacho']);
  if (!sesionPermiso.ok) return sesionPermiso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const id = String(body.id ?? '');
  if (!id) return NextResponse.json({ error: 'Falta id' }, { status: 400 });
  const { data: k } = await (admin.client as any).from('rrhh_asistencia_kioscos').select('id,proyecto_id').eq('id', id).maybeSingle();
  if (!k) return NextResponse.json({ error: 'Kiosco no encontrado' }, { status: 404 });
  const acc = await accesoRrhhObra((k as { proyecto_id: string }).proyecto_id);
  if (!acc.ok) return acc.response;
  const cambios: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (typeof body.nombre === 'string' && body.nombre.trim()) cambios.nombre = body.nombre.trim().slice(0, 80);
  if (typeof body.activo === 'boolean') {
    cambios.activo = body.activo;
    cambios.revocado_at = body.activo ? null : new Date().toISOString();
  }
  let token: string | null = null;
  if (body.regenerar === true) {
    token = generarToken();
    cambios.token_hash = hashToken(token);
    cambios.token_pista = pistaToken(token);
    cambios.activo = true;
    cambios.revocado_at = null;
  }
  const { error } = await (admin.client as any).from('rrhh_asistencia_kioscos').update(cambios).eq('id', id);
  if (error) return respuestaErrorDb(error);
  if (token) return NextResponse.json({ ok: true, token, ruta: `/asistencia/kiosco/${token}` });
  return NextResponse.json({ ok: true });
}
