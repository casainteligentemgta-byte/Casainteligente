import { NextResponse } from 'next/server';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { actorPuedeRegistrarAsistencia } from '@/lib/rrhh/asistencia/permisoAsistencia';

export const dynamic = 'force-dynamic';

/** Obras/proyectos donde el usuario puede gestionar asistencia. */
export async function GET() {
  const sesion = await requireAlgunPermisoWebO503(['equipo.gestionar', 'procura.solicitar', 'almacen.despacho']);
  if (!sesion.ok) return sesion.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const { data, error } = await (admin.client as any)
    .from('ci_proyectos')
    .select('id,nombre,nombre_proyecto,estado')
    .order('created_at', { ascending: false })
    .limit(300);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const sitios = ((data ?? []) as Array<{ id: string; nombre?: string | null; nombre_proyecto?: string | null; estado?: string | null }>)
    .filter((p) => actorPuedeRegistrarAsistencia(sesion.actor, p.id))
    .map((p) => ({ proyecto_id: p.id, nombre: p.nombre || p.nombre_proyecto || 'Sin nombre', estado: p.estado ?? null }));
  return NextResponse.json({ sitios });
}
