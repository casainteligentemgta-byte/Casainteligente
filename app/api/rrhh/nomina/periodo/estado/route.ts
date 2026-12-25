import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { requireAlgunPermisoWeb } from '@/lib/auth/requirePermisoRoute';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { actorPuedeAprobarContratacion } from '@/lib/rrhh/captacion/aprobacion';
import {
  transicionPermitida,
  periodoCongelado,
} from '@/lib/nomina/cicloPeriodoNomina';
import { generarRecibosDelPeriodo } from '@/lib/nomina/generarRecibosPeriodo';
import { generarAsientoAlAprobar } from '@/lib/nomina/asientoNominaServer';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(req: Request) {
  const acceso = await requireAlgunPermisoWeb(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;

  let body: { periodo_id?: string; hacia?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  const periodoId = String(body.periodo_id ?? '').trim();
  const hacia = String(body.hacia ?? '').trim();
  if (!periodoId || !hacia) {
    return NextResponse.json({ error: 'Faltan periodo_id y hacia.' }, { status: 400 });
  }

  const esAdmin = actorPuedeAprobarContratacion(acceso.actor);
  const admin = supabaseAdminForRoute();
  const db = admin.ok ? admin.client : await createClient();

  const { data: per, error } = await db
    .from('ci_nomina_obra_periodos')
    .select('id, estado, tasa_bcv_pago')
    .eq('id', periodoId)
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  if (!per) return NextResponse.json({ error: 'Periodo no encontrado.' }, { status: 404 });

  const desde = String((per as { estado?: string }).estado ?? 'borrador');
  const ok = transicionPermitida(desde, hacia, { esAdmin });
  if (!ok.ok) return NextResponse.json({ error: ok.error }, { status: 403 });

  const patch: Record<string, unknown> = { estado: hacia };
  if (hacia === 'aprobado') {
    patch.aprobado_por = acceso.userId;
    patch.aprobado_at = new Date().toISOString();
    patch.tasa_congelada = true;
  }
  if (periodoCongelado(hacia)) patch.tasa_congelada = true;

  const { error: eUp } = await db.from('ci_nomina_obra_periodos').update(patch).eq('id', periodoId);
  if (eUp) return NextResponse.json({ error: eUp.message }, { status: 400 });

  let recibos = 0;
  if (hacia === 'aprobado') {
    try {
      const gen = await generarRecibosDelPeriodo(db, periodoId);
      recibos = gen.length;
    } catch (e) {
      return NextResponse.json(
        {
          ok: true,
          estado: hacia,
          warning: e instanceof Error ? e.message : 'Periodo aprobado; no se generaron recibos (¿migración 428?).',
        },
        { status: 200 },
      );
    }
  }

  // Al aprobar se genera el asiento contable en ese momento (los recibos y la tasa ya quedan congelados arriba).
  let asiento: { ok: boolean; numero?: number | null; aviso?: string } | null = null;
  if (hacia === 'aprobado') asiento = await generarAsientoAlAprobar(db, 'obra', periodoId, acceso.userId ?? null);

  return NextResponse.json({ ok: true, estado: hacia, recibos_generados: recibos, asiento });
}
