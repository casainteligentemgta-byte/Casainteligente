import { NextResponse } from 'next/server';
import { reciboPorEnlace } from '../_token';
import { cargarEmpresa, cargarObra } from '@/lib/contratos-obra/mapearEntidadObra';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const v = await reciboPorEnlace(req);
  if (!v.ok) return v.response;
  const row = v.recibo;
  const { data: emp } = await v.admin.client
    .from('ci_empleados')
    .select('nombre_completo, cedula, documento, cargo_nombre, cargo_codigo')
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

  const url = new URL(req.url);
  const origin = `${url.protocol}//${url.host}`;
  const pdfUrl = `${origin}/api/registro/recibo-pago/pdf?recibo_id=${encodeURIComponent(String(row.id))}&token=${encodeURIComponent(v.token)}`;

  return NextResponse.json({
    recibo_id: row.id,
    estado: row.estado,
    nombre_completo: String(e.nombre_completo ?? ''),
    documento: String(e.cedula ?? e.documento ?? ''),
    empresa: empresa?.razonSocial ?? '',
    empresa_rif: empresa?.rif ?? '',
    obra: obra?.nombre ?? '',
    semana_inicio: p.semana_inicio ?? null,
    semana_fin: p.semana_fin ?? null,
    neto_usd: row.neto_usd,
    neto_ves: row.neto_ves,
    token_expires_at: row.token_expires_at,
    observacion_nota: row.observacion_nota ?? null,
    pdf_url: pdfUrl,
    firmado: Boolean(row.firma_at),
  });
}
