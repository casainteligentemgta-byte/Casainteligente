import { NextResponse } from 'next/server';
import { reciboPorEnlace } from '../_token';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  const v = await reciboPorEnlace(req);
  if (!v.ok) return v.response;
  const estado = String(v.recibo.estado ?? '');
  if (estado === 'firmado' || estado === 'observado') {
    return NextResponse.json({ ok: true, estado });
  }
  const { error } = await v.admin.client
    .from('ci_nomina_obra_recibos')
    .update({
      estado: estado === 'generado' || estado === 'enviado' ? 'visto' : estado,
      visto_at: new Date().toISOString(),
    } as never)
    .eq('id', v.recibo.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, estado: 'visto' });
}
