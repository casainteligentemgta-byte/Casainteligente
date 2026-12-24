import { randomBytes } from 'crypto';
import { NextResponse } from 'next/server';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { CARGOS_POSTULACION, FAMILIAS_TEST, cargoPostulacionPorCodigo } from '@/lib/rrhh/postulaciones/cargosPostulacion';
import { basePublica, esErrorMigracion435, HINT_MIGRACION_435, type EnlaceRow } from '@/lib/rrhh/postulaciones/postulacionesServer';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

function conUrl(e: EnlaceRow, base: string) {
  const c = cargoPostulacionPorCodigo(e.cargo_codigo);
  return { ...e, url: `${base}/postulacion/${e.token}`, cargo_nombre: c?.nombre ?? null };
}

/** GET — enlaces, postulaciones (resumen), conteo de preguntas por familia y catálogo de cargos. */
export async function GET(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const db = admin.client;
  const base = basePublica(req);

  const [enl, pos, preg] = await Promise.all([
    db.from('rrhh_postulacion_enlaces').select('*').order('created_at', { ascending: true }),
    db
      .from('rrhh_postulaciones')
      .select('id,cedula,nombre_completo,telefono,email,cargo_codigo,cargo_nombre,familia,puntaje,puntaje_max,porcentaje,estado,empleado_id,empleado_existente_id,created_at')
      .order('created_at', { ascending: false })
      .limit(1000),
    db.from('rrhh_test_preguntas').select('familia,activa').limit(5000),
  ]);
  const err = enl.error ?? pos.error ?? preg.error;
  if (err) {
    return NextResponse.json(
      { error: err.message, hint: esErrorMigracion435(err.message) ? HINT_MIGRACION_435 : undefined },
      { status: 500 },
    );
  }
  const conteo: Record<string, { activas: number; total: number }> = {};
  for (const f of FAMILIAS_TEST) conteo[f.familia] = { activas: 0, total: 0 };
  for (const p of (preg.data ?? []) as Array<{ familia: string; activa: boolean }>) {
    conteo[p.familia] ??= { activas: 0, total: 0 };
    conteo[p.familia].total++;
    if (p.activa) conteo[p.familia].activas++;
  }
  return NextResponse.json({
    enlaces: ((enl.data ?? []) as EnlaceRow[]).map((e) => conUrl(e, base)),
    postulaciones: pos.data ?? [],
    preguntas_por_familia: conteo,
    familias: FAMILIAS_TEST,
    cargos: CARGOS_POSTULACION.map((c) => ({ codigo: c.codigo, nombre: c.nombre, grupo: c.grupo, familia: c.familia })),
  });
}

/** POST { tipo: 'general' | 'cargo', cargo_codigo?, etiqueta? } — crea un enlace nuevo. */
export async function POST(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  let b: { tipo?: string; cargo_codigo?: string; etiqueta?: string };
  try {
    b = await req.json();
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  const tipo = b.tipo === 'cargo' ? 'cargo' : 'general';
  const cargo = tipo === 'cargo' ? cargoPostulacionPorCodigo(b.cargo_codigo) : null;
  if (tipo === 'cargo' && !cargo) return NextResponse.json({ error: 'Elige un cargo válido para el enlace.' }, { status: 400 });
  const token = randomBytes(18).toString('base64url');
  const { data, error } = await admin.client
    .from('rrhh_postulacion_enlaces')
    .insert({
      token,
      tipo,
      cargo_codigo: cargo?.codigo ?? null,
      etiqueta: String(b.etiqueta ?? '').trim().slice(0, 120) || (cargo ? `Cargo ${cargo.codigo} ${cargo.nombre}` : 'Enlace general'),
      created_by: (acceso as { userId?: string | null }).userId ?? null,
    } as never)
    .select('*')
    .single();
  if (error || !data) return NextResponse.json({ error: error?.message ?? 'No se pudo crear el enlace.' }, { status: 500 });
  return NextResponse.json({ ok: true, enlace: conUrl(data as EnlaceRow, basePublica(req)) });
}

/** PATCH { id, activo } — activa o desactiva un enlace. */
export async function PATCH(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  let b: { id?: string; activo?: boolean };
  try {
    b = await req.json();
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  if (!b.id) return NextResponse.json({ error: 'Falta el enlace.' }, { status: 400 });
  const { error } = await admin.client
    .from('rrhh_postulacion_enlaces')
    .update({ activo: Boolean(b.activo), updated_at: new Date().toISOString() } as never)
    .eq('id', b.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
