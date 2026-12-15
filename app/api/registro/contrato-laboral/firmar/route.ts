import { NextResponse } from 'next/server';
import { regenerarPdfContratoObra } from '@/lib/contratos-obra/generar';
import { ESTADO_CONTRATO_OBRA, type DatosTrabajadorContrato } from '@/lib/contratos-obra/tipos';
import { cedulaAuthCoincide } from '@/lib/talento/cedulaAuth';
import { contratoPorEnlace, ipDeRequest } from '../_token';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(req: Request) {
  const v = await contratoPorEnlace(req);
  if (!v.ok) return v.response;

  let body: {
    firma_png?: string;
    cedula_confirmacion?: string;
    consentimiento?: boolean;
  };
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

  const { data: row } = await v.admin.client
    .from('ci_contratos_empleado_obra')
    .select('datos_trabajador,estado_contrato,empleado_id')
    .eq('id', v.contratoId)
    .maybeSingle();
  const t = (row as unknown as { datos_trabajador?: DatosTrabajadorContrato } | null)?.datos_trabajador;
  const cedula = t?.cedula ?? '';
  const conf = String(body.cedula_confirmacion ?? '');
  if (!cedula || !cedulaAuthCoincide(cedula, conf)) {
    return NextResponse.json({ error: 'La cédula de confirmación no coincide.' }, { status: 400 });
  }

  const estado = String((row as unknown as { estado_contrato?: string } | null)?.estado_contrato ?? '');
  if (estado === ESTADO_CONTRATO_OBRA.CONTRAFIRMADO || estado === 'firmado_y_archivado') {
    return NextResponse.json({ error: 'Este contrato ya está cerrado.' }, { status: 409 });
  }

  const ahora = new Date().toISOString();
  const ip = ipDeRequest(req);
  const ua = req.headers.get('user-agent');
  const meta = {
    ip,
    user_agent: ua,
    cedula_confirmacion: conf,
    consentimiento: true,
    firmado_en: ahora,
  };

  const pngPath = `firmas/${v.contratoId}/trabajador.png`;
  const pngBuf = Buffer.from(firma.split(',')[1] ?? '', 'base64');
  await v.admin.client.storage.from('contratos').upload(pngPath, pngBuf, {
    contentType: 'image/png',
    upsert: true,
  });

  const regen = await regenerarPdfContratoObra(
    v.admin.client,
    v.contratoId,
    { trabajadorPngDataUrl: firma, notaHuellaFisica: true },
    'firmado',
  );
  if ('error' in regen) {
    return NextResponse.json({ error: regen.error }, { status: 500 });
  }

  const { error } = await v.admin.client
    .from('ci_contratos_empleado_obra')
    .update({
      estado_contrato: ESTADO_CONTRATO_OBRA.FIRMADO_POR_TRABAJADOR,
      aceptado_digital_at: ahora,
      obrero_aceptacion_contrato_at: ahora,
      consentimiento_lopd_at: ahora,
      firma_trabajador_at: ahora,
      firma_trabajador_png_path: pngPath,
      firma_trabajador_storage_path: regen.path,
      cedula_confirmacion: conf,
      firma_ip: ip,
      firma_user_agent: ua?.slice(0, 500) ?? null,
      metadatos_aceptacion: meta,
      obrero_aceptacion_cliente: meta,
      storage_path_firmado: regen.path,
      notificacion_rrhh_at: ahora,
    } as never)
    .eq('id', v.contratoId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await v.admin.client
    .from('ci_empleados')
    .update({
      firma_electronica_url: regen.path,
      firma_electronica_at: ahora,
    } as never)
    .eq('id', v.empleadoId);

  return NextResponse.json({ ok: true, firmado_en: ahora });
}
