import { NextResponse } from 'next/server';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { accesoRrhhObra, respuestaErrorDb } from '@/lib/rrhh/asistenciaFacial/server';

export const dynamic = 'force-dynamic';

/** Revisión de RRHH: aprobar/rechazar marcación por PIN, corregir tipo, anular. */
export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const sesionPermiso = await requireAlgunPermisoWebO503(['equipo.gestionar', 'procura.solicitar', 'almacen.despacho']);
  if (!sesionPermiso.ok) return sesionPermiso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const db = (admin.client as any);
  const { data: m, error: e0 } = await db
    .from('rrhh_asistencia_marcajes')
    .select('id,proyecto_id,tipo,revision_estado,anulado,empleado_id')
    .eq('id', params.id)
    .maybeSingle();
  if (e0) return respuestaErrorDb(e0);
  if (!m) return NextResponse.json({ error: 'Marcación no encontrada' }, { status: 404 });
  const mk = m as { proyecto_id: string };
  const acc = await accesoRrhhObra(mk.proyecto_id);
  if (!acc.ok) return acc.response;

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const cambios: Record<string, unknown> = {};
  if (body.revision === 'aprobado' || body.revision === 'rechazado') {
    cambios.revision_estado = body.revision;
    cambios.revisado_por = acc.userId ?? null;
    cambios.revisado_at = new Date().toISOString();
  }
  if (body.tipo === 'entrada' || body.tipo === 'salida') cambios.tipo = body.tipo;
  if (typeof body.anulado === 'boolean') cambios.anulado = body.anulado;
  if (body.empleado_id && typeof body.empleado_id === 'string') cambios.empleado_id = body.empleado_id;
  if (!Object.keys(cambios).length) return NextResponse.json({ error: 'Nada que cambiar' }, { status: 400 });
  const { error } = await db.from('rrhh_asistencia_marcajes').update(cambios).eq('id', params.id);
  if (error) return respuestaErrorDb(error);
  return NextResponse.json({ ok: true });
}
