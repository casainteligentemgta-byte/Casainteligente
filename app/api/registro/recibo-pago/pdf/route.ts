import { NextResponse } from 'next/server';
import { reciboPorEnlace } from '../_token';
import { bufferPdfReciboNomina } from '@/lib/nomina/pdfReciboBuffer';
import type { MetaReciboNomina } from '@/lib/nomina/ReciboNominaObraPdf';
import type { ResultadoSemanaObra } from '@/lib/nomina/calcularSemanaObra';
import { cargarEmpresa, cargarObra } from '@/lib/contratos-obra/mapearEntidadObra';
import { BUCKET_NOMINA_RECIBOS } from '@/lib/nomina/reciboMeta';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const v = await reciboPorEnlace(req);
  if (!v.ok) return v.response;
  const row = v.recibo;
  const path = String(row.pdf_firmado_path || row.pdf_path || '');
  if (path) {
    const dl = await v.admin.client.storage.from(BUCKET_NOMINA_RECIBOS).download(path);
    if (dl.data) {
      const buf = Buffer.from(await dl.data.arrayBuffer());
      return new NextResponse(new Uint8Array(buf), {
        headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': 'inline; filename="recibo.pdf"' },
      });
    }
  }
  const { data: emp } = await v.admin.client
    .from('ci_empleados')
    .select('nombre_completo, cedula, documento, cargo_nombre, cargo_codigo, cargo_nivel')
    .eq('id', row.empleado_id)
    .maybeSingle();
  const e = (emp ?? {}) as Record<string, unknown>;
  const { data: per } = await v.admin.client
    .from('ci_nomina_obra_periodos')
    .select('proyecto_id, semana_inicio, semana_fin, tasa_bcv_fecha, forma_pago')
    .eq('id', row.periodo_id)
    .maybeSingle();
  const p = (per ?? {}) as Record<string, unknown>;
  const obra = p.proyecto_id ? await cargarObra(v.admin.client, String(p.proyecto_id)) : null;
  const empresa = obra?.entidadId ? await cargarEmpresa(v.admin.client, obra.entidadId) : null;
  const snap = row.snapshot as ResultadoSemanaObra | null;
  if (!snap) return NextResponse.json({ error: 'El recibo no tiene cálculo.' }, { status: 404 });
  const meta: MetaReciboNomina = {
    cara: 'legal',
    empresa: empresa?.razonSocial ?? 'Entidad de trabajo',
    empresaRif: empresa?.rif,
    obra: obra?.nombre ?? '',
    trabajadorNombre: String(e.nombre_completo ?? ''),
    trabajadorCedula: String(e.cedula ?? e.documento ?? ''),
    cargoOficio: [e.cargo_codigo, e.cargo_nombre].filter(Boolean).join(' '),
    nivelTabulador: e.cargo_nivel != null ? Number(e.cargo_nivel) : snap.oficio.nivel,
    semanaInicio: String(p.semana_inicio ?? ''),
    semanaFin: String(p.semana_fin ?? ''),
    formaPago: String(p.forma_pago ?? ''),
    tasaBcvFecha: p.tasa_bcv_fecha ? String(p.tasa_bcv_fecha) : null,
  };
  const buf = await bufferPdfReciboNomina(meta, snap);
  return new NextResponse(new Uint8Array(buf), {
    headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': 'inline; filename="recibo.pdf"' },
  });
}
