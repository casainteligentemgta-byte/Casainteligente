import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { enviarAuditoriaCanalDiaria } from '@/lib/compras/auditoriaCanalDiaria';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

function isAuthorized(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  return req.headers.get('authorization') === `Bearer ${secret}`;
}

/**
 * Resumen diario de auditoría del canal de facturas por Telegram, a los administradores.
 * Horario (vercel.json): 12:00 UTC = 08:00 Caracas. No envía nada si no hay nada que reportar.
 */
async function ejecutar(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  }
  try {
    const horas = Number(req.nextUrl.searchParams.get('horas') ?? '');
    const result = await enviarAuditoriaCanalDiaria(createSupabaseAdminClient(), {
      horasAtascada: Number.isFinite(horas) && horas > 0 ? horas : undefined,
    });
    const { resumen, ...resto } = result;
    return NextResponse.json({
      ok: true,
      ...resto,
      conteos: {
        atascadas: resumen.atascadas.length,
        errores_nuevos: resumen.erroresNuevos.length,
        sin_numero: resumen.sinNumero.length,
        eliminadas: resumen.eliminadas.length,
      },
      notas: resumen.notas,
    });
  } catch (err) {
    console.error('[cron/auditoria-canal-diaria]', err);
    const message = err instanceof Error ? err.message : 'Error en auditoría diaria del canal';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  return ejecutar(req);
}

export async function POST(req: NextRequest) {
  return ejecutar(req);
}
