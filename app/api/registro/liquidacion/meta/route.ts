import { NextResponse } from 'next/server';
import { liquidacionPorEnlace } from '../_token';
import { metaPdfLiquidacion } from '@/lib/nomina/liquidacionServer';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const v = await liquidacionPorEnlace(req);
  if (!v.ok) return v.response;
  const liq = v.liq;
  const meta = await metaPdfLiquidacion(v.admin.client, liq);
  const d = liq.detalle;
  return NextResponse.json({
    liquidacion_id: liq.id,
    estado: liq.estado,
    estado_firma: liq.estado_firma,
    nombre_completo: meta.trabajadorNombre,
    documento: meta.trabajadorCedula,
    empresa: meta.empresa,
    empresa_rif: meta.empresaRif,
    modalidad: liq.modalidad,
    modalidad_etiqueta: meta.modalidadEtiqueta,
    fecha_inicio: liq.fecha_inicio,
    fecha_fin: liq.fecha_fin,
    lineas: d?.lineas ?? [],
    leyenda: d?.leyenda ?? '',
    total_usd: liq.total_usd,
    total_ves: liq.total_ves,
    tasa_bcv: liq.tasa_bcv,
    tasa_bcv_fecha: liq.tasa_bcv_fecha,
    observacion_nota: liq.observacion_nota,
    firmado: liq.estado_firma === 'firmado',
    pdf_url:
      '/api/registro/liquidacion/pdf?liquidacion_id=' + encodeURIComponent(liq.id) + '&token=' + encodeURIComponent(v.token),
  });
}
