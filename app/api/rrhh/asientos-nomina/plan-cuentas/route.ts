import { NextResponse } from 'next/server';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { cargarPlanCuentas } from '@/lib/nomina/asientoNominaServer';
import { esClaveCuenta } from '@/lib/nomina/asientoNomina';

export const dynamic = 'force-dynamic';

/** GET ?entidad_id= — plan de cuentas de nómina de la entidad (con valores por defecto). */
export async function GET(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const entidadId = new URL(req.url).searchParams.get('entidad_id');
  const plan = await cargarPlanCuentas(admin.client, entidadId);
  return NextResponse.json({ plan });
}

/** PUT { entidad_id, cuentas: [{ clave, codigo, nombre }] } */
export async function PUT(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  let b: { entidad_id?: string; cuentas?: Array<{ clave?: unknown; codigo?: unknown; nombre?: unknown }> };
  try {
    b = (await req.json()) as typeof b;
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  const entidadId = String(b.entidad_id ?? '').trim();
  if (!entidadId) return NextResponse.json({ error: 'Falta la entidad.' }, { status: 400 });
  const filas = (b.cuentas ?? [])
    .filter((c) => esClaveCuenta(c.clave))
    .map((c) => ({
      entidad_id: entidadId,
      clave: String(c.clave),
      codigo: String(c.codigo ?? '').trim().slice(0, 30),
      nombre: String(c.nombre ?? '').trim().slice(0, 160),
      updated_at: new Date().toISOString(),
    }))
    .filter((c) => c.codigo && c.nombre);
  if (filas.length) {
    const { error } = await admin.client.from('rrhh_plan_cuentas_nomina').upsert(filas as never, { onConflict: 'entidad_id,clave' });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true, plan: await cargarPlanCuentas(admin.client, entidadId) });
}
