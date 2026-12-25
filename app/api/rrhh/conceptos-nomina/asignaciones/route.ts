import { NextResponse } from 'next/server';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';

export const dynamic = 'force-dynamic';

/** GET — asignaciones de conceptos propios y lista de trabajadores. */
export async function GET() {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const { data, error } = await admin.client
    .from('rrhh_concepto_asignaciones')
    .select('id, concepto_id, empleado_id, cantidad, monto, activo')
    .order('created_at', { ascending: false });
  const { data: conceptos } = await admin.client.from('rrhh_conceptos_nomina').select('id, codigo, nombre, tipo').order('codigo');
  const { data: empleados } = await admin.client.from('ci_empleados').select('id, nombre_completo, cedula').order('nombre_completo').limit(3000);
  return NextResponse.json({
    asignaciones: data ?? [],
    conceptos: conceptos ?? [],
    trabajadores: empleados ?? [],
    migracion_pendiente: Boolean(error && /rrhh_concepto_asignaciones/i.test(error.message)),
  });
}

/** POST { concepto_id, empleado_id, cantidad?, monto?, activo? } */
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
  const conceptoId = String(b.concepto_id ?? '');
  const empleadoId = String(b.empleado_id ?? '');
  if (!conceptoId || !empleadoId) return NextResponse.json({ error: 'Falta el concepto o el trabajador.' }, { status: 400 });
  const num = (v: unknown) => {
    if (v == null || v === '') return null;
    const n = Number(String(v).replace(',', '.'));
    return Number.isFinite(n) ? n : null;
  };
  const fila = {
    concepto_id: conceptoId,
    empleado_id: empleadoId,
    cantidad: num(b.cantidad),
    monto: num(b.monto),
    activo: b.activo !== false,
    updated_at: new Date().toISOString(),
  };
  const { error } = await admin.client.from('rrhh_concepto_asignaciones').upsert(fila as never, { onConflict: 'concepto_id,empleado_id' });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
