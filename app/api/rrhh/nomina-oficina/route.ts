import { NextResponse } from 'next/server';
import { requireAlgunPermisoWeb } from '@/lib/auth/requirePermisoRoute';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { bufferExcelNominaOficina, calcularNominaOficina } from '@/lib/nomina/nominaOficinaServer';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Nómina del personal de oficina (LOTTT).
 * GET ?frecuencia=quincenal|semanal|mensual&fecha=AAAA-MM-DD&entidad_id=...[&formato=excel]
 * Solo calcula (vista previa): no guarda ni cierra la nómina.
 */
export async function GET(req: Request) {
  const acceso = await requireAlgunPermisoWeb(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;

  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;

  const q = new URL(req.url).searchParams;
  try {
    const r = await calcularNominaOficina(admin.client, {
      frecuencia: q.get('frecuencia'),
      fecha: q.get('fecha'),
      entidadId: q.get('entidad_id'),
    });
    if (q.get('formato') === 'excel') {
      const buf = bufferExcelNominaOficina(r);
      const nombre = `nomina-oficina-${r.periodo.clave}.xlsx`;
      return new NextResponse(new Uint8Array(buf), {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="${nombre}"`,
          'Cache-Control': 'no-store',
        },
      });
    }
    return NextResponse.json(r, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'No se pudo calcular la nómina de oficina.';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
