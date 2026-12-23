import { NextResponse } from 'next/server';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { salarioTabuladorTrabajador } from '@/lib/nomina/tabuladorObreroServer';

export const dynamic = 'force-dynamic';
type Ctx = { params: { id: string } };

export async function GET(_req: Request, ctx: Ctx) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const s = await salarioTabuladorTrabajador(admin.client, ctx.params.id);
  if (!s) return NextResponse.json({ error: 'Trabajador no encontrado' }, { status: 404 });
  const { data: f } = await admin.client
    .from('rrhh_liquidacion_trabajador')
    .select('*')
    .eq('empleado_id', ctx.params.id)
    .maybeSingle();
  const ov = (f as Record<string, unknown> | null)?.salario_diario_tabulador_ves;
  return NextResponse.json({ salario: s, overrideDiarioVes: ov != null ? Number(ov) : null });
}

/** PUT { salario_diario_tabulador_ves: number | null } — override por trabajador (null = usar tabulador). */
export async function PUT(req: Request, ctx: Ctx) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  let body: { salario_diario_tabulador_ves?: number | string | null };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  const raw = body.salario_diario_tabulador_ves;
  const val = raw === null || raw === undefined || raw === '' ? null : Number(raw);
  if (val != null && (!Number.isFinite(val) || val <= 0)) {
    return NextResponse.json({ error: 'Salario inválido.' }, { status: 400 });
  }
  const db = admin.client;
  const { data: prev } = await db.from('rrhh_liquidacion_trabajador').select('*').eq('empleado_id', ctx.params.id).maybeSingle();
  const fila: Record<string, unknown> = {
    ...((prev as Record<string, unknown> | null) ?? {}),
    empleado_id: ctx.params.id,
    salario_diario_tabulador_ves: val,
    updated_by: acceso.userId ?? null,
  };
  const { error } = await db.from('rrhh_liquidacion_trabajador').upsert(fila as never, { onConflict: 'empleado_id' });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const s = await salarioTabuladorTrabajador(db, ctx.params.id);
  return NextResponse.json({ ok: true, salario: s });
}
