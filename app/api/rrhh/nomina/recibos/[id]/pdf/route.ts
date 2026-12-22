import { NextResponse } from 'next/server';
import { requireAlgunPermisoWeb } from '@/lib/auth/requirePermisoRoute';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { bufferPdfReciboNomina } from '@/lib/nomina/pdfReciboBuffer';
import type { MetaReciboNomina } from '@/lib/nomina/ReciboNominaObraPdf';
import type { ResultadoSemanaObra } from '@/lib/nomina/calcularSemanaObra';
import { cargarEmpresa, cargarObra } from '@/lib/contratos-obra/mapearEntidadObra';
import { BUCKET_NOMINA_RECIBOS } from '@/lib/nomina/reciboMeta';
import { signedUrlRrhh } from '@/lib/storage/signedUrlRrhh';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: { id: string } };

export async function GET(req: Request, ctx: Ctx) {
  const acceso = await requireAlgunPermisoWeb(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const id = ctx.params.id?.trim() ?? '';
  if (!id) return NextResponse.json({ error: 'Falta id.' }, { status: 400 });

  const { data: rec, error } = await admin.client.from('ci_nomina_obra_recibos').select('*').eq('id', id).maybeSingle();
  if (error) return NextResponse.json({ error: error.message, hint: 'Migración 428 pendiente.' }, { status: 503 });
  if (!rec) return NextResponse.json({ error: 'Recibo no encontrado.' }, { status: 404 });
  const row = rec as Record<string, unknown>;
  const path = String(row.pdf_firmado_path || row.pdf_path || '');
  if (path) {
    const signed = await signedUrlRrhh(admin.client, `storage://${BUCKET_NOMINA_RECIBOS}/${path}`);
    if ('url' in signed && new URL(req.url).searchParams.get('redirect') === '1') {
      return NextResponse.redirect(signed.url);
    }
    const dl = await admin.client.storage.from(BUCKET_NOMINA_RECIBOS).download(path);
    if (dl.data) {
      const buf = Buffer.from(await dl.data.arrayBuffer());
      return new NextResponse(new Uint8Array(buf), {
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `inline; filename="recibo-${id.slice(0, 8)}.pdf"`,
        },
      });
    }
  }

  const { data: per } = await admin.client
    .from('ci_nomina_obra_periodos')
    .select('proyecto_id, semana_inicio, semana_fin, tasa_bcv_fecha, forma_pago')
    .eq('id', String(row.periodo_id))
    .maybeSingle();
  const p = (per ?? {}) as Record<string, unknown>;
  const { data: emp } = await admin.client
    .from('ci_empleados')
    .select('nombre_completo, cedula, documento, cargo_nombre, cargo_codigo, cargo_nivel')
    .eq('id', String(row.empleado_id))
    .maybeSingle();
  const e = (emp ?? {}) as Record<string, unknown>;
  const obra = p.proyecto_id ? await cargarObra(admin.client, String(p.proyecto_id)) : null;
  const empresa = obra?.entidadId ? await cargarEmpresa(admin.client, obra.entidadId) : null;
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
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="recibo-${id.slice(0, 8)}.pdf"`,
    },
  });
}
