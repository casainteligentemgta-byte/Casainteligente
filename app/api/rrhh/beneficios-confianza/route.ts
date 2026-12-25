import { NextResponse } from 'next/server';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { normalizarBeneficioCatalogo } from '@/lib/rrhh/beneficiosConfianza';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const HINT = 'Falta aplicar la migración 443_rrhh_beneficios_confianza_catalogo.sql en Supabase.';
const UUID = /^[0-9a-f-]{36}$/i;

/** GET ?entidad_id= — beneficios de la entidad, excepciones y beneficios propios de sus obreros de confianza. */
export async function GET(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const db = admin.client;
  const entidadId = (new URL(req.url).searchParams.get('entidad_id') ?? '').trim();

  const { data: ents } = await db.from('ci_entidades').select('id,nombre').order('nombre').limit(300);
  const entidades = ((ents ?? []) as Array<{ id: string; nombre: string | null }>).map((e) => ({ id: e.id, nombre: e.nombre ?? '' }));
  if (!entidadId) return NextResponse.json({ entidades, beneficios: [], trabajadores: [] });
  if (!UUID.test(entidadId)) return NextResponse.json({ error: 'Entidad no válida.' }, { status: 400 });

  const { data: ben, error } = await db
    .from('rrhh_beneficios_confianza')
    .select('*')
    .eq('entidad_id', entidadId)
    .order('created_at', { ascending: true })
    .limit(2000);
  if (error) return NextResponse.json({ error: error.message, hint: HINT, entidades, beneficios: [], trabajadores: [] });

  // Obreros de confianza de la entidad (nómina de la entidad).
  const { data: fichas } = await db
    .from('rrhh_liquidacion_trabajador')
    .select('empleado_id,entidad_id')
    .eq('nomina_ambito', 'entidad')
    .limit(2000);
  const ids = ((fichas ?? []) as Array<{ empleado_id: string }>).map((f) => String(f.empleado_id));
  let trabajadores: Array<{ id: string; nombre: string; cedula: string }> = [];
  if (ids.length) {
    const { data: emps } = await db
      .from('ci_empleados')
      .select('id,nombre_completo,cedula,documento,entidad_id')
      .in('id', ids)
      .limit(2000);
    trabajadores = ((emps ?? []) as Array<Record<string, unknown>>)
      .filter((e) => String(e.entidad_id ?? '') === entidadId)
      .map((e) => ({ id: String(e.id), nombre: String(e.nombre_completo ?? ''), cedula: String(e.cedula ?? e.documento ?? '') }));
  }
  return NextResponse.json({ entidades, beneficios: ben ?? [], trabajadores });
}

async function leer(req: Request): Promise<Record<string, unknown>> {
  return (await req.json().catch(() => ({}))) as Record<string, unknown>;
}

/** POST — crea un beneficio de la entidad, un beneficio propio de un trabajador o una excepción. */
export async function POST(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const b = await leer(req);
  const entidadId = String(b.entidad_id ?? '').trim();
  if (!UUID.test(entidadId)) return NextResponse.json({ error: 'Elige la entidad.' }, { status: 400 });
  const n = normalizarBeneficioCatalogo(b);
  if (n.error) return NextResponse.json({ error: n.error }, { status: 400 });
  if (n.reemplaza_id && !n.empleado_id) return NextResponse.json({ error: 'La excepción debe ser de un trabajador.' }, { status: 400 });
  if (n.reemplaza_id) {
    const { data: padre } = await admin.client.from('rrhh_beneficios_confianza').select('id,entidad_id,empleado_id').eq('id', n.reemplaza_id).maybeSingle();
    const p = padre as { entidad_id: string; empleado_id: string | null } | null;
    if (!p || p.empleado_id || p.entidad_id !== entidadId) return NextResponse.json({ error: 'El beneficio de la entidad que se reemplaza no existe.' }, { status: 400 });
  }
  const actor = (acceso as { userId?: string | null }).userId ?? null;
  const { data, error } = await admin.client
    .from('rrhh_beneficios_confianza')
    .insert({
      entidad_id: entidadId,
      empleado_id: n.empleado_id,
      reemplaza_id: n.reemplaza_id,
      nombre: n.nombre,
      tipo: n.tipo,
      valor: n.valor,
      moneda: n.moneda,
      frecuencia: n.frecuencia,
      salarial: n.salarial,
      vigencia_desde: n.vigencia_desde,
      vigencia_hasta: n.vigencia_hasta,
      activo: n.activo,
      notas: n.notas,
      created_by: actor,
      updated_by: actor,
    } as never)
    .select('*')
    .single();
  if (error) return NextResponse.json({ error: error.message, hint: HINT }, { status: 500 });
  return NextResponse.json({ ok: true, beneficio: data });
}

/** PATCH { id, ...campos } — edita o activa/desactiva un beneficio. */
export async function PATCH(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const b = await leer(req);
  const id = String(b.id ?? '').trim();
  if (!UUID.test(id)) return NextResponse.json({ error: 'Falta el beneficio.' }, { status: 400 });
  const { data: actual } = await admin.client.from('rrhh_beneficios_confianza').select('*').eq('id', id).maybeSingle();
  if (!actual) return NextResponse.json({ error: 'No se encontró el beneficio.' }, { status: 404 });
  const mezcla = { ...(actual as Record<string, unknown>), ...b };
  const n = normalizarBeneficioCatalogo(mezcla);
  if (n.error) return NextResponse.json({ error: n.error }, { status: 400 });
  const actor = (acceso as { userId?: string | null }).userId ?? null;
  const { data, error } = await admin.client
    .from('rrhh_beneficios_confianza')
    .update({
      nombre: n.nombre,
      tipo: n.tipo,
      valor: n.valor,
      moneda: n.moneda,
      frecuencia: n.frecuencia,
      salarial: n.salarial,
      vigencia_desde: n.vigencia_desde,
      vigencia_hasta: n.vigencia_hasta,
      activo: n.activo,
      notas: n.notas,
      updated_by: actor,
      updated_at: new Date().toISOString(),
    } as never)
    .eq('id', id)
    .select('*')
    .single();
  if (error) return NextResponse.json({ error: error.message, hint: HINT }, { status: 500 });
  return NextResponse.json({ ok: true, beneficio: data });
}

/** DELETE ?id= — elimina un beneficio (y las excepciones que lo reemplazan). */
export async function DELETE(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const id = (new URL(req.url).searchParams.get('id') ?? '').trim();
  if (!UUID.test(id)) return NextResponse.json({ error: 'Falta el beneficio.' }, { status: 400 });
  const { error } = await admin.client.from('rrhh_beneficios_confianza').delete().eq('id', id);
  if (error) return NextResponse.json({ error: error.message, hint: HINT }, { status: 500 });
  return NextResponse.json({ ok: true });
}
