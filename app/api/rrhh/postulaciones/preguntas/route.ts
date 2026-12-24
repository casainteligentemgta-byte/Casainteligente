import { NextResponse } from 'next/server';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { esFamiliaTest } from '@/lib/rrhh/postulaciones/cargosPostulacion';
import { validarPregunta } from '@/lib/rrhh/postulaciones/postulacionesLogica';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** GET ?familia=albanil — preguntas (incluye inactivas) de una familia, o todas. */
export async function GET(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const fam = (new URL(req.url).searchParams.get('familia') ?? '').trim();
  let q = admin.client
    .from('rrhh_test_preguntas')
    .select('id,familia,categoria,enunciado,opciones,correcta,orden,activa,updated_at')
    .order('familia')
    .order('orden')
    .limit(3000);
  if (fam) q = q.eq('familia', fam);
  const { data, error } = await q;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ preguntas: data ?? [] });
}

/** POST — crea una pregunta. */
export async function POST(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const v = validarPregunta(b, esFamiliaTest);
  if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
  const { data, error } = await admin.client.from('rrhh_test_preguntas').insert(v.valor as never).select('*').single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, pregunta: data });
}

/** PATCH { id, ...campos } — edita una pregunta (o solo activa/desactiva). */
export async function PATCH(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const id = String(b.id ?? '');
  if (!id) return NextResponse.json({ error: 'Falta la pregunta.' }, { status: 400 });
  let cambios: Record<string, unknown>;
  if (Object.keys(b).every((k) => k === 'id' || k === 'activa')) {
    cambios = { activa: b.activa !== false };
  } else {
    const v = validarPregunta(b, esFamiliaTest);
    if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
    cambios = v.valor;
  }
  const { error } = await admin.client
    .from('rrhh_test_preguntas')
    .update({ ...cambios, updated_at: new Date().toISOString() } as never)
    .eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

/** DELETE ?id= — borra una pregunta. Las postulaciones ya corregidas conservan su copia de las respuestas. */
export async function DELETE(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const id = (new URL(req.url).searchParams.get('id') ?? '').trim();
  if (!id) return NextResponse.json({ error: 'Falta la pregunta.' }, { status: 400 });
  const { error } = await admin.client.from('rrhh_test_preguntas').delete().eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
