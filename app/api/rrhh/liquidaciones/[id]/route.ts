import { NextResponse } from 'next/server';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';

export const dynamic = 'force-dynamic';
type Ctx = { params: { id: string } };

const TRANSICIONES: Record<string, string[]> = {
  calculada: ['aprobada', 'anulada'],
  aprobada: ['pagada', 'anulada'],
  pagada: [],
  anulada: [],
};

export async function GET(_req: Request, ctx: Ctx) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const { data, error } = await admin.client.from('rrhh_liquidaciones').select('*').eq('id', ctx.params.id).maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: 'Liquidación no encontrada' }, { status: 404 });
  return NextResponse.json({ liquidacion: data });
}

/** PATCH { estado } — calculada → aprobada → pagada; anulada desde calculada/aprobada. */
export async function PATCH(req: Request, ctx: Ctx) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  let body: { estado?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  const nuevo = String(body.estado ?? '');
  const { data } = await admin.client.from('rrhh_liquidaciones').select('*').eq('id', ctx.params.id).maybeSingle();
  const actual = String((data as { estado?: string } | null)?.estado ?? '');
  if (!actual) return NextResponse.json({ error: 'Liquidación no encontrada' }, { status: 404 });
  if (!(TRANSICIONES[actual] ?? []).includes(nuevo)) {
    return NextResponse.json({ error: 'No se puede pasar de ' + actual + ' a ' + nuevo + '.' }, { status: 409 });
  }
  const patch: Record<string, unknown> = { estado: nuevo };
  if (nuevo === 'aprobada') {
    patch.aprobado_por = acceso.userId ?? null;
    patch.aprobado_at = new Date().toISOString();
  }
  if (nuevo === 'pagada') patch.pagado_at = new Date().toISOString();
  const { error } = await admin.client.from('rrhh_liquidaciones').update(patch as never).eq('id', ctx.params.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  // Etapa 6: liquidación final → estado del egreso.
  const fila = data as { tipo?: string | null; egreso_id?: string | null } | null;
  if (fila?.tipo === 'final' && fila.egreso_id) {
    if (nuevo === 'pagada') {
      await admin.client.from('rrhh_egresos').update({ estado: 'liquidado' } as never).eq('id', fila.egreso_id);
    } else if (nuevo === 'anulada') {
      await admin.client
        .from('rrhh_egresos')
        .update({ estado: 'registrado', liquidacion_id: null } as never)
        .eq('id', fila.egreso_id)
        .eq('liquidacion_id', ctx.params.id);
    }
  }
  return NextResponse.json({ ok: true, estado: nuevo });
}
