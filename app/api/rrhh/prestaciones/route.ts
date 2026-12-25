import { NextResponse } from 'next/server';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { listarPrestaciones, registrarAnticipoPrestaciones } from '@/lib/nomina/prestacionesVacaciones';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const fecha = (new URL(req.url).searchParams.get('fecha') || new Date().toISOString().slice(0, 10)).slice(0, 10);
  try {
    const filas = await listarPrestaciones(admin.client, fecha);
    return NextResponse.json({ fecha, filas });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Error' }, { status: 500 });
  }
}

/** POST { empleado_id, fecha, monto_usd, motivo? } — anticipo de hasta el 75 %, con asiento. */
export async function POST(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  let b: Record<string, unknown>;
  try {
    b = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  const fecha = String(b.fecha ?? new Date().toISOString().slice(0, 10)).slice(0, 10);
  try {
    const r = await registrarAnticipoPrestaciones(admin.client, {
      empleadoId: String(b.empleado_id ?? ''),
      fecha,
      montoUsd: Number(String(b.monto_usd ?? '').replace(',', '.')),
      motivo: b.motivo ? String(b.motivo) : null,
    });
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'No se pudo registrar el anticipo.' }, { status: 400 });
  }
}
