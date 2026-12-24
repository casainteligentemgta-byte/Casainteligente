import { NextResponse } from 'next/server';
import { requireAlgunPermisoWeb } from '@/lib/auth/requirePermisoRoute';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { historialNominaOficina } from '@/lib/nomina/nominaOficinaGuardar';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** GET ?entidad_id=... → nóminas de oficina guardadas (más recientes primero). */
export async function GET(req: Request) {
  const acceso = await requireAlgunPermisoWeb(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  try {
    const entidadId = new URL(req.url).searchParams.get('entidad_id');
    const periodos = await historialNominaOficina(admin.client, { entidadId });
    return NextResponse.json({ periodos }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'No se pudo leer el histórico.' }, { status: 400 });
  }
}
