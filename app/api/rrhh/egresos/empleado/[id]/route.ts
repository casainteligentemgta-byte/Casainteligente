import { NextResponse } from 'next/server';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';

export const dynamic = 'force-dynamic';
type Ctx = { params: { id: string } };

/** GET — egreso activo del trabajador (para la ficha). */
export async function GET(_req: Request, ctx: Ctx) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const { data, error } = await admin.client
    .from('rrhh_egresos')
    .select('id, fecha_egreso, motivo, estado, liquidacion_id')
    .eq('empleado_id', ctx.params.id)
    .neq('estado', 'anulado')
    .order('created_at', { ascending: false })
    .limit(1);
  if (error) return NextResponse.json({ egreso: null, disponible: false });
  return NextResponse.json({ egreso: ((data ?? []) as unknown[])[0] ?? null, disponible: true });
}
