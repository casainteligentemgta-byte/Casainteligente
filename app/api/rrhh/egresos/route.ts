import { NextResponse } from 'next/server';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { cargarContextoTrabajador } from '@/lib/nomina/liquidacionServer';
import { esMotivoEgreso } from '@/lib/nomina/liquidacionFinalEtapa6';
import { esFaltaMigracion430, HINT_MIGRACION_430 } from '@/lib/nomina/egresoServer';

export const dynamic = 'force-dynamic';

/** GET ?entidad_id=&estado= — lista de egresos con trabajador y liquidación final. */
export async function GET(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const url = new URL(req.url);
  let q = admin.client.from('rrhh_egresos').select('*').order('fecha_egreso', { ascending: false }).limit(300);
  const ent = url.searchParams.get('entidad_id');
  const est = url.searchParams.get('estado');
  if (ent) q = q.eq('entidad_id', ent);
  if (est) q = q.eq('estado', est);
  const { data, error } = await q;
  if (error) {
    return NextResponse.json(
      { error: error.message, hint: esFaltaMigracion430(error.message) ? HINT_MIGRACION_430 : undefined },
      { status: 500 },
    );
  }
  const rows = (data ?? []) as Array<Record<string, unknown>>;
  const ids = Array.from(new Set(rows.map((r) => String(r.empleado_id))));
  const nombres: Record<string, { nombre: string; cedula: string; cargo: string }> = {};
  if (ids.length) {
    const { data: emps } = await admin.client
      .from('ci_empleados')
      .select('id, nombre_completo, cedula, documento, cargo_codigo, cargo_nombre')
      .in('id', ids);
    for (const e of (emps ?? []) as Array<Record<string, unknown>>) {
      nombres[String(e.id)] = {
        nombre: String(e.nombre_completo ?? ''),
        cedula: String(e.cedula ?? e.documento ?? ''),
        cargo: [e.cargo_codigo, e.cargo_nombre].filter(Boolean).join(' '),
      };
    }
  }
  const liqIds = rows.map((r) => r.liquidacion_id).filter(Boolean) as string[];
  const liqs: Record<string, Record<string, unknown>> = {};
  if (liqIds.length) {
    const { data: l } = await admin.client
      .from('rrhh_liquidaciones')
      .select('id, estado, estado_firma, total_usd, total_ves, modalidad, pagado_at')
      .in('id', liqIds);
    for (const x of (l ?? []) as Array<Record<string, unknown>>) liqs[String(x.id)] = x;
  }
  const { data: ents } = await admin.client.from('ci_entidades').select('id, nombre').order('nombre');
  return NextResponse.json({
    egresos: rows.map((r) => ({
      ...r,
      trabajador: nombres[String(r.empleado_id)] ?? null,
      liquidacion: r.liquidacion_id ? liqs[String(r.liquidacion_id)] ?? null : null,
    })),
    entidades: ents ?? [],
  });
}

/**
 * POST { empleado_id, fecha_egreso, motivo, notas?, proyecto_id? }
 * Registra el egreso y pasa al trabajador a estatus «egresado».
 */
export async function POST(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  const empleadoId = String(body.empleado_id ?? '').trim();
  const fecha = String(body.fecha_egreso ?? '').slice(0, 10);
  if (!empleadoId) return NextResponse.json({ error: 'Falta el trabajador' }, { status: 400 });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return NextResponse.json({ error: 'Indica la fecha de egreso.' }, { status: 400 });
  if (!esMotivoEgreso(body.motivo)) {
    return NextResponse.json(
      { error: 'Motivo inválido: renuncia, despido justificado, despido injustificado, fin de obra o mutuo acuerdo.' },
      { status: 400 },
    );
  }
  const db = admin.client;
  const ctx = await cargarContextoTrabajador(db, empleadoId);
  if (!ctx) return NextResponse.json({ error: 'Trabajador no encontrado' }, { status: 404 });

  const { data: prev } = await db
    .from('rrhh_egresos')
    .select('id')
    .eq('empleado_id', empleadoId)
    .neq('estado', 'anulado')
    .limit(1);
  if ((prev ?? []).length > 0) {
    return NextResponse.json(
      { error: 'Este trabajador ya tiene un egreso registrado.', egreso_id: (prev as Array<{ id: string }>)[0]!.id },
      { status: 409 },
    );
  }
  const { data: emp } = await db.from('ci_empleados').select('estatus').eq('id', empleadoId).maybeSingle();
  const estatusPrevio = (emp as { estatus?: string | null } | null)?.estatus ?? null;

  const { data, error } = await db
    .from('rrhh_egresos')
    .insert({
      empleado_id: empleadoId,
      entidad_id: ctx.ficha?.entidad_id ?? ctx.entidadSugerida.id ?? null,
      proyecto_id: body.proyecto_id ? String(body.proyecto_id) : null,
      fecha_ingreso: ctx.ficha?.fecha_ingreso ?? ctx.fechaIngresoSugerida ?? null,
      fecha_egreso: fecha,
      motivo: body.motivo,
      notas: body.notas ? String(body.notas).slice(0, 2000) : null,
      estatus_previo: estatusPrevio,
      estado: 'registrado',
      registrado_por: acceso.userId ?? null,
    } as never)
    .select('*')
    .single();
  if (error) {
    return NextResponse.json(
      { error: error.message, hint: esFaltaMigracion430(error.message) ? HINT_MIGRACION_430 : undefined },
      { status: 500 },
    );
  }
  await db.from('ci_empleados').update({ estatus: 'egresado' } as never).eq('id', empleadoId);
  await db
    .from('rrhh_liquidacion_trabajador')
    .update({ fecha_egreso: fecha } as never)
    .eq('empleado_id', empleadoId);
  return NextResponse.json({ ok: true, egreso: data });
}
