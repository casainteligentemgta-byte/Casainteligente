import { NextResponse } from 'next/server';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import {
  accesoRrhhObra,
  consentimientoEnFicha,
  fotoReferenciaFicha,
  resolverSitio,
  respuestaErrorDb,
  trabajadoresDelSitio,
  urlFirmada,
} from '@/lib/rrhh/asistenciaFacial/server';

export const dynamic = 'force-dynamic';

/** Trabajadores de la obra con su estado de registro facial, consentimiento y PIN. */
export async function GET(req: Request) {
  const sesionPermiso = await requireAlgunPermisoWebO503(['equipo.gestionar', 'procura.solicitar', 'almacen.despacho']);
  if (!sesionPermiso.ok) return sesionPermiso.response;
  const url = new URL(req.url);
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const db = (admin.client as any);
  const s = await resolverSitio(db, {
    obraId: url.searchParams.get('obra_id'),
    proyectoId: url.searchParams.get('proyecto_id'),
  });
  if (!s.sitio) return NextResponse.json({ error: s.error ?? 'Sitio no válido' }, { status: 400 });
  const acc = await accesoRrhhObra(s.sitio.proyecto_id);
  if (!acc.ok) return acc.response;

  const trabajadores = await trabajadoresDelSitio(db, s.sitio.proyecto_id);
  const ids = trabajadores.map((t) => t.id);
  const rostros = ids.length
    ? await db
        .from('rrhh_asistencia_rostros')
        .select('empleado_id,origen,consentimiento,consentimiento_at,foto_path,updated_at,dimension')
        .in('empleado_id', ids)
        .eq('activo', true)
    : { data: [], error: null };
  if (rostros.error) return respuestaErrorDb(rostros.error);
  const pins = ids.length ? await db.from('rrhh_asistencia_pin').select('empleado_id,updated_at').in('empleado_id', ids) : { data: [] };
  const porR = new Map(((rostros.data ?? []) as Array<Record<string, unknown>>).map((r) => [String(r.empleado_id), r]));
  const porP = new Map(((pins.data ?? []) as Array<Record<string, unknown>>).map((r) => [String(r.empleado_id), r]));

  const filas = [];
  for (const t of trabajadores) {
    const r = porR.get(t.id);
    const foto = await fotoReferenciaFicha(db, t.id);
    filas.push({
      ...t,
      rostro: r
        ? {
            origen: r.origen,
            consentimiento: Boolean(r.consentimiento),
            consentimiento_at: r.consentimiento_at,
            actualizado_at: r.updated_at,
            foto_url: await urlFirmada(db, r.foto_path as string | null),
          }
        : null,
      consentimiento_ficha: await consentimientoEnFicha(db, t.id),
      foto_ficha: foto ? { origen: foto.origen, url: foto.url } : null,
      tiene_pin: porP.has(t.id),
    });
  }
  return NextResponse.json({ sitio: s.sitio, trabajadores: filas });
}
