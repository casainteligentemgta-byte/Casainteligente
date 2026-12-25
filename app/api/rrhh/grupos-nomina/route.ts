import { NextResponse } from 'next/server';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';

export const dynamic = 'force-dynamic';

/** GET — grupos de nómina (frecuencia, moneda, cuenta de nómina por pagar). */
export async function GET() {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const { data, error } = await admin.client.from('rrhh_grupos_nomina').select('*').order('nombre');
  const { data: ents } = await admin.client.from('ci_entidades').select('id, nombre').order('nombre');
  return NextResponse.json({
    grupos: data ?? [],
    entidades: ents ?? [],
    migracion_pendiente: Boolean(error && /rrhh_grupos_nomina/i.test(error.message)),
  });
}

/** POST { id?, entidad_id?, nombre, frecuencia, moneda, cuenta_nomina_por_pagar, activo? } */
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
  const nombre = String(b.nombre ?? '').trim();
  const frecuencia = String(b.frecuencia ?? 'semanal');
  const moneda = String(b.moneda ?? 'VES');
  if (!nombre) return NextResponse.json({ error: 'Indica el nombre del grupo.' }, { status: 400 });
  if (!['semanal', 'quincenal', 'mensual'].includes(frecuencia)) return NextResponse.json({ error: 'Frecuencia inválida.' }, { status: 400 });
  if (!['VES', 'USD'].includes(moneda)) return NextResponse.json({ error: 'Moneda inválida.' }, { status: 400 });
  const fila = {
    entidad_id: b.entidad_id ? String(b.entidad_id) : null,
    nombre: nombre.slice(0, 120),
    frecuencia,
    moneda,
    cuenta_nomina_por_pagar: String(b.cuenta_nomina_por_pagar ?? '2.4.01').trim().slice(0, 30) || '2.4.01',
    activo: b.activo !== false,
    updated_at: new Date().toISOString(),
  };
  const { error } = b.id
    ? await admin.client.from('rrhh_grupos_nomina').update(fila as never).eq('id', String(b.id))
    : await admin.client.from('rrhh_grupos_nomina').insert(fila as never);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

/** PUT { grupo_id, empleado_ids: string[] } — trabajadores del grupo. */
export async function PUT(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  let b: { grupo_id?: string; empleado_ids?: string[] };
  try {
    b = (await req.json()) as typeof b;
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  const grupoId = String(b.grupo_id ?? '');
  if (!grupoId) return NextResponse.json({ error: 'Falta el grupo.' }, { status: 400 });
  const ids = Array.from(new Set((b.empleado_ids ?? []).map(String).filter(Boolean)));
  await admin.client.from('rrhh_grupo_nomina_trabajadores').delete().eq('grupo_id', grupoId);
  if (ids.length) {
    const { error } = await admin.client.from('rrhh_grupo_nomina_trabajadores').insert(ids.map((empleado_id) => ({ grupo_id: grupoId, empleado_id })) as never);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true, trabajadores: ids.length });
}
