import { NextResponse } from 'next/server';
import { liquidacionPorEnlace } from '../_token';
import {
  BUCKET_LIQUIDACIONES,
  bufferPdfLiquidacion,
  metaPdfLiquidacion,
} from '@/lib/nomina/liquidacionServer';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(req: Request) {
  const v = await liquidacionPorEnlace(req);
  if (!v.ok) return v.response;
  const headers = {
    'Content-Type': 'application/pdf',
    'Content-Disposition': 'inline; filename="liquidacion-' + v.liq.id.slice(0, 8) + '.pdf"',
    'Cache-Control': 'private, no-store',
  };
  if (v.liq.pdf_firmado_path) {
    const dl = await v.admin.client.storage.from(BUCKET_LIQUIDACIONES).download(v.liq.pdf_firmado_path);
    if (dl.data) return new NextResponse(new Uint8Array(await dl.data.arrayBuffer()), { headers });
  }
  const meta = await metaPdfLiquidacion(v.admin.client, v.liq);
  const buf = await bufferPdfLiquidacion(meta, v.liq.detalle);
  return new NextResponse(new Uint8Array(buf), { headers });
}
