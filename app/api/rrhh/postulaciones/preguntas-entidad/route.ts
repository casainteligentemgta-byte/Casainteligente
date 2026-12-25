import { NextResponse } from 'next/server';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { esFamiliaTest } from '@/lib/rrhh/postulaciones/cargosPostulacion';
import { validarPregunta } from '@/lib/rrhh/postulaciones/postulacionesLogica';
import { HINT_MIGRACION_438 } from '@/lib/rrhh/postulaciones/postulacionesServer';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const UUID = /^[0-9a-f-]{36}$/i;
const SEL = 'id,familia,categoria,enunciado,opciones,correcta,orden,activa,updated_at';

function hint(msg: string) {
  return /rrhh_test_preguntas_entidad|schema cache|does not exist/i.test(msg) ? HINT_MIGRACION_438 : undefined;
}

/**
 * Banco de preguntas propio de una entidad.
 * GET ?entidad_id=&familia=  → preguntas propias (incluye inactivas). Si no hay ninguna activa en la familia,
 *                              el test usa el banco global.
 */
export async function GET(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const q = new URL(req.url).searchParams;
  const entidadId = (q.get('entidad_id') ?? '').trim();
  const fam = (q.get('familia') ?? '').trim();
  if (!UUID.test(entidadId)) return NextResponse.json({ error: 'Elige la empresa.' }, { status: 400 });
  let query = admin.client.from('rrhh_test_preguntas_entidad').select(SEL).eq('entidad_id', entidadId).order('familia').order('orden').limit(3000);
  if (fam) query = query.eq('familia', fam);
  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message, hint: hint(error.message) }, { status: 500 });
  return NextResponse.json({ preguntas: data ?? [] });
}

/** POST { entidad_id, ...pregunta } — crea una pregunta propia. POST { entidad_id, familia, copiar_global: true } copia el banco global de esa familia. */
export async function POST(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const entidadId = String(b.entidad_id ?? '').trim();
  if (!UUID.test(entidadId)) return NextResponse.json({ error: 'Elige la empresa.' }, { status: 400 });
  const db = admin.client;
  if (b.copiar_global === true) {
    const fam = String(b.familia ?? '').trim();
    if (!esFamiliaTest(fam)) return NextResponse.json({ error: 'Familia de cargo inválida.' }, { status: 400 });
    const { count } = await db.from('rrhh_test_preguntas_entidad').select('id', { count: 'exact', head: true }).eq('entidad_id', entidadId).eq('familia', fam);
    if ((count ?? 0) > 0) return NextResponse.json({ error: 'Esta empresa ya tiene preguntas propias en esta familia.' }, { status: 409 });
    const { data: glob } = await db.from('rrhh_test_preguntas').select('familia,categoria,enunciado,opciones,correcta,orden,activa').eq('familia', fam).order('orden').limit(60);
    const filas = ((glob ?? []) as Array<Record<string, unknown>>).map((g) => ({ ...g, entidad_id: entidadId }));
    if (!filas.length) return NextResponse.json({ error: 'El banco global no tiene preguntas en esta familia.' }, { status: 400 });
    const { error } = await db.from('rrhh_test_preguntas_entidad').insert(filas as never);
    if (error) return NextResponse.json({ error: error.message, hint: hint(error.message) }, { status: 500 });
    return NextResponse.json({ ok: true, copiadas: filas.length });
  }
  const v = validarPregunta(b, esFamiliaTest);
  if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
  const { data, error } = await db.from('rrhh_test_preguntas_entidad').insert({ ...v.valor, entidad_id: entidadId } as never).select(SEL).single();
  if (error) return NextResponse.json({ error: error.message, hint: hint(error.message) }, { status: 500 });
  return NextResponse.json({ ok: true, pregunta: data });
}

/** PATCH { id, entidad_id, ...campos } — edita una pregunta propia. */
export async function PATCH(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const id = String(b.id ?? '');
  const entidadId = String(b.entidad_id ?? '').trim();
  if (!id || !UUID.test(entidadId)) return NextResponse.json({ error: 'Falta la pregunta o la empresa.' }, { status: 400 });
  let cambios: Record<string, unknown>;
  if (Object.keys(b).every((k) => k === 'id' || k === 'activa' || k === 'entidad_id')) {
    cambios = { activa: b.activa !== false };
  } else {
    const v = validarPregunta(b, esFamiliaTest);
    if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
    cambios = v.valor;
  }
  const { error } = await admin.client
    .from('rrhh_test_preguntas_entidad')
    .update({ ...cambios, updated_at: new Date().toISOString() } as never)
    .eq('id', id)
    .eq('entidad_id', entidadId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

/** DELETE ?id=&entidad_id=  borra una pregunta propia. DELETE ?familia=&entidad_id=&todas=1 borra las propias de la familia (vuelve al banco global). */
export async function DELETE(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const q = new URL(req.url).searchParams;
  const entidadId = (q.get('entidad_id') ?? '').trim();
  if (!UUID.test(entidadId)) return NextResponse.json({ error: 'Elige la empresa.' }, { status: 400 });
  if (q.get('todas') === '1') {
    const fam = (q.get('familia') ?? '').trim();
    if (!esFamiliaTest(fam)) return NextResponse.json({ error: 'Familia de cargo inválida.' }, { status: 400 });
    const { error } = await admin.client.from('rrhh_test_preguntas_entidad').delete().eq('entidad_id', entidadId).eq('familia', fam);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }
  const id = (q.get('id') ?? '').trim();
  if (!id) return NextResponse.json({ error: 'Falta la pregunta.' }, { status: 400 });
  const { error } = await admin.client.from('rrhh_test_preguntas_entidad').delete().eq('id', id).eq('entidad_id', entidadId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
