import { NextResponse } from 'next/server';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { FAMILIAS_TEST, esFamiliaTest } from '@/lib/rrhh/postulaciones/cargosPostulacion';
import { validarPregunta } from '@/lib/rrhh/postulaciones/postulacionesLogica';
import { geminiGenerateText, getGeminiApiKey } from '@/lib/gemini/client';
import { GEMINI_MODEL } from '@/lib/recruitment/constants';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const HINT_439 = 'Falta aplicar la migración 439_rrhh_reclutamiento_obra_colores.sql en Supabase.';
const UUID = /^[0-9a-f-]{36}$/i;

type PreguntaBorrador = { categoria: 'tecnica' | 'seguridad' | 'actitud'; enunciado: string; opciones: string[]; correcta: number };

function limpiarPreguntas(v: unknown): PreguntaBorrador[] {
  const arr = Array.isArray(v) ? v : [];
  const out: PreguntaBorrador[] = [];
  for (const x of arr.slice(0, 15)) {
    const r = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
    const cat = String(r.categoria ?? 'tecnica');
    const opciones = Array.isArray(r.opciones) ? (r.opciones as unknown[]).map((o) => String(o ?? '').trim().slice(0, 300)).filter(Boolean).slice(0, 4) : [];
    const correcta = Number(r.correcta);
    const enunciado = String(r.enunciado ?? '').trim().slice(0, 600);
    if (enunciado.length < 5 || opciones.length < 2 || !Number.isInteger(correcta) || correcta < 0 || correcta >= opciones.length) continue;
    out.push({
      categoria: (['tecnica', 'seguridad', 'actitud'].includes(cat) ? cat : 'tecnica') as PreguntaBorrador['categoria'],
      enunciado,
      opciones,
      correcta,
    });
  }
  return out;
}

/** GET ?estado=borrador — borradores de test (IA) y si la IA está configurada. */
export async function GET(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const estado = (new URL(req.url).searchParams.get('estado') ?? '').trim();
  let q = admin.client.from('rrhh_test_borradores').select('*').order('created_at', { ascending: false }).limit(200);
  if (estado) q = q.eq('estado', estado);
  const { data, error } = await q;
  if (error) return NextResponse.json({ error: error.message, hint: HINT_439, ia_disponible: !!getGeminiApiKey(), borradores: [] }, { status: 200 });
  return NextResponse.json({ borradores: data ?? [], ia_disponible: !!getGeminiApiKey(), familias: FAMILIAS_TEST });
}

/**
 * POST { familia, entidad_id?, cantidad?, oficio? } — genera con IA un borrador de test del oficio.
 * El borrador NO se activa: RRHH lo revisa, lo edita y lo aprueba.
 */
export async function POST(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  if (!getGeminiApiKey()) {
    return NextResponse.json(
      { error: 'La generación con IA no está configurada: falta la variable GEMINI_API_KEY en Vercel.', ia_disponible: false },
      { status: 503 },
    );
  }
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const familia = String(b.familia ?? '').trim();
  if (!esFamiliaTest(familia)) return NextResponse.json({ error: 'Elige el oficio (familia del test).' }, { status: 400 });
  const entidadId = String(b.entidad_id ?? '').trim();
  if (entidadId && !UUID.test(entidadId)) return NextResponse.json({ error: 'Empresa inválida.' }, { status: 400 });
  const cantidad = Math.min(10, Math.max(8, Math.trunc(Number(b.cantidad) || 10)));
  const nombreFam = FAMILIAS_TEST.find((f) => f.familia === familia)?.nombre ?? familia;
  const oficio = String(b.oficio ?? '').trim().slice(0, 120) || nombreFam;

  const prompt = [
    'Eres especialista en selección de personal de construcción y servicios técnicos en Venezuela.',
    'Redacta un test de selección de ' + cantidad + ' preguntas de opción múltiple, en español, para el oficio: «' + oficio + '».',
    'Requisitos:',
    '- Mínimo de preguntas pero útil: cubre conocimientos técnicos básicos del oficio, seguridad laboral y actitud/responsabilidad.',
    '- Aproximadamente 60 % técnicas, 25 % seguridad, 15 % actitud.',
    '- Cada pregunta con exactamente 4 opciones y una sola correcta; distractores plausibles.',
    '- Lenguaje sencillo, frases cortas, apto para lectura en el teléfono.',
    '- Sin preguntas sobre datos personales, religión, política ni salud.',
    'Devuelve SOLO un JSON con esta forma: {"preguntas":[{"categoria":"tecnica|seguridad|actitud","enunciado":"...","opciones":["...","...","...","..."],"correcta":0}]}',
    'donde "correcta" es el índice (0 a 3) de la opción correcta.',
  ].join('\n');

  let texto = '';
  try {
    texto = await geminiGenerateText({ model: GEMINI_MODEL, prompt, temperature: 0.4, responseMimeType: 'application/json', maxOutputTokens: 6000 });
  } catch (e) {
    return NextResponse.json({ error: 'La IA no pudo generar el test: ' + (e instanceof Error ? e.message : 'error') }, { status: 502 });
  }
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(texto.replace(/^```(json)?/i, '').replace(/```$/, '').trim());
  } catch {
    const m = texto.match(/\{[\s\S]*\}/);
    if (m) {
      try { parsed = JSON.parse(m[0]); } catch { parsed = null; }
    }
  }
  const preguntas = limpiarPreguntas((parsed as { preguntas?: unknown } | null)?.preguntas ?? parsed);
  if (preguntas.length < 4) return NextResponse.json({ error: 'La IA devolvió un test incompleto. Intenta de nuevo.' }, { status: 502 });

  const { data, error } = await admin.client
    .from('rrhh_test_borradores')
    .insert({
      familia,
      oficio,
      entidad_id: entidadId || null,
      preguntas,
      estado: 'borrador',
      modelo: GEMINI_MODEL,
      created_by: (acceso as { userId?: string | null }).userId ?? null,
    } as never)
    .select('*')
    .single();
  if (error || !data) return NextResponse.json({ error: error?.message ?? 'No se pudo guardar el borrador.', hint: HINT_439 }, { status: 500 });
  return NextResponse.json({ ok: true, borrador: data });
}

/**
 * PATCH { id, preguntas?, accion: 'guardar' | 'aprobar' | 'descartar', reemplazar?: boolean }
 * Aprobar copia las preguntas al banco (de la empresa si el borrador tiene entidad; si no, al global).
 * reemplazar=true desactiva antes las preguntas activas de esa familia en ese banco.
 */
export async function PATCH(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const db = admin.client;
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const id = String(b.id ?? '');
  if (!UUID.test(id)) return NextResponse.json({ error: 'Falta el borrador.' }, { status: 400 });
  const { data: borr } = await db.from('rrhh_test_borradores').select('*').eq('id', id).maybeSingle();
  if (!borr) return NextResponse.json({ error: 'Borrador no encontrado.' }, { status: 404 });
  const bo = borr as { familia: string; entidad_id: string | null; preguntas: unknown; estado: string };
  const actorId = (acceso as { userId?: string | null }).userId ?? null;
  const ahora = new Date().toISOString();
  const accion = String(b.accion ?? 'guardar');

  let preguntas = limpiarPreguntas(bo.preguntas);
  if (Array.isArray(b.preguntas)) {
    preguntas = limpiarPreguntas(b.preguntas);
    if (!preguntas.length) return NextResponse.json({ error: 'El borrador debe tener al menos una pregunta válida.' }, { status: 400 });
  }

  if (accion === 'descartar') {
    const { error } = await db.from('rrhh_test_borradores').update({ estado: 'descartado', revisado_por: actorId, revisado_at: ahora, updated_at: ahora } as never).eq('id', id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }
  if (accion !== 'aprobar') {
    const { error } = await db.from('rrhh_test_borradores').update({ preguntas, updated_at: ahora } as never).eq('id', id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, preguntas });
  }
  if (bo.estado === 'aprobado') return NextResponse.json({ error: 'Este borrador ya fue aprobado.' }, { status: 409 });

  const tabla = bo.entidad_id ? 'rrhh_test_preguntas_entidad' : 'rrhh_test_preguntas';
  const filas: Array<Record<string, unknown>> = [];
  for (let i = 0; i < preguntas.length; i++) {
    const v = validarPregunta({ ...preguntas[i], familia: bo.familia, orden: i + 1, activa: true }, esFamiliaTest);
    if (!v.ok) return NextResponse.json({ error: 'Pregunta ' + (i + 1) + ': ' + v.error }, { status: 400 });
    filas.push({ ...v.valor, ...(bo.entidad_id ? { entidad_id: bo.entidad_id } : {}) });
  }
  if (b.reemplazar === true) {
    let u = db.from(tabla).update({ activa: false } as never).eq('familia', bo.familia).eq('activa', true);
    if (bo.entidad_id) u = u.eq('entidad_id', bo.entidad_id);
    await u;
  }
  const { error: errIns } = await db.from(tabla).insert(filas as never);
  if (errIns) return NextResponse.json({ error: errIns.message }, { status: 500 });
  const { error } = await db
    .from('rrhh_test_borradores')
    .update({ preguntas, estado: 'aprobado', revisado_por: actorId, revisado_at: ahora, updated_at: ahora } as never)
    .eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, banco: bo.entidad_id ? 'empresa' : 'global', preguntas: filas.length });
}
