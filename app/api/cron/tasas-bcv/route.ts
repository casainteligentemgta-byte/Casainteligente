import { NextResponse } from 'next/server';
import { sincronizarTasasInteresBcv } from '@/lib/nomina/bcvPrestacionesTasasSync';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function authorizeCron(req: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const auth = req.headers.get('authorization')?.trim();
  if (auth === `Bearer ${secret}`) return true;
  if (req.headers.get('x-cron-secret')?.trim() === secret) return true;
  if (req.headers.get('cron-secret')?.trim() === secret) return true;
  return false;
}

/**
 * Carga automática de las tasas BCV de intereses sobre prestaciones sociales (rrhh_tasas_interes_bcv).
 * Horario: todos los días 11:45 UTC (07:45 Caracas). El BCV publica la tasa de un mes durante el mes
 * siguiente (a veces con semanas de retraso), así que la revisión diaria hace de reintento hasta que
 * aparezca el mes nuevo. La primera ejecución carga también el histórico (backfill desde 1997).
 * Seguridad: Authorization Bearer CRON_SECRET (o x-cron-secret / cron-secret).
 */
export async function GET(req: Request) {
  if (!authorizeCron(req)) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  }
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  try {
    const r = await sincronizarTasasInteresBcv(admin.client);
    return NextResponse.json(r);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Error al sincronizar tasas de interés BCV';
    console.error('[cron tasas-bcv]', err);
    return NextResponse.json({ ok: false, error: msg }, { status: 502 });
  }
}

export async function POST(req: Request) {
  return GET(req);
}
