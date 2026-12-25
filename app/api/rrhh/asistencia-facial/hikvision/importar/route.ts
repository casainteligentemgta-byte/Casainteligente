import { NextResponse } from 'next/server';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { accesoRrhhObra, respuestaErrorDb } from '@/lib/rrhh/asistenciaFacial/server';
import { parsearAcsEvent } from '@/lib/rrhh/asistenciaFacial/hikvision';
import { registrarEventosHikvision, type DispositivoRow } from '@/lib/rrhh/asistenciaFacial/hikvisionServer';

export const dynamic = 'force-dynamic';

/**
 * Importa la respuesta de POST /ISAPI/AccessControl/AcsEvent?format=json obtenida por
 * alguien en la red de la obra (la terminal normalmente no es accesible desde internet).
 * Body: { dispositivo_id, respuesta: <JSON de AcsEvent> }
 */
export async function POST(req: Request) {
  const sesionPermiso = await requireAlgunPermisoWebO503(['equipo.gestionar', 'procura.solicitar', 'almacen.despacho']);
  if (!sesionPermiso.ok) return sesionPermiso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const body = (await req.json().catch(() => ({}))) as { dispositivo_id?: string; respuesta?: unknown };
  const { data: d, error } = await (admin.client as any)
    .from('rrhh_asistencia_dispositivos')
    .select('id,proyecto_id,obra_id,nombre,activo,modo_tipo,zona_minutos,secreto_hash')
    .eq('id', String(body.dispositivo_id ?? ''))
    .maybeSingle();
  if (error) return respuestaErrorDb(error);
  if (!d) return NextResponse.json({ error: 'Dispositivo no encontrado' }, { status: 404 });
  const disp = d as DispositivoRow;
  const acc = await accesoRrhhObra(disp.proyecto_id);
  if (!acc.ok) return acc.response;
  let parsed: ReturnType<typeof parsearAcsEvent>;
  try {
    parsed = parsearAcsEvent(body.respuesta);
  } catch {
    return NextResponse.json({ error: 'La respuesta no es un JSON de AcsEvent válido' }, { status: 400 });
  }
  const r = await registrarEventosHikvision((admin.client as any), disp, parsed.eventos, null);
  return NextResponse.json({ ok: true, ...r, mas_resultados: parsed.masResultados });
}
