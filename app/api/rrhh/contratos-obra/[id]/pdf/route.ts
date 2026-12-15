import { NextResponse } from 'next/server';
import { requireAlgunPermisoWeb } from '@/lib/auth/requirePermisoRoute';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';

export const runtime = 'nodejs';

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> | { id: string } }) {
  const acceso = await requireAlgunPermisoWeb(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const raw = ctx.params;
  const id = String((raw instanceof Promise ? await raw : raw).id ?? '').trim();
  if (!id) return NextResponse.json({ error: 'id requerido' }, { status: 400 });

  const { data: row, error } = await admin.client
    .from('ci_contratos_empleado_obra')
    .select('id,storage_path_firmado,storage_path_borrador,laboral_pdf_storage_path,datos_trabajador')
    .eq('id', id)
    .maybeSingle();
  if (error || !row) return NextResponse.json({ error: error?.message ?? 'No encontrado' }, { status: 404 });
  const r = row as unknown as {
    storage_path_firmado?: string | null;
    storage_path_borrador?: string | null;
    laboral_pdf_storage_path?: string | null;
    datos_trabajador?: { cedula?: string } | null;
  };
  const path =
    (r.storage_path_firmado ?? '').trim() ||
    (r.storage_path_borrador ?? '').trim() ||
    (r.laboral_pdf_storage_path ?? '').trim();
  if (!path) return NextResponse.json({ error: 'Sin PDF archivado' }, { status: 404 });
  const dl = await admin.client.storage.from('contratos').download(path);
  if (dl.error || !dl.data) {
    return NextResponse.json({ error: dl.error?.message ?? 'No se pudo leer el PDF' }, { status: 500 });
  }
  const buf = Buffer.from(await dl.data.arrayBuffer());
  const ced = (r.datos_trabajador?.cedula ?? id).replace(/[^A-Za-z0-9-]/g, '_');
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="contrato-${ced}.pdf"`,
    },
  });
}
