import { NextResponse } from 'next/server';
import { ESTADO_CONTRATO_OBRA } from '@/lib/contratos-obra/tipos';
import { contratoPorEnlace } from '../_token';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  const v = await contratoPorEnlace(req);
  if (!v.ok) return v.response;
  const ahora = new Date().toISOString();
  const avanzables = new Set([
    ESTADO_CONTRATO_OBRA.GENERADO,
    ESTADO_CONTRATO_OBRA.ENVIADO,
    'generado_pendiente',
  ]);
  const patch: Record<string, unknown> = { visto_at: ahora };
  if (avanzables.has(v.estado)) {
    patch.estado_contrato = ESTADO_CONTRATO_OBRA.VISTO;
  }
  await v.admin.client.from('ci_contratos_empleado_obra').update(patch as never).eq('id', v.contratoId);
  return NextResponse.json({ ok: true });
}
