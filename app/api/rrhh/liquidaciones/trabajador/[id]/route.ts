import { NextResponse } from 'next/server';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import {
  cargarContextoTrabajador,
  esFaltaMigracion,
  HINT_MIGRACION_429,
  type ModalidadLiquidacion,
} from '@/lib/nomina/liquidacionServer';

export const dynamic = 'force-dynamic';
type Ctx = { params: { id: string } };

const COLS =
  'id, entidad_id, modalidad, prorrateo_ultimo_mes, origen_modalidad, fecha_inicio, fecha_fin, salario_diario_usd, tasa_bcv, tasa_bcv_fecha, total_usd, total_ves, detalle, estado, estado_firma, token, token_expires_at, firma_at, observacion_nota, created_at';

export async function GET(_req: Request, ctx: Ctx) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const id = (ctx.params.id ?? '').trim();
  try {
    const contexto = await cargarContextoTrabajador(admin.client, id);
    if (!contexto) return NextResponse.json({ error: 'Trabajador no encontrado' }, { status: 404 });
    const { data, error } = await admin.client
      .from('rrhh_liquidaciones')
      .select(COLS)
      .eq('empleado_id', id)
      .order('created_at', { ascending: false })
      .limit(30);
    if (error) {
      return NextResponse.json(
        { error: error.message, hint: esFaltaMigracion(error.message) ? HINT_MIGRACION_429 : undefined },
        { status: 500 },
      );
    }
    return NextResponse.json({ ...contexto, liquidaciones: data ?? [] });
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Error';
    return NextResponse.json({ error: msg, hint: msg === HINT_MIGRACION_429 ? msg : undefined }, { status: 500 });
  }
}

function fechaOk(v: unknown): v is string {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.slice(0, 10));
}
function modalidadOk(v: unknown): ModalidadLiquidacion | null | undefined {
  if (v === undefined) return undefined;
  if (v === null || v === '') return null;
  if (v === 'ley' || v === 'paquete' || v === 'convencion') return v;
  return undefined;
}

/** Guarda la ficha de liquidación del trabajador (empresa, override de modalidad, fechas, salario). */
export async function PUT(req: Request, ctx: Ctx) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const id = (ctx.params.id ?? '').trim();
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  const num = (v: unknown) => (v === null || v === '' || v === undefined ? null : Number(v));
  if (body.solo_forma_cobro === true) {
    // Desde la ficha del obrero: solo forma de cobro y prorrateo, sin tocar el resto.
    const { data: prev } = await admin.client
      .from('rrhh_liquidacion_trabajador')
      .select('*')
      .eq('empleado_id', id)
      .maybeSingle();
    const fila: Record<string, unknown> = {
      ...((prev as Record<string, unknown> | null) ?? {}),
      empleado_id: id,
      modalidad_override: modalidadOk(body.modalidad_override) ?? null,
      prorrateo_override:
        body.prorrateo_override === true ? true : body.prorrateo_override === false ? false : null,
      updated_by: acceso.userId ?? null,
    };
    delete fila.id;
    delete fila.created_at;
    delete fila.updated_at;
    const { error: e2 } = await admin.client
      .from('rrhh_liquidacion_trabajador')
      .upsert(fila as never, { onConflict: 'empleado_id' });
    if (e2) {
      return NextResponse.json(
        { error: e2.message, hint: esFaltaMigracion(e2.message) ? HINT_MIGRACION_429 : undefined },
        { status: 500 },
      );
    }
    return NextResponse.json({ ok: true });
  }
  const fila: Record<string, unknown> = {
    empleado_id: id,
    entidad_id: body.entidad_id ? String(body.entidad_id) : null,
    modalidad_override: modalidadOk(body.modalidad_override) ?? null,
    prorrateo_override:
      body.prorrateo_override === true ? true : body.prorrateo_override === false ? false : null,
    fecha_ingreso: fechaOk(body.fecha_ingreso) ? String(body.fecha_ingreso).slice(0, 10) : null,
    fecha_egreso: fechaOk(body.fecha_egreso) ? String(body.fecha_egreso).slice(0, 10) : null,
    salario_diario_usd: num(body.salario_diario_usd),
    salario_normal_diario_usd: num(body.salario_normal_diario_usd),
    anticipos_usd: Number(body.anticipos_usd) || 0,
    vacaciones_disfrutadas_dias: Number(body.vacaciones_disfrutadas_dias) || 0,
    notas: body.notas ? String(body.notas).slice(0, 2000) : null,
    updated_by: acceso.userId ?? null,
  };
  const { error } = await admin.client
    .from('rrhh_liquidacion_trabajador')
    .upsert(fila as never, { onConflict: 'empleado_id' });
  if (error) {
    return NextResponse.json(
      { error: error.message, hint: esFaltaMigracion(error.message) ? HINT_MIGRACION_429 : undefined },
      { status: 500 },
    );
  }
  return NextResponse.json({ ok: true });
}
