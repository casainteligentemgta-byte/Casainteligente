import { NextResponse } from 'next/server';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { accesoRrhhObra, respuestaErrorDb } from '@/lib/rrhh/asistenciaFacial/server';
import { descifrarSecreto } from '@/lib/rrhh/asistenciaFacial/cifradoDispositivo';
import { probarConexionHikvision } from '@/lib/rrhh/asistenciaFacial/hikvisionConexion';

export const dynamic = 'force-dynamic';
export const maxDuration = 20;

/** Prueba la conexión ISAPI con la terminal. Nunca devuelve la contraseña. */
export async function POST(req: Request) {
  const sesionPermiso = await requireAlgunPermisoWebO503(['equipo.gestionar', 'procura.solicitar', 'almacen.despacho']);
  if (!sesionPermiso.ok) return sesionPermiso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const id = String(body.id ?? '');
  if (!id) return NextResponse.json({ error: 'Falta el equipo' }, { status: 400 });
  const db = admin.client as any;
  const { data: d, error } = await db
    .from('rrhh_asistencia_dispositivos')
    .select('id,proyecto_id,host,puerto,usar_https,usuario,clave_cifrada')
    .eq('id', id)
    .maybeSingle();
  if (error) return respuestaErrorDb(error);
  if (!d) return NextResponse.json({ error: 'Equipo no encontrado' }, { status: 404 });
  const disp = d as {
    proyecto_id: string;
    host: string | null;
    puerto: number | null;
    usar_https: boolean | null;
    usuario: string | null;
    clave_cifrada: string | null;
  };
  const acc = await accesoRrhhObra(disp.proyecto_id);
  if (!acc.ok) return acc.response;
  if (!disp.host) return NextResponse.json({ error: 'Registre la IP o el host del equipo antes de probar la conexión.' }, { status: 400 });
  const clave = descifrarSecreto(disp.clave_cifrada);
  if (disp.clave_cifrada && clave == null) {
    return NextResponse.json({ error: 'No se pudo leer la contraseña guardada. Vuelva a escribirla y guarde el equipo.' }, { status: 409 });
  }
  const resultado = await probarConexionHikvision({
    host: disp.host,
    puerto: disp.puerto || 80,
    https: Boolean(disp.usar_https),
    usuario: disp.usuario || 'admin',
    clave: clave || '',
  });
  const ahora = new Date().toISOString();
  const { error: upErr } = await db
    .from('rrhh_asistencia_dispositivos')
    .update({
      ultima_prueba_at: ahora,
      ultima_prueba_ok: resultado.ok,
      ultima_prueba_mensaje: resultado.mensaje.slice(0, 300),
      updated_at: ahora,
    })
    .eq('id', id);
  if (upErr) return respuestaErrorDb(upErr);
  return NextResponse.json({
    ok: resultado.ok,
    mensaje: resultado.mensaje,
    modelo: resultado.modelo ?? null,
    ultima_prueba_at: ahora,
  });
}
