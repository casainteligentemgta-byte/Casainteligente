import { NextResponse } from 'next/server';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { CONCEPTOS_NOMINA_SISTEMA, validarConceptoPropio } from '@/lib/nomina/conceptosNomina';

export const dynamic = 'force-dynamic';

/** GET ?entidad_id= — conceptos del sistema y conceptos propios. */
export async function GET(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const entidadId = new URL(req.url).searchParams.get('entidad_id');
  let q = admin.client.from('rrhh_conceptos_nomina').select('*').order('codigo');
  if (entidadId) q = q.or(`entidad_id.eq.${entidadId},entidad_id.is.null`);
  const { data, error } = await q;
  const { data: ents } = await admin.client.from('ci_entidades').select('id, nombre').order('nombre');
  return NextResponse.json({
    sistema: CONCEPTOS_NOMINA_SISTEMA,
    propios: data ?? [],
    entidades: ents ?? [],
    migracion_pendiente: Boolean(error && /rrhh_conceptos_nomina/i.test(error.message)),
  });
}

/** POST { entidad_id?, codigo, nombre, tipo, salarial } — crea o actualiza un concepto propio. */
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
  const v = validarConceptoPropio(b);
  if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
  const entidadId = b.entidad_id ? String(b.entidad_id) : null;
  const monto = Number(String(b.monto ?? 0).replace(',', '.'));
  const fila = {
    ...v.fila,
    entidad_id: entidadId,
    modo_monto: b.modo_monto === 'por_dia' ? 'por_dia' : 'fijo',
    monto: Number.isFinite(monto) && monto >= 0 ? monto : 0,
    moneda: b.moneda === 'USD' ? 'USD' : 'VES',
    updated_at: new Date().toISOString(),
  };
  let existe = admin.client.from('rrhh_conceptos_nomina').select('id').eq('codigo', String(v.fila.codigo));
  existe = entidadId ? existe.eq('entidad_id', entidadId) : existe.is('entidad_id', null);
  const { data: prev } = await existe.maybeSingle();
  const { error } = prev
    ? await admin.client.from('rrhh_conceptos_nomina').update(fila as never).eq('id', String((prev as { id: string }).id))
    : await admin.client.from('rrhh_conceptos_nomina').insert(fila as never);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
