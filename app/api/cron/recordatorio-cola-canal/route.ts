import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { enviarRecordatorioColaCanal } from '@/lib/compras/recordatorioColaCanal';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

function isAuthorized(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const auth = req.headers.get('authorization')?.trim();
  if (auth === `Bearer ${secret}`) return true;
  if (req.headers.get('x-cron-secret')?.trim() === secret) return true;
  if (req.headers.get('cron-secret')?.trim() === secret) return true;
  return false;
}

/**
 * Recordatorio diario de documentos extraídos pendientes de confirmar en la cola del canal.
 * Horario (vercel.json): 12:10 UTC = 08:10 Caracas. No envía nada si la cola está vacía.
 * Destinatarios: administradores de Telegram (igual que la auditoría diaria).
 */
async function ejecutar(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  }
  try {
    const result = await enviarRecordatorioColaCanal(createSupabaseAdminClient());
    const { resumen, ...resto } = result;
    return NextResponse.json({
      ok: true,
      ...resto,
      conteos: {
        total: resumen.total,
        destacados_mas_2_dias: resumen.destacados.length,
        monto_bs: resumen.montoBs,
        monto_usd: resumen.montoUsd,
        sin_monto: resumen.sinMonto,
      },
    });
  } catch (err) {
    console.error('[cron/recordatorio-cola-canal]', err);
    const message = err instanceof Error ? err.message : 'Error en recordatorio de la cola del canal';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  return ejecutar(req);
}

export async function POST(req: NextRequest) {
  return ejecutar(req);
}
