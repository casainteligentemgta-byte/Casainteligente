import { NextResponse } from 'next/server';
import { liquidacionPorEnlace } from '../_token';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const v = await liquidacionPorEnlace(req);
  if (!v.ok) return v.response;
  if (v.liq.estado_firma === 'generado' || v.liq.estado_firma === 'enviado') {
    await v.admin.client
      .from('rrhh_liquidaciones')
      .update({ estado_firma: 'visto', visto_at: new Date().toISOString() } as never)
      .eq('id', v.liq.id);
  }
  return NextResponse.json({ ok: true });
}
