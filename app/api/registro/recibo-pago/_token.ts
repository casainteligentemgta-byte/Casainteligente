import { NextResponse } from 'next/server';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';

export type ReciboNominaFila = {
  id: string;
  periodo_id: string;
  empleado_id: string;
  item_id?: string | null;
  estado: string;
  token: string;
  token_expires_at?: string | null;
  snapshot?: unknown;
  neto_usd?: number;
  neto_ves?: number;
  pdf_path?: string | null;
  pdf_firmado_path?: string | null;
  firma_png_path?: string | null;
  firma_at?: string | null;
  observacion_nota?: string | null;
};

export async function reciboPorEnlace(req: Request): Promise<
  | {
      ok: true;
      admin: ReturnType<typeof supabaseAdminForRoute> & { ok: true };
      recibo: ReciboNominaFila;
      token: string;
    }
  | { ok: false; response: NextResponse }
> {
  const url = new URL(req.url);
  let reciboId = (url.searchParams.get('recibo_id') ?? url.searchParams.get('id') ?? '').trim();
  let token = (url.searchParams.get('token') ?? '').trim();
  if (req.method !== 'GET') {
    try {
      const body = (await req.clone().json()) as { recibo_id?: string; id?: string; token?: string };
      reciboId = reciboId || String(body.recibo_id ?? body.id ?? '').trim();
      token = token || String(body.token ?? '').trim();
    } catch {
      /* body opcional */
    }
  }
  const pathId = url.pathname.split('/').filter(Boolean).pop() ?? '';
  if (!reciboId && /^[0-9a-f-]{36}$/i.test(pathId)) reciboId = pathId;
  if (!reciboId || !token) {
    return { ok: false, response: NextResponse.json({ error: 'recibo_id y token requeridos' }, { status: 400 }) };
  }
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return { ok: false, response: admin.response };

  const { data, error } = await admin.client
    .from('ci_nomina_obra_recibos')
    .select('*')
    .eq('id', reciboId)
    .maybeSingle();
  if (error) return { ok: false, response: NextResponse.json({ error: error.message }, { status: 500 }) };
  if (!data) return { ok: false, response: NextResponse.json({ error: 'Recibo no encontrado' }, { status: 404 }) };
  const row = data as ReciboNominaFila;
  if (String(row.token ?? '') !== token) {
    return { ok: false, response: NextResponse.json({ error: 'Token inválido' }, { status: 403 }) };
  }
  const exp = row.token_expires_at ? new Date(String(row.token_expires_at)) : null;
  if (exp && Date.now() > exp.getTime()) {
    return { ok: false, response: NextResponse.json({ error: 'El enlace ha expirado' }, { status: 410 }) };
  }
  return { ok: true, admin, recibo: row, token };
}

export function ipDeRequest(req: Request): string | null {
  const xf = req.headers.get('x-forwarded-for');
  if (xf) return xf.split(',')[0]?.trim() || null;
  return req.headers.get('x-real-ip');
}
