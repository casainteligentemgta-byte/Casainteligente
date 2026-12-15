import { NextResponse } from 'next/server';
import { requireAlgunPermisoWeb } from '@/lib/auth/requirePermisoRoute';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { regenerarPdfContratoObra } from '@/lib/contratos-obra/generar';
import { ESTADO_CONTRATO_OBRA } from '@/lib/contratos-obra/tipos';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> | { id: string } }) {
  const acceso = await requireAlgunPermisoWeb(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const id = String(((ctx.params instanceof Promise ? await ctx.params : ctx.params) as { id: string }).id ?? '').trim();
  if (!id) return NextResponse.json({ error: 'id requerido' }, { status: 400 });

  let body: { firma_png?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  const firma = String(body.firma_png ?? '');
  if (!firma.startsWith('data:image/png;base64,')) {
    return NextResponse.json({ error: 'Falta la firma del representante.' }, { status: 400 });
  }

  const { data: row } = await admin.client
    .from('ci_contratos_empleado_obra')
    .select('estado_contrato,firma_trabajador_png_path')
    .eq('id', id)
    .maybeSingle();
  const estado = String((row as unknown as { estado_contrato?: string } | null)?.estado_contrato ?? '');
  if (estado !== ESTADO_CONTRATO_OBRA.FIRMADO_POR_TRABAJADOR && estado !== 'aceptado_digital' && estado !== 'firmado_electronico') {
    return NextResponse.json(
      { error: 'El trabajador debe firmar antes de la contrafirma.' },
      { status: 409 },
    );
  }

  let trabajadorPng: string | undefined;
  const pngPath = String(
    (row as unknown as { firma_trabajador_png_path?: string } | null)?.firma_trabajador_png_path ?? '',
  ).trim();
  if (pngPath) {
    const dl = await admin.client.storage.from('contratos').download(pngPath);
    if (!dl.error && dl.data) {
      const b = Buffer.from(await dl.data.arrayBuffer());
      trabajadorPng = `data:image/png;base64,${b.toString('base64')}`;
    }
  }

  const regen = await regenerarPdfContratoObra(
    admin.client,
    id,
    { representantePngDataUrl: firma, trabajadorPngDataUrl: trabajadorPng, notaHuellaFisica: true },
    'firmado',
  );
  if ('error' in regen) return NextResponse.json({ error: regen.error }, { status: 500 });

  const ahora = new Date().toISOString();
  const { error } = await admin.client
    .from('ci_contratos_empleado_obra')
    .update({
      estado_contrato: ESTADO_CONTRATO_OBRA.CONTRAFIRMADO,
      contrafirma_at: ahora,
      contrafirma_storage_path: regen.path,
      contrafirmado_por: acceso.userId,
      storage_path_firmado: regen.path,
    } as never)
    .eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
