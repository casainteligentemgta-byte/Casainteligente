import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { baseUrlPublica, nuevoToken } from '@/lib/rrhh/solicitudPersonalServer';
import { requireAlgunPermisoWeb } from '@/lib/auth/requirePermisoRoute';

export const dynamic = 'force-dynamic';

const DIAS_VIGENCIA = 7;

/**
 * POST { empleado_id } — RRHH pide que la persona vuelva a hacer la evaluación.
 * Guarda el resultado anterior en ci_empleados.evaluaciones_anteriores y en la auditoría,
 * reabre la invitación (usado_at = null, completado = false, vence en 7 días) y deja
 * estatus_evaluacion en NULL para que /registro/finalizar vuelva a mandar al test.
 */
export async function POST(req: Request) {
  const acceso = await requireAlgunPermisoWeb(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Inicia sesión.' }, { status: 401 });

  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const db = admin.client;

  let body: { empleado_id?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  const empleadoId = String(body.empleado_id ?? '').trim();
  if (!/^[0-9a-f-]{36}$/i.test(empleadoId)) return NextResponse.json({ error: 'Falta el trabajador.' }, { status: 400 });

  const { data: emp, error: eErr } = await db.from('ci_empleados').select('*').eq('id', empleadoId).maybeSingle();
  if (eErr) return NextResponse.json({ error: 'No se pudo leer el trabajador.' }, { status: 500 });
  if (!emp) return NextResponse.json({ error: 'No se encontró el trabajador.' }, { status: 404 });
  const e = emp as Record<string, unknown>;

  const { data: ex } = await db
    .from('ci_examenes')
    .select('id, token, usado_at, completado, expira_at, fin_at, respuestas_json')
    .eq('empleado_id', empleadoId)
    .order('expira_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  const examen = ex as {
    id: string;
    token: string | null;
    usado_at: string | null;
    completado: boolean | null;
    expira_at: string | null;
    fin_at: string | null;
    respuestas_json: unknown;
  } | null;

  const ahora = new Date();
  const ahoraIso = ahora.toISOString();
  const quien = { id: user.id, email: user.email ?? null };

  const anterior = {
    guardado_at: ahoraIso,
    repetido_por: quien,
    estatus_evaluacion: e.estatus_evaluacion ?? null,
    status_evaluacion: e.status_evaluacion ?? null,
    examen_completado_at: e.examen_completado_at ?? null,
    examen_inicio_at: e.examen_inicio_at ?? null,
    perfil_color: e.perfil_color ?? null,
    color_disc: e.color_disc ?? null,
    puntaje_personalidad: e.puntaje_personalidad ?? null,
    puntaje_logica: e.puntaje_logica ?? null,
    puntaje_total: e.puntaje_total ?? null,
    puntuacion_logica: e.puntuacion_logica ?? null,
    puntuacion_confiabilidad: e.puntuacion_confiabilidad ?? null,
    semaforo: e.semaforo ?? null,
    semaforo_riesgo: e.semaforo_riesgo ?? null,
    evaluacion_obrero_respuestas: e.evaluacion_obrero_respuestas ?? null,
    examen: examen
      ? {
          id: examen.id,
          usado_at: examen.usado_at,
          completado: examen.completado,
          fin_at: examen.fin_at,
          respuestas_json: examen.respuestas_json ?? null,
        }
      : null,
  };
  const historial = Array.isArray(e.evaluaciones_anteriores) ? (e.evaluaciones_anteriores as unknown[]) : [];

  let token = String(e.token_registro ?? e.token ?? examen?.token ?? '').trim();
  if (!token) token = nuevoToken();

  // status_evaluacion también se limpia: si queda un color, el trigger vuelve a marcar «completado».
  const { error: upErr } = await db
    .from('ci_empleados')
    .update({
      estatus_evaluacion: null,
      status_evaluacion: null,
      evaluaciones_anteriores: [...historial, anterior],
      token,
      token_registro: token,
    } as never)
    .eq('id', empleadoId);
  if (upErr) return NextResponse.json({ error: 'No se pudo reiniciar la evaluación.' }, { status: 500 });

  const { data: verif } = await db.from('ci_empleados').select('estatus_evaluacion').eq('id', empleadoId).maybeSingle();
  if ((verif as { estatus_evaluacion: string | null } | null)?.estatus_evaluacion) {
    return NextResponse.json({ error: 'La evaluación no quedó reiniciada. Intenta de nuevo.' }, { status: 500 });
  }

  const expira = new Date(ahora.getTime() + DIAS_VIGENCIA * 24 * 60 * 60 * 1000).toISOString();
  if (examen) {
    const { error: exErr } = await db
      .from('ci_examenes')
      .update({ usado_at: null, completado: false, expira_at: expira, token } as never)
      .eq('id', examen.id);
    if (exErr) return NextResponse.json({ error: 'No se pudo reabrir la invitación de la evaluación.' }, { status: 500 });
  } else {
    const { error: insErr } = await db
      .from('ci_examenes')
      .insert({ empleado_id: empleadoId, token, expira_at: expira } as never);
    if (insErr) return NextResponse.json({ error: 'No se pudo crear la invitación de la evaluación.' }, { status: 500 });
  }

  const { error: audErr } = await db.from('rrhh_evaluacion_repeticiones').insert({
    empleado_id: empleadoId,
    examen_id: examen?.id ?? null,
    hecho_por: user.id,
    hecho_por_email: user.email ?? null,
    hecho_at: ahoraIso,
    resultado_anterior: anterior,
  } as never);
  if (audErr) console.warn('[repetir-test] auditoría:', audErr.message);

  const base = baseUrlPublica(req);
  const enlace = `${base || ''}/talento/evaluacion?token=${encodeURIComponent(token)}`;
  return NextResponse.json({
    ok: true,
    enlace,
    expira_at: expira,
    nombre: String(e.nombre_completo ?? '').trim(),
    whatsapp: String(e.celular ?? e.telefono ?? '').trim(),
    resultados_guardados: historial.length + 1,
  });
}
