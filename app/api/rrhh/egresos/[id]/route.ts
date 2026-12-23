import { NextResponse } from 'next/server';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { cargarContextoTrabajador } from '@/lib/nomina/liquidacionServer';
import {
  calcularFinalParaEgreso,
  esFaltaMigracion430,
  HINT_MIGRACION_430,
  type EgresoFila,
} from '@/lib/nomina/egresoServer';

export const dynamic = 'force-dynamic';
type Ctx = { params: { id: string } };

/** GET — egreso, contexto del trabajador, vista previa del finiquito sugerido y liquidaciones finales. */
export async function GET(_req: Request, ctx: Ctx) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const db = admin.client;
  const { data, error } = await db.from('rrhh_egresos').select('*').eq('id', ctx.params.id).maybeSingle();
  if (error) {
    return NextResponse.json(
      { error: error.message, hint: esFaltaMigracion430(error.message) ? HINT_MIGRACION_430 : undefined },
      { status: 500 },
    );
  }
  if (!data) return NextResponse.json({ error: 'Egreso no encontrado' }, { status: 404 });
  const egreso = data as EgresoFila;
  const contexto = await cargarContextoTrabajador(db, egreso.empleado_id);
  let previa: unknown = null;
  let previaError: string | null = null;
  try {
    const c = await calcularFinalParaEgreso(db, egreso, {});
    previa = {
      fechaIngreso: c.fechaIngreso,
      salarioDiarioUsd: c.salarioDiarioUsd,
      origenSalario: c.origenSalario,
      pendientes: c.pendientes,
      anticipos: c.anticipos,
      modalidad: c.etapa5.modalidad,
      prorrateo: c.etapa5.prorrateo,
      origenModalidad: c.etapa5.origenModalidad,
      beneficios: c.etapa5.resultado,
      comparacion: c.etapa5.comparacion,
      final: c.final,
    };
  } catch (e) {
    previaError = e instanceof Error ? e.message : 'No se pudo calcular la vista previa';
  }
  const { data: liqs } = await db
    .from('rrhh_liquidaciones')
    .select('*')
    .eq('egreso_id', egreso.id)
    .order('created_at', { ascending: false });
  return NextResponse.json({ egreso, contexto, previa, previaError, liquidaciones: liqs ?? [] });
}

/** PATCH { accion: 'anular' } — anula el egreso y devuelve al trabajador a su estatus previo. */
export async function PATCH(req: Request, ctx: Ctx) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const db = admin.client;
  let body: { accion?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  if (body.accion !== 'anular') return NextResponse.json({ error: 'Acción no soportada' }, { status: 400 });
  const { data } = await db.from('rrhh_egresos').select('*').eq('id', ctx.params.id).maybeSingle();
  if (!data) return NextResponse.json({ error: 'Egreso no encontrado' }, { status: 404 });
  const egreso = data as EgresoFila;
  if (egreso.liquidacion_id) {
    const { data: l } = await db.from('rrhh_liquidaciones').select('estado').eq('id', egreso.liquidacion_id).maybeSingle();
    const est = (l as { estado?: string } | null)?.estado;
    if (est === 'pagada' || est === 'aprobada') {
      return NextResponse.json(
        { error: 'La liquidación final ya está ' + est + '. Anúlala antes de anular el egreso.' },
        { status: 409 },
      );
    }
  }
  await db.from('rrhh_egresos').update({ estado: 'anulado' } as never).eq('id', egreso.id);
  await db
    .from('rrhh_liquidaciones')
    .update({ estado: 'anulada' } as never)
    .eq('egreso_id', egreso.id)
    .neq('estado', 'pagada');
  if (egreso.estatus_previo !== 'egresado') {
    await db
      .from('ci_empleados')
      .update({ estatus: egreso.estatus_previo ?? 'disponible' } as never)
      .eq('id', egreso.empleado_id);
  }
  return NextResponse.json({ ok: true });
}
