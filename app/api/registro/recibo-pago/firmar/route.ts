import { NextResponse } from 'next/server';
import { reciboPorEnlace, ipDeRequest } from '../_token';
import { cedulaAuthCoincide } from '@/lib/talento/cedulaAuth';
import { bufferPdfReciboNomina } from '@/lib/nomina/pdfReciboBuffer';
import type { MetaReciboNomina } from '@/lib/nomina/ReciboNominaObraPdf';
import type { ResultadoSemanaObra } from '@/lib/nomina/calcularSemanaObra';
import { cargarEmpresa, cargarObra } from '@/lib/contratos-obra/mapearEntidadObra';
import { BUCKET_NOMINA_RECIBOS, pathFirmaRecibo, pathPdfRecibo } from '@/lib/nomina/reciboMeta';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(req: Request) {
  const v = await reciboPorEnlace(req);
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
  if (String(v.recibo.estado) === 'firmado') {
    return NextResponse.json({ error: 'Este recibo ya está firmado.' }, { status: 409 });
  }

  const { data: emp } = await v.admin.client
    .from('ci_empleados')
    .select('nombre_completo, cedula, documento, cargo_nombre, cargo_codigo, cargo_nivel')
    .eq('id', v.recibo.empleado_id)
    .maybeSingle();
  const e = (emp ?? {}) as Record<string, unknown>;
  const cedula = String(e.cedula ?? e.documento ?? '');
  const conf = String(body.cedula_confirmacion ?? '');
  if (!cedula || !cedulaAuthCoincide(cedula, conf)) {
    return NextResponse.json({ error: 'La cédula de confirmación no coincide.' }, { status: 400 });
  }

  const { data: per } = await v.admin.client
    .from('ci_nomina_obra_periodos')
    .select('proyecto_id, semana_inicio, semana_fin, tasa_bcv_fecha, forma_pago')
    .eq('id', v.recibo.periodo_id)
    .maybeSingle();
  const p = (per ?? {}) as Record<string, unknown>;
  const obra = p.proyecto_id ? await cargarObra(v.admin.client, String(p.proyecto_id)) : null;
  const empresa = obra?.entidadId ? await cargarEmpresa(v.admin.client, obra.entidadId) : null;
  const snap = v.recibo.snapshot as ResultadoSemanaObra | null;
  if (!snap) return NextResponse.json({ error: 'El recibo no tiene cálculo.' }, { status: 404 });

  const ahora = new Date().toISOString();
  const ip = ipDeRequest(req);
  const ua = req.headers.get('user-agent');
  const periodoId = String(v.recibo.periodo_id);
  const reciboId = String(v.recibo.id);
  const pngPath = pathFirmaRecibo(periodoId, reciboId);
  const pdfPath = pathPdfRecibo(periodoId, reciboId, true);
  const pngBuf = Buffer.from(firma.split(',')[1] ?? '', 'base64');
  await v.admin.client.storage.from(BUCKET_NOMINA_RECIBOS).upload(pngPath, pngBuf, {
    contentType: 'image/png',
    upsert: true,
  });

  const meta: MetaReciboNomina = {
    cara: 'legal',
    empresa: empresa?.razonSocial ?? 'Entidad de trabajo',
    empresaRif: empresa?.rif,
    obra: obra?.nombre ?? '',
    trabajadorNombre: String(e.nombre_completo ?? ''),
    trabajadorCedula: cedula,
    cargoOficio: [e.cargo_codigo, e.cargo_nombre].filter(Boolean).join(' '),
    nivelTabulador: e.cargo_nivel != null ? Number(e.cargo_nivel) : snap.oficio.nivel,
    semanaInicio: String(p.semana_inicio ?? ''),
    semanaFin: String(p.semana_fin ?? ''),
    formaPago: String(p.forma_pago ?? ''),
    tasaBcvFecha: p.tasa_bcv_fecha ? String(p.tasa_bcv_fecha) : null,
    firmanteNombre: String(e.nombre_completo ?? ''),
    firmaPngDataUrl: firma,
  };
  const pdfBuf = await bufferPdfReciboNomina(meta, snap);
  await v.admin.client.storage.from(BUCKET_NOMINA_RECIBOS).upload(pdfPath, pdfBuf, {
    contentType: 'application/pdf',
    upsert: true,
  });

  const { error } = await v.admin.client
    .from('ci_nomina_obra_recibos')
    .update({
      estado: 'firmado',
      firma_png_path: pngPath,
      pdf_firmado_path: pdfPath,
      firma_at: ahora,
      firma_ip: ip,
      firma_user_agent: ua?.slice(0, 500) ?? null,
      cedula_confirmacion: conf,
      consentimiento_at: ahora,
    } as never)
    .eq('id', reciboId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, firmado_en: ahora });
}
