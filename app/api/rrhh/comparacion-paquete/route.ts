import { NextResponse } from 'next/server';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { compararPaqueteGrupo, compararPaqueteTrabajador, empleadosDeNomina } from '@/lib/nomina/comparacionPaquete';

export const dynamic = 'force-dynamic';

/**
 * GET comparación paquete vs convención / LOTTT.
 * ?empleado_id=&fecha=AAAA-MM-DD
 * ?origen=obra|oficina&periodo_id=&fecha=
 * ?empleados=id,id&fecha=
 */
export async function GET(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const url = new URL(req.url);
  const fecha = (url.searchParams.get('fecha') || new Date().toISOString().slice(0, 10)).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return NextResponse.json({ error: 'Fecha inválida.' }, { status: 400 });
  const entidadId = url.searchParams.get('entidad_id') || null;
  const empleadoId = url.searchParams.get('empleado_id');
  try {
    if (empleadoId) {
      const fila = await compararPaqueteTrabajador(admin.client, empleadoId, fecha, entidadId);
      return NextResponse.json({ fila });
    }
    let ids: string[] = [];
    const origen = url.searchParams.get('origen');
    const periodoId = url.searchParams.get('periodo_id');
    if ((origen === 'obra' || origen === 'oficina') && periodoId) {
      ids = await empleadosDeNomina(admin.client, origen, periodoId);
    } else if (url.searchParams.get('empleados')) {
      ids = String(url.searchParams.get('empleados')).split(',').map((s) => s.trim()).filter(Boolean);
    }
    const grupo = await compararPaqueteGrupo(admin.client, ids, fecha, entidadId);
    return NextResponse.json({ grupo });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Error' }, { status: 500 });
  }
}
