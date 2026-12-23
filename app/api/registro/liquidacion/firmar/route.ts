import { NextResponse } from 'next/server';
import { liquidacionPorEnlace, ipDeRequest } from '../_token';
import { cedulaAuthCoincide } from '@/lib/talento/cedulaAuth';
import {
  BUCKET_LIQUIDACIONES,
  bufferPdfLiquidacion,
  metaPdfLiquidacion,
  pathFirmaLiquidacion,
  pathPdfLiquidacion,
} from '@/lib/nomina/liquidacionServer';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(req: Request) {
  const v = await liquidacionPorEnlace(req);
  if (!v.ok) return v.response;
  let body: { firma_png?: string; cedula_confirmacion?: string; consentimiento?: boolean };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  if (!body.consentimiento) {
    return NextResponse.json(
      { error: 'Debe aceptar el consentimiento de tratamiento de datos personales.' },
      { status: 400 },
    );
  }
  const firma = String(body.firma_png ?? '');
  if (!firma.startsWith('data:image/png;base64,')) {
    return NextResponse.json({ error: 'Falta la firma en pantalla.' }, { status: 400 });
  }
  if (firma.length > 1_200_000) {
    return NextResponse.json({ error: 'La imagen de la firma es demasiado grande.' }, { status: 400 });
  }
  if (v.liq.estado_firma === 'firmado') {
    return NextResponse.json({ error: 'Esta liquidación ya está firmada.' }, { status: 409 });
  }
  const { data: emp } = await v.admin.client
    .from('ci_empleados')
    .select('cedula, documento')
    .eq('id', v.liq.empleado_id)
    .maybeSingle();
  const e = (emp ?? {}) as Record<string, unknown>;
  const cedula = String(e.cedula ?? e.documento ?? '');
  const conf = String(body.cedula_confirmacion ?? '');
  if (!cedula || !cedulaAuthCoincide(cedula, conf)) {
    return NextResponse.json({ error: 'La cédula de confirmación no coincide.' }, { status: 400 });
  }

  const ahora = new Date().toISOString();
  const id = v.liq.id;
  const pngPath = pathFirmaLiquidacion(id);
  const pdfPath = pathPdfLiquidacion(id, true);
  const pngBuf = Buffer.from(firma.split(',')[1] ?? '', 'base64');
  await v.admin.client.storage.from(BUCKET_LIQUIDACIONES).upload(pngPath, pngBuf, {
    contentType: 'image/png',
    upsert: true,
  });
  const meta = await metaPdfLiquidacion(v.admin.client, { ...v.liq, firma_at: ahora }, firma);
  const pdfBuf = await bufferPdfLiquidacion(meta, v.liq.detalle);
  await v.admin.client.storage.from(BUCKET_LIQUIDACIONES).upload(pdfPath, pdfBuf, {
    contentType: 'application/pdf',
    upsert: true,
  });
  const { error } = await v.admin.client
    .from('rrhh_liquidaciones')
    .update({
      estado_firma: 'firmado',
      firma_png_path: pngPath,
      pdf_firmado_path: pdfPath,
      firma_at: ahora,
      firma_ip: ipDeRequest(req),
      firma_user_agent: req.headers.get('user-agent')?.slice(0, 500) ?? null,
      cedula_confirmacion: conf,
      consentimiento_at: ahora,
    } as never)
    .eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, firmado_en: ahora });
}
