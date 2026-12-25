import { NextResponse } from 'next/server';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { respuestaErrorDb } from '@/lib/rrhh/asistenciaFacial/server';
import {
  cargarFeriadosLaborales,
  esFuenteFeriados,
  feriadosComoLista,
} from '@/lib/rrhh/feriadosLaborales';

export const dynamic = 'force-dynamic';

async function rrhh() {
  return requireAlgunPermisoWebO503(['equipo.gestionar']);
}

/**
 * GET sin parámetros: feriados LOTTT cargados en rrhh_feriados.
 * GET ?entidad_id=…: fuente configurada de la entidad, su lista propia y la lista que se aplica.
 */
export async function GET(req: Request) {
  const s = await rrhh();
  if (!s.ok) return s.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const db = admin.client as any;
  const { data, error } = await db.from('rrhh_feriados').select('fecha,nombre,ambito,activo').order('fecha');
  if (error) return respuestaErrorDb(error);
  const entidadId = new URL(req.url).searchParams.get('entidad_id');
  if (!entidadId) return NextResponse.json({ feriados: data ?? [] });
  const pol = await cargarFeriadosLaborales(db, { entidadId });
  const propia = await db
    .from('rrhh_feriados_entidad')
    .select('fecha,nombre,activo')
    .eq('entidad_id', entidadId)
    .order('fecha');
  return NextResponse.json({
    feriados: data ?? [],
    entidad_id: entidadId,
    fuente: pol.fuente,
    lista_propia: propia.data ?? [],
    aplicados: feriadosComoLista(pol.feriados),
  });
}

/**
 * Configura la fuente de feriados de una entidad o su lista propia:
 * { entidad_id, fuente: 'lottt' | 'lottt_bancarios' | 'personalizada' }
 * { entidad_id, feriado: { fecha, nombre, activo? } }  (agrega o cambia un feriado propio)
 */
export async function PUT(req: Request) {
  const s = await rrhh();
  if (!s.ok) return s.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const db = admin.client as any;
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const entidadId = String(b.entidad_id ?? '').trim();
  if (!entidadId) return NextResponse.json({ error: 'Falta la entidad' }, { status: 400 });

  if (b.fuente != null) {
    if (!esFuenteFeriados(b.fuente)) {
      return NextResponse.json(
        { error: 'Fuente no válida. Use lottt, lottt_bancarios o personalizada.' },
        { status: 400 },
      );
    }
    const { error } = await db.from('rrhh_feriados_politica').upsert({
      entidad_id: entidadId,
      fuente: b.fuente,
      updated_at: new Date().toISOString(),
      updated_by: s.userId ?? null,
    });
    if (error) return respuestaErrorDb(error);
  }

  if (b.feriado && typeof b.feriado === 'object') {
    const f = b.feriado as Record<string, unknown>;
    const fecha = String(f.fecha ?? '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return NextResponse.json({ error: 'Fecha inválida' }, { status: 400 });
    const { error } = await db.from('rrhh_feriados_entidad').upsert({
      entidad_id: entidadId,
      fecha,
      nombre: String(f.nombre ?? 'Feriado').slice(0, 120),
      activo: f.activo == null ? true : Boolean(f.activo),
    });
    if (error) return respuestaErrorDb(error);
  }

  const pol = await cargarFeriadosLaborales(db, { entidadId });
  return NextResponse.json({ ok: true, fuente: pol.fuente, aplicados: feriadosComoLista(pol.feriados) });
}

/** Agrega o actualiza un feriado: { fecha, nombre, ambito?, activo? } */
export async function POST(req: Request) {
  const s = await rrhh();
  if (!s.ok) return s.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const fecha = String(b.fecha ?? '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return NextResponse.json({ error: 'Fecha inválida' }, { status: 400 });
  const ambito = ['nacional', 'regional', 'contractual'].includes(String(b.ambito)) ? String(b.ambito) : 'nacional';
  const { error } = await (admin.client as any).from('rrhh_feriados').upsert({
    fecha,
    nombre: String(b.nombre ?? 'Feriado').slice(0, 120),
    ambito,
    activo: b.activo == null ? true : Boolean(b.activo),
  });
  if (error) return respuestaErrorDb(error);
  return NextResponse.json({ ok: true });
}
