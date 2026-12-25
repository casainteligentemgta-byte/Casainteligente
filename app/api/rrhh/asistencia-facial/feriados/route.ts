import { NextResponse } from 'next/server';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { respuestaErrorDb } from '@/lib/rrhh/asistenciaFacial/server';
import {
  cargarFeriadosLaborales,
  esFuenteFeriados,
  feriadosComoLista,
} from '@/lib/rrhh/feriadosLaborales';
import {
  SELECT_NOMBRE_ENTIDAD,
  nombreEntidad,
  type EntidadConNombre,
} from '@/lib/entidades/nombreEntidad';
import { actorPuedeRegistrarAsistencia } from '@/lib/rrhh/asistencia/permisoAsistencia';

export const dynamic = 'force-dynamic';

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

async function rrhh() {
  return requireAlgunPermisoWebO503(['equipo.gestionar']);
}

async function listaPropia(db: any, entidadId: string) {
  const propia = await db
    .from('rrhh_feriados_entidad')
    .select('fecha,nombre,activo')
    .eq('entidad_id', entidadId)
    .order('fecha');
  return propia.data ?? [];
}

/**
 * GET sin parámetros: feriados LOTTT cargados en rrhh_feriados, más entidades y obras
 * para la pantalla /rrhh/asistencia/feriados.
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
  if (!entidadId) {
    const ents = await db.from('ci_entidades').select(SELECT_NOMBRE_ENTIDAD).limit(500);
    const entidades = ((ents.data ?? []) as EntidadConNombre[])
      .map((e) => ({ id: String(e.id), nombre: nombreEntidad(e) }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    const pr = await db
      .from('ci_proyectos')
      .select('id,nombre,nombre_proyecto,entidad_id')
      .order('created_at', { ascending: false })
      .limit(300);
    const obras = (
      (pr.data ?? []) as Array<{ id: string; nombre?: string | null; nombre_proyecto?: string | null; entidad_id?: string | null }>
    )
      .filter((p) => actorPuedeRegistrarAsistencia(s.actor, p.id))
      .map((p) => ({
        proyecto_id: p.id,
        nombre: p.nombre || p.nombre_proyecto || 'Sin nombre',
        entidad_id: p.entidad_id ?? null,
      }));
    return NextResponse.json({ feriados: data ?? [], entidades, obras });
  }
  const pol = await cargarFeriadosLaborales(db, { entidadId });
  return NextResponse.json({
    feriados: data ?? [],
    entidad_id: entidadId,
    fuente: pol.fuente,
    lista_propia: await listaPropia(db, entidadId),
    aplicados: feriadosComoLista(pol.feriados),
  });
}

/**
 * Configura la fuente de feriados de una entidad o su lista propia:
 * { entidad_id, fuente: 'lottt' | 'lottt_bancarios' | 'personalizada' }
 * { entidad_id, feriado: { fecha, nombre, activo?, fecha_original? } }  (agrega o edita; si cambia la fecha, borra la anterior)
 * { entidad_id, eliminar_fecha }                                       (borra un feriado propio)
 * { entidad_id, copiar_lottt: true }                                   (copia la LOTTT a la lista propia sin pisar lo existente)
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

  if (b.copiar_lottt === true) {
    const lr = await db.from('rrhh_feriados').select('fecha,nombre,ambito,activo').eq('activo', true).limit(2000);
    if (lr.error) return respuestaErrorDb(lr.error);
    const lottt = ((lr.data ?? []) as Array<{ fecha: string; nombre: string; ambito: string | null }>)
      .filter((f) => (f.ambito ?? 'nacional') === 'nacional')
      .map((f) => ({ entidad_id: entidadId, fecha: String(f.fecha).slice(0, 10), nombre: f.nombre, activo: true }));
    if (lottt.length) {
      const { error } = await db
        .from('rrhh_feriados_entidad')
        .upsert(lottt, { onConflict: 'entidad_id,fecha', ignoreDuplicates: true });
      if (error) return respuestaErrorDb(error);
    }
  }

  if (b.eliminar_fecha != null) {
    const fecha = String(b.eliminar_fecha).slice(0, 10);
    if (!FECHA.test(fecha)) return NextResponse.json({ error: 'Fecha inválida' }, { status: 400 });
    const { error } = await db.from('rrhh_feriados_entidad').delete().eq('entidad_id', entidadId).eq('fecha', fecha);
    if (error) return respuestaErrorDb(error);
  }

  if (b.feriado && typeof b.feriado === 'object') {
    const f = b.feriado as Record<string, unknown>;
    const fecha = String(f.fecha ?? '').slice(0, 10);
    if (!FECHA.test(fecha)) return NextResponse.json({ error: 'Fecha inválida' }, { status: 400 });
    const nombre = String(f.nombre ?? '').trim();
    if (!nombre) return NextResponse.json({ error: 'Escriba el nombre del feriado' }, { status: 400 });
    const { error } = await db.from('rrhh_feriados_entidad').upsert({
      entidad_id: entidadId,
      fecha,
      nombre: nombre.slice(0, 120),
      activo: f.activo == null ? true : Boolean(f.activo),
    });
    if (error) return respuestaErrorDb(error);
    const anterior = String(f.fecha_original ?? '').slice(0, 10);
    if (FECHA.test(anterior) && anterior !== fecha) {
      const del = await db.from('rrhh_feriados_entidad').delete().eq('entidad_id', entidadId).eq('fecha', anterior);
      if (del.error) return respuestaErrorDb(del.error);
    }
  }

  const pol = await cargarFeriadosLaborales(db, { entidadId });
  return NextResponse.json({
    ok: true,
    fuente: pol.fuente,
    lista_propia: await listaPropia(db, entidadId),
    aplicados: feriadosComoLista(pol.feriados),
  });
}

/** Agrega o actualiza un feriado: { fecha, nombre, ambito?, activo? } */
export async function POST(req: Request) {
  const s = await rrhh();
  if (!s.ok) return s.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const fecha = String(b.fecha ?? '').slice(0, 10);
  if (!FECHA.test(fecha)) return NextResponse.json({ error: 'Fecha inválida' }, { status: 400 });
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
