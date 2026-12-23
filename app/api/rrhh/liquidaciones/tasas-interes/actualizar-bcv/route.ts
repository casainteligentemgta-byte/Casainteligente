import { NextResponse } from 'next/server';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { sincronizarTasasInteresBcv } from '@/lib/nomina/bcvPrestacionesTasasSync';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * POST — botón «Actualizar desde BCV» en RRHH → Liquidaciones → Configuración.
 * Descarga la tabla oficial del BCV y la guarda (meses faltantes, incluido el histórico).
 * Body opcional: { sobrescribir_manuales?: boolean }.
 */
export async function POST(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;

  let sobrescribir = false;
  try {
    const b = (await req.json()) as { sobrescribir_manuales?: unknown } | null;
    sobrescribir = b?.sobrescribir_manuales === true;
  } catch {
    // sin body
  }

  try {
    const r = await sincronizarTasasInteresBcv(admin.client, { sobrescribirManuales: sobrescribir });
    return NextResponse.json(r);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'No se pudo leer el BCV';
    console.error('[tasas-interes actualizar-bcv]', err);
    return NextResponse.json(
      { ok: false, error: `No se pudo actualizar desde el BCV: ${msg}. Puede cargar la tasa a mano.` },
      { status: 502 },
    );
  }
}
