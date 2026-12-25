import { NextResponse } from 'next/server';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { contarTrabajadoresEntidad } from '@/lib/nomina/contextoPatronal';
import { perfilDesdeFila, validarPerfilLaboral } from '@/lib/nomina/perfilLaboral';
import { cargarConfigNominaLegal } from '@/lib/nomina/cargarConfigLegal';

export const dynamic = 'force-dynamic';

const HINT_460 = 'Falta aplicar la migración 460_perfil_politica_laboral_entidad.sql.';

function faltaColumna(msg: string): boolean {
  return /(ivss_clase_riesgo|persona_juridica_privada|registro_mintra|registro_ivss_patrono|cuenta_faov|numero_aportante_inces|inces_aplica_override|schema cache|does not exist)/i.test(msg);
}

type Ctx = { params: { id: string } };

/** GET — perfil laboral de la entidad, con los valores por defecto vigentes. */
export async function GET(_req: Request, { params }: Ctx) {
  const acceso = await requireAlgunPermisoWebO503(['admin.config', 'equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const entidadId = String(params.id ?? '').trim();
  if (!entidadId) return NextResponse.json({ error: 'Falta la entidad.' }, { status: 400 });
  const db = admin.client;
  const { data: ent } = await db.from('ci_entidades').select('id, nombre, rif').eq('id', entidadId).maybeSingle();
  if (!ent) return NextResponse.json({ error: 'Entidad no encontrada.' }, { status: 404 });
  const { data, error } = await db
    .from('rrhh_nomina_parametros_entidad')
    .select('*')
    .eq('entidad_id', entidadId)
    .maybeSingle();
  if (error && !/0 rows|PGRST116/.test(error.message)) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  const cfg = await cargarConfigNominaLegal(db);
  const trabajadores = await contarTrabajadoresEntidad(db, entidadId).catch(() => null);
  return NextResponse.json({
    entidad: ent,
    perfil: perfilDesdeFila(entidadId, (data ?? null) as Record<string, unknown> | null),
    migracion_pendiente: false,
    defaults: {
      ivss_patronal: Number(cfg.ivss_patronal),
      lopcymat_patronal: Number(cfg.lopcymat_patronal),
      inces_min_trabajadores: Number(cfg.inces_min_trabajadores),
      inces_patronal: Number(cfg.inces_patronal),
    },
    trabajadores_sistema: trabajadores,
  });
}

/** PUT — guarda el perfil laboral (upsert por entidad). */
export async function PUT(req: Request, { params }: Ctx) {
  const acceso = await requireAlgunPermisoWebO503(['admin.config', 'equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const entidadId = String(params.id ?? '').trim();
  if (!entidadId) return NextResponse.json({ error: 'Falta la entidad.' }, { status: 400 });
  let b: Record<string, unknown>;
  try {
    b = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  const v = validarPerfilLaboral(b);
  if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
  const fila = { ...v.fila, entidad_id: entidadId, updated_at: new Date().toISOString() };
  const { data, error } = await admin.client
    .from('rrhh_nomina_parametros_entidad')
    .upsert(fila as never, { onConflict: 'entidad_id' })
    .select('*')
    .maybeSingle();
  if (error) {
    const falta = faltaColumna(error.message);
    return NextResponse.json({ error: error.message, hint: falta ? HINT_460 : undefined }, { status: falta ? 503 : 500 });
  }
  return NextResponse.json({ ok: true, perfil: perfilDesdeFila(entidadId, (data ?? fila) as Record<string, unknown>) });
}
