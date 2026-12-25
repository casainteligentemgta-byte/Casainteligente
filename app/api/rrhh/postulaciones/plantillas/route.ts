import { NextResponse } from 'next/server';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { HINT_MIGRACION_438 } from '@/lib/rrhh/postulaciones/postulacionesServer';
import { normalizarPlantilla, plantillaBase } from '@/lib/rrhh/postulaciones/plantillasHojaVida';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const UUID = /^[0-9a-f-]{36}$/i;

function tipoOk(t: string | null): t is 'tecnico' | 'oficina' {
  return t === 'tecnico' || t === 'oficina';
}

function faltaMigracion(msg: string) {
  return /rrhh_hv_plantillas|schema cache|does not exist/i.test(msg) ? HINT_MIGRACION_438 : undefined;
}

/**
 * GET ?entidad_id=&tipo=tecnico|oficina — plantilla guardada (o la base si no hay).
 * La hoja de vida de obrero es fija (Gaceta Oficial) y no tiene plantilla.
 */
export async function GET(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const q = new URL(req.url).searchParams;
  const entidadId = (q.get('entidad_id') ?? '').trim();
  const tipo = (q.get('tipo') ?? '').trim();
  const { data: ents } = await admin.client.from('ci_entidades').select('id,nombre').order('nombre').limit(300);
  const entidades = ents ?? [];
  if (!entidadId || !tipoOk(tipo)) return NextResponse.json({ entidades, base: plantillaBase() });
  if (!UUID.test(entidadId)) return NextResponse.json({ error: 'Entidad inválida.' }, { status: 400 });
  const { data, error } = await admin.client
    .from('rrhh_hv_plantillas')
    .select('campos,updated_at')
    .eq('entidad_id', entidadId)
    .eq('tipo_personal', tipo)
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message, hint: faltaMigracion(error.message) }, { status: 500 });
  let campos = plantillaBase();
  let propia = false;
  if (data) {
    const n = normalizarPlantilla((data as { campos: unknown }).campos);
    if (n.ok) {
      campos = n.campos;
      propia = true;
    }
  }
  return NextResponse.json({ entidades, base: plantillaBase(), campos, propia, updated_at: (data as { updated_at?: string } | null)?.updated_at ?? null });
}

/** PUT { entidad_id, tipo, campos } — guarda la plantilla de técnico u oficina de una entidad. */
export async function PUT(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const b = (await req.json().catch(() => ({}))) as { entidad_id?: string; tipo?: string; campos?: unknown };
  const entidadId = String(b.entidad_id ?? '').trim();
  const tipo = String(b.tipo ?? '').trim();
  if (!UUID.test(entidadId)) return NextResponse.json({ error: 'Elige la empresa.' }, { status: 400 });
  if (!tipoOk(tipo)) return NextResponse.json({ error: 'Las plantillas editables son solo para técnicos y personal de oficina. La hoja de vida de obrero es fija (Gaceta Oficial).' }, { status: 400 });
  const n = normalizarPlantilla(b.campos);
  if (!n.ok) return NextResponse.json({ error: n.error }, { status: 400 });
  const { data: prev } = await admin.client
    .from('rrhh_hv_plantillas')
    .select('id')
    .eq('entidad_id', entidadId)
    .eq('tipo_personal', tipo)
    .maybeSingle();
  const fila = { campos: n.campos, updated_at: new Date().toISOString(), updated_by: (acceso as { userId?: string | null }).userId ?? null };
  const res = prev
    ? await admin.client.from('rrhh_hv_plantillas').update(fila as never).eq('id', (prev as { id: string }).id)
    : await admin.client.from('rrhh_hv_plantillas').insert({ ...fila, entidad_id: entidadId, tipo_personal: tipo } as never);
  if (res.error) return NextResponse.json({ error: res.error.message, hint: faltaMigracion(res.error.message) }, { status: 500 });
  return NextResponse.json({ ok: true, campos: n.campos });
}

/** DELETE ?entidad_id=&tipo= — vuelve a la plantilla base. */
export async function DELETE(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const q = new URL(req.url).searchParams;
  const entidadId = (q.get('entidad_id') ?? '').trim();
  const tipo = (q.get('tipo') ?? '').trim();
  if (!UUID.test(entidadId) || !tipoOk(tipo)) return NextResponse.json({ error: 'Falta la empresa o el tipo.' }, { status: 400 });
  const { error } = await admin.client.from('rrhh_hv_plantillas').delete().eq('entidad_id', entidadId).eq('tipo_personal', tipo);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, campos: plantillaBase() });
}
