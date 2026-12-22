import { NextResponse } from 'next/server';
import { requireAlgunPermisoWeb } from '@/lib/auth/requirePermisoRoute';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { zipArchivos } from '@/lib/contratos-obra/zip';
import { bufferPdfReciboNomina } from '@/lib/nomina/pdfReciboBuffer';
import type { MetaReciboNomina } from '@/lib/nomina/ReciboNominaObraPdf';
import type { ResultadoSemanaObra } from '@/lib/nomina/calcularSemanaObra';
import { cargarEmpresa, cargarObra } from '@/lib/contratos-obra/mapearEntidadObra';
import { BUCKET_NOMINA_RECIBOS } from '@/lib/nomina/reciboMeta';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(req: Request) {
  const acceso = await requireAlgunPermisoWeb(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;

  let body: { periodo_id?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  const periodoId = String(body.periodo_id ?? '').trim();
  if (!periodoId) return NextResponse.json({ error: 'Falta periodo_id.' }, { status: 400 });

  const { data: per, error: ePer } = await admin.client
    .from('ci_nomina_obra_periodos')
    .select('id, proyecto_id, semana_inicio, semana_fin, tasa_bcv_fecha, forma_pago, estado')
    .eq('id', periodoId)
    .maybeSingle();
  if (ePer || !per) return NextResponse.json({ error: ePer?.message ?? 'Periodo no encontrado.' }, { status: 404 });
  const p = per as Record<string, unknown>;
  const { data: recibos, error } = await admin.client
    .from('ci_nomina_obra_recibos')
    .select('id, empleado_id, snapshot, pdf_firmado_path, pdf_path, neto_usd')
    .eq('periodo_id', periodoId);
  if (error) return NextResponse.json({ error: error.message, hint: 'Migración 428 pendiente.' }, { status: 503 });

  const obra = p.proyecto_id ? await cargarObra(admin.client, String(p.proyecto_id)) : null;
  const empresa = obra?.entidadId ? await cargarEmpresa(admin.client, obra.entidadId) : null;
  const files: Array<{ nombre: string; datos: Buffer }> = [];

  for (const r of recibos ?? []) {
    const rec = r as Record<string, unknown>;
    const path = String(rec.pdf_firmado_path || rec.pdf_path || '');
    if (path) {
      const dl = await admin.client.storage.from(BUCKET_NOMINA_RECIBOS).download(path);
      if (dl.data) {
        files.push({
          nombre: `recibo-${String(rec.empleado_id).slice(0, 8)}.pdf`,
          datos: Buffer.from(await dl.data.arrayBuffer()),
        });
        continue;
      }
    }
    const { data: emp } = await admin.client
      .from('ci_empleados')
      .select('nombre_completo, cedula, documento, cargo_nombre, cargo_codigo')
      .eq('id', String(rec.empleado_id))
      .maybeSingle();
    const e = (emp ?? {}) as Record<string, unknown>;
    const snap = rec.snapshot as ResultadoSemanaObra | null;
    if (!snap) continue;
    const meta: MetaReciboNomina = {
      cara: 'legal',
      empresa: empresa?.razonSocial ?? 'Entidad de trabajo',
      empresaRif: empresa?.rif,
      obra: obra?.nombre ?? '',
      trabajadorNombre: String(e.nombre_completo ?? ''),
      trabajadorCedula: String(e.cedula ?? e.documento ?? ''),
      cargoOficio: [e.cargo_codigo, e.cargo_nombre].filter(Boolean).join(' '),
      semanaInicio: String(p.semana_inicio ?? ''),
      semanaFin: String(p.semana_fin ?? ''),
      formaPago: String(p.forma_pago ?? ''),
      tasaBcvFecha: p.tasa_bcv_fecha ? String(p.tasa_bcv_fecha) : null,
    };
    const buf = await bufferPdfReciboNomina(meta, snap);
    const ced = String(e.cedula ?? e.documento ?? rec.empleado_id).replace(/\s/g, '');
    files.push({ nombre: `recibo-${ced}.pdf`, datos: buf });
  }

  if (!files.length) return NextResponse.json({ error: 'No hay PDF para empaquetar.' }, { status: 404 });
  const zip = zipArchivos(files);
  return new NextResponse(new Uint8Array(zip), {
    status: 200,
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="recibos-${periodoId.slice(0, 8)}.zip"`,
    },
  });
}
