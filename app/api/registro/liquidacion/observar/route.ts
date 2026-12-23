import { NextResponse } from 'next/server';
import { liquidacionPorEnlace } from '../_token';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const v = await liquidacionPorEnlace(req);
  if (!v.ok) return v.response;
  let body: { nota?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  const nota = String(body.nota ?? '').trim();
  if (nota.length < 3) return NextResponse.json({ error: 'Escribe tu observación.' }, { status: 400 });
  if (v.liq.estado_firma === 'firmado') {
    return NextResponse.json({ error: 'Esta liquidación ya está firmada.' }, { status: 409 });
  }
  const { error } = await v.admin.client
    .from('rrhh_liquidaciones')
    .update({ estado_firma: 'observado', observacion_nota: nota.slice(0, 2000), observado_at: new Date().toISOString() } as never)
    .eq('id', v.liq.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
