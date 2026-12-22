import { NextResponse } from 'next/server';
import { reciboPorEnlace } from '../_token';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  const v = await reciboPorEnlace(req);
  if (!v.ok) return v.response;
  if (String(v.recibo.estado) === 'firmado') {
    return NextResponse.json({ error: 'Este recibo ya está firmado.' }, { status: 409 });
  }
  let body: { nota?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  const nota = String(body.nota ?? '').trim();
  if (nota.length < 8) {
    return NextResponse.json({ error: 'Describa la observación (mínimo 8 caracteres).' }, { status: 400 });
  }
  const { error } = await v.admin.client
    .from('ci_nomina_obra_recibos')
    .update({
      estado: 'observado',
      observacion_nota: nota.slice(0, 2000),
      observado_at: new Date().toISOString(),
    } as never)
    .eq('id', v.recibo.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, estado: 'observado' });
}
