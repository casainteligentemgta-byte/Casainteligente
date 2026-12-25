import { NextResponse } from 'next/server';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { cargarConfigNominaLegal } from '@/lib/nomina/cargarConfigLegal';
import { listarPoliticasEntidad } from '@/lib/nomina/perfilPoliticaServer';
import { politicaDesdeFila, validarPoliticaLaboral } from '@/lib/nomina/politicaLaboral';
import { ALIMENTACION_MENSUAL_VES_HOMOLOGADA_2026 } from '@/lib/nomina/tabuladorHomologado2026';

export const dynamic = 'force-dynamic';

const HINT_460 = 'Falta aplicar la migración 460_perfil_politica_laboral_entidad.sql.';

function faltaTabla(msg: string): boolean {
  return /(rrhh_politica_laboral_entidad|schema cache|does not exist|42P01)/i.test(msg);
}

type Ctx = { params: { id: string } };

/** GET — historial de vigencias de la política laboral de la entidad y valores por defecto. */
export async function GET(_req: Request, { params }: Ctx) {
  const acceso = await requireAlgunPermisoWebO503(['admin.config', 'equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const entidadId = String(params.id ?? '').trim();
  if (!entidadId) return NextResponse.json({ error: 'Falta la entidad.' }, { status: 400 });
  const db = admin.client;
  const { error } = await db.from('rrhh_politica_laboral_entidad').select('id').eq('entidad_id', entidadId).limit(1);
  const politicas = await listarPoliticasEntidad(db, entidadId);
  const cfg = await cargarConfigNominaLegal(db);
  return NextResponse.json({
    politicas,
    migracion_pendiente: Boolean(error && faltaTabla(error.message)),
    defaults: {
      dias_utilidades: Number(cfg.utilidades_dias_anuales),
      dias_utilidades_convencion: Number(cfg.cct_utilidades_dias_anuales),
      vacaciones_dias_base: 15,
      vacaciones_tope_dias: 30,
      bono_vacacional_dias_base: Number(cfg.bono_vacacional_dias_base),
      bono_vacacional_tope_dias: 30,
      cestaticket_oficina_usd: Number(cfg.cestaticket_oficina_mensual_usd),
      cestaticket_obrero_mensual_ves: ALIMENTACION_MENSUAL_VES_HOMOLOGADA_2026,
      pensiones_piso_usd: Number(cfg.ingreso_minimo_integral_usd),
    },
  });
}

/** POST — crea una vigencia nueva, o actualiza la existente si ya hay una con la misma fecha «Vigente desde». */
export async function POST(req: Request, { params }: Ctx) {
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
  const v = validarPoliticaLaboral(b);
  if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
  const fila = { ...v.fila, entidad_id: entidadId, updated_at: new Date().toISOString() };
  const { data, error } = await admin.client
    .from('rrhh_politica_laboral_entidad')
    .upsert(fila as never, { onConflict: 'entidad_id,vigente_desde' })
    .select('*')
    .maybeSingle();
  if (error) {
    const falta = faltaTabla(error.message);
    return NextResponse.json({ error: error.message, hint: falta ? HINT_460 : undefined }, { status: falta ? 503 : 500 });
  }
  return NextResponse.json({ ok: true, politica: politicaDesdeFila((data ?? fila) as Record<string, unknown>) });
}

/** DELETE ?id= — elimina una vigencia de la política laboral de la entidad. */
export async function DELETE(req: Request, { params }: Ctx) {
  const acceso = await requireAlgunPermisoWebO503(['admin.config', 'equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const entidadId = String(params.id ?? '').trim();
  const id = new URL(req.url).searchParams.get('id') ?? '';
  if (!entidadId || !id) return NextResponse.json({ error: 'Falta la vigencia.' }, { status: 400 });
  const { error } = await admin.client
    .from('rrhh_politica_laboral_entidad')
    .delete()
    .eq('id', id)
    .eq('entidad_id', entidadId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
