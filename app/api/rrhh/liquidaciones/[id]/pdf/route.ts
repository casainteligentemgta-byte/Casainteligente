import { NextResponse } from 'next/server';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import {
  BUCKET_LIQUIDACIONES,
  bufferPdfLiquidacion,
  metaPdfLiquidacion,
  type LiquidacionFila,
} from '@/lib/nomina/liquidacionServer';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;
type Ctx = { params: { id: string } };

export async function GET(_req: Request, ctx: Ctx) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const { data } = await admin.client.from('rrhh_liquidaciones').select('*').eq('id', ctx.params.id).maybeSingle();
  if (!data) return NextResponse.json({ error: 'Liquidación no encontrada' }, { status: 404 });
  const liq = data as LiquidacionFila;
  const headers = {
    'Content-Type': 'application/pdf',
    'Content-Disposition': 'inline; filename="liquidacion-' + liq.id.slice(0, 8) + '.pdf"',
    'Cache-Control': 'private, no-store',
  };
  if (liq.pdf_firmado_path) {
    const dl = await admin.client.storage.from(BUCKET_LIQUIDACIONES).download(liq.pdf_firmado_path);
    if (dl.data) return new NextResponse(new Uint8Array(await dl.data.arrayBuffer()), { headers });
  }
  const meta = await metaPdfLiquidacion(admin.client, liq);
  const buf = await bufferPdfLiquidacion(meta, liq.detalle);
  return new NextResponse(new Uint8Array(buf), { headers });
}
