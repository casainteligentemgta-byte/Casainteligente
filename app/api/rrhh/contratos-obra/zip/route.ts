import { NextResponse } from 'next/server';
import { requireAlgunPermisoWeb } from '@/lib/auth/requirePermisoRoute';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { sanitizarNombrePdf } from '@/lib/contratos-obra/generar';
import { zipArchivos } from '@/lib/contratos-obra/zip';
import type { DatosTrabajadorContrato } from '@/lib/contratos-obra/tipos';

export const runtime = 'nodejs';
export const maxDuration = 120;

export async function GET(req: Request) {
  const acceso = await requireAlgunPermisoWeb(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const proyectoId = new URL(req.url).searchParams.get('proyecto_id')?.trim() ?? '';
  if (!proyectoId) return NextResponse.json({ error: 'proyecto_id requerido' }, { status: 400 });

  const { data: rows, error } = await admin.client
    .from('ci_contratos_empleado_obra')
    .select('id,storage_path_firmado,storage_path_borrador,laboral_pdf_storage_path,datos_trabajador')
    .eq('obra_id', proyectoId)
    .limit(200);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const files: Array<{ nombre: string; datos: Buffer }> = [];
  for (const r of rows ?? []) {
    const row = r as unknown as {
      id: string;
      storage_path_firmado?: string | null;
      storage_path_borrador?: string | null;
      laboral_pdf_storage_path?: string | null;
      datos_trabajador?: DatosTrabajadorContrato | null;
    };
    const path =
      (row.storage_path_firmado ?? '').trim() ||
      (row.storage_path_borrador ?? '').trim() ||
      (row.laboral_pdf_storage_path ?? '').trim();
    if (!path) continue;
    const dl = await admin.client.storage.from('contratos').download(path);
    if (dl.error || !dl.data) continue;
    const t = row.datos_trabajador;
    const nom = sanitizarNombrePdf(`${t?.apellido ?? ''}_${t?.nombre ?? ''}_${t?.cedula ?? row.id}`);
    files.push({ nombre: `${nom}.pdf`, datos: Buffer.from(await dl.data.arrayBuffer()) });
  }
  if (!files.length) return NextResponse.json({ error: 'No hay PDFs para esta obra.' }, { status: 404 });
  const zip = zipArchivos(files);
  return new NextResponse(new Uint8Array(zip), {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="contratos-obra-${proyectoId.slice(0, 8)}.zip"`,
    },
  });
}
