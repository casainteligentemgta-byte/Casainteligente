import { NextResponse } from 'next/server';
import { requireAlgunPermisoWeb } from '@/lib/auth/requirePermisoRoute';
import { actorPuedeAprobarContratacion } from '@/lib/rrhh/captacion/aprobacion';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { cambiarEstadoNominaOficina } from '@/lib/nomina/nominaOficinaGuardar';
import { generarAsientoAlAprobar } from '@/lib/nomina/asientoNominaServer';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** POST { periodo_id, hacia: 'aprobado' | 'pagado' | 'calculado' (reabrir) } */
export async function POST(req: Request) {
  const acceso = await requireAlgunPermisoWeb(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;

  let body: { periodo_id?: string; hacia?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  const periodoId = String(body.periodo_id ?? '').trim();
  const hacia = String(body.hacia ?? '').trim();
  if (!periodoId || !hacia) return NextResponse.json({ error: 'Faltan periodo_id y hacia.' }, { status: 400 });
  try {
    const periodo = await cambiarEstadoNominaOficina(admin.client, {
      periodoId,
      hacia,
      esAdmin: actorPuedeAprobarContratacion(acceso.actor),
      actorId: acceso.userId ?? null,
    });
    // Al aprobar se genera el asiento contable en ese momento. La nómina aprobada ya no se puede modificar.
    const asiento = hacia === 'aprobado' ? await generarAsientoAlAprobar(admin.client, 'oficina', periodoId, acceso.userId ?? null) : null;
    return NextResponse.json({ ok: true, periodo, asiento });
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'No se pudo cambiar el estado.';
    return NextResponse.json({ error: msg }, { status: /administrador/i.test(msg) ? 403 : 400 });
  }
}
