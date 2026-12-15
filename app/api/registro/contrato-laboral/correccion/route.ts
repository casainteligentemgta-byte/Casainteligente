import { NextResponse } from 'next/server';
import { ESTADO_CONTRATO_OBRA } from '@/lib/contratos-obra/tipos';
import { contratoPorEnlace } from '../_token';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  const v = await contratoPorEnlace(req);
  if (!v.ok) return v.response;
  let body: { mensaje?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  const mensaje = String(body.mensaje ?? '').trim();
  if (mensaje.length < 8) {
    return NextResponse.json({ error: 'Describa la corrección (mínimo 8 caracteres).' }, { status: 400 });
  }
  const ahora = new Date().toISOString();
  const { error } = await v.admin.client
    .from('ci_contratos_empleado_obra')
    .update({
      estado_contrato: ESTADO_CONTRATO_OBRA.CORRECCION_SOLICITADA,
      correccion_solicitada_at: ahora,
      correccion_mensaje: mensaje.slice(0, 2000),
    } as never)
    .eq('id', v.contratoId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
