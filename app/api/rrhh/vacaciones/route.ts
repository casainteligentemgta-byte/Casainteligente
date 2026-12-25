import { NextResponse } from 'next/server';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { listarVacaciones } from '@/lib/nomina/prestacionesVacaciones';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const fecha = (new URL(req.url).searchParams.get('fecha') || new Date().toISOString().slice(0, 10)).slice(0, 10);
  try {
    return NextResponse.json({ fecha, filas: await listarVacaciones(admin.client, fecha) });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Error' }, { status: 500 });
  }
}

/** POST { empleado_id, estado: programado|pagado, dias, fecha_desde?, fecha_hasta?, notas? } */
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
  const dias = Number(String(b.dias ?? '').replace(',', '.'));
  const estado = b.estado === 'pagado' ? 'pagado' : 'programado';
  if (!b.empleado_id || !(dias > 0)) return NextResponse.json({ error: 'Indica el trabajador y los días.' }, { status: 400 });
  const { error } = await admin.client.from('rrhh_vacaciones_movimientos').insert({
    empleado_id: String(b.empleado_id),
    estado,
    dias,
    fecha_desde: b.fecha_desde ? String(b.fecha_desde).slice(0, 10) : null,
    fecha_hasta: b.fecha_hasta ? String(b.fecha_hasta).slice(0, 10) : null,
    notas: b.notas ? String(b.notas).slice(0, 500) : null,
  } as never);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
