import { NextResponse } from 'next/server';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import type { LiquidacionFila } from '@/lib/nomina/liquidacionServer';

export async function liquidacionPorEnlace(req: Request): Promise<
  | { ok: true; admin: ReturnType<typeof supabaseAdminForRoute> & { ok: true }; liq: LiquidacionFila; token: string }
  | { ok: false; response: NextResponse }
> {
  const url = new URL(req.url);
  let id = (url.searchParams.get('liquidacion_id') ?? url.searchParams.get('id') ?? '').trim();
  let token = (url.searchParams.get('token') ?? '').trim();
  if (req.method !== 'GET') {
    try {
      const body = (await req.clone().json()) as { liquidacion_id?: string; id?: string; token?: string };
      id = id || String(body.liquidacion_id ?? body.id ?? '').trim();
      token = token || String(body.token ?? '').trim();
    } catch {
      /* body opcional */
    }
  }
  if (!id || !token) {
    return { ok: false, response: NextResponse.json({ error: 'liquidacion_id y token requeridos' }, { status: 400 }) };
  }
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return { ok: false, response: admin.response };
  const { data, error } = await admin.client.from('rrhh_liquidaciones').select('*').eq('id', id).maybeSingle();
  if (error) return { ok: false, response: NextResponse.json({ error: error.message }, { status: 500 }) };
  if (!data) return { ok: false, response: NextResponse.json({ error: 'Liquidación no encontrada' }, { status: 404 }) };
  const row = data as LiquidacionFila;
  if (!row.token || String(row.token) !== token) {
    return { ok: false, response: NextResponse.json({ error: 'Token inválido' }, { status: 403 }) };
  }
  if (row.estado === 'anulada') {
    return { ok: false, response: NextResponse.json({ error: 'Esta liquidación fue anulada.' }, { status: 410 }) };
  }
  const exp = row.token_expires_at ? new Date(String(row.token_expires_at)) : null;
  if (exp && Date.now() > exp.getTime() && row.estado_firma !== 'firmado') {
    return { ok: false, response: NextResponse.json({ error: 'El enlace ha expirado' }, { status: 410 }) };
  }
  return { ok: true, admin, liq: row, token };
}

export function ipDeRequest(req: Request): string | null {
  const xf = req.headers.get('x-forwarded-for');
  if (xf) return xf.split(',')[0]?.trim() || null;
  return req.headers.get('x-real-ip');
}
