import { NextResponse } from 'next/server';
import { contratoObreroPorToken } from '@/lib/talento/contratoObreroToken';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';

export async function contratoPorEnlace(req: Request): Promise<
  | { ok: true; admin: ReturnType<typeof supabaseAdminForRoute> & { ok: true }; contratoId: string; empleadoId: string; token: string; estado: string }
  | { ok: false; response: NextResponse }
> {
  const url = new URL(req.url);
  let contratoId = (url.searchParams.get('contrato_id') ?? '').trim();
  let token = (url.searchParams.get('token') ?? '').trim();
  if (req.method !== 'GET') {
    try {
      const body = (await req.clone().json()) as { contrato_id?: string; token?: string };
      contratoId = contratoId || String(body.contrato_id ?? '').trim();
      token = token || String(body.token ?? '').trim();
    } catch {
      /* body opcional */
    }
  }
  if (!contratoId || !token) {
    return { ok: false, response: NextResponse.json({ error: 'contrato_id y token requeridos' }, { status: 400 }) };
  }
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return { ok: false, response: admin.response };
  const v = await contratoObreroPorToken(admin.client, contratoId, token);
  if (!v.ok) return { ok: false, response: NextResponse.json({ error: v.error }, { status: v.status }) };
  return {
    ok: true,
    admin,
    contratoId: v.contratoId,
    empleadoId: v.empleadoId,
    token,
    estado: v.estadoContrato,
  };
}

export function ipDeRequest(req: Request): string | null {
  const xf = req.headers.get('x-forwarded-for');
  if (xf) return xf.split(',')[0]?.trim() || null;
  return req.headers.get('x-real-ip');
}
