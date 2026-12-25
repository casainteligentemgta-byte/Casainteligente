import { NextResponse } from 'next/server';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { parsearPush } from '@/lib/rrhh/asistenciaFacial/hikvision';
import { dispositivoAutenticado, registrarEventosHikvision, secretoDeRequest } from '@/lib/rrhh/asistenciaFacial/hikvisionServer';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Push de la terminal Hikvision (HTTP Listening / Alarm Server).
 * URL a configurar en el equipo: https://<dominio>/api/asistencia/hikvision/<id>?s=<secreto>
 * El equipo espera HTTP 200; se responde 200 aunque el evento se ignore, para que no reintente en bucle.
 */
export async function POST(req: Request, { params }: { params: { dispositivoId: string } }) {
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const disp = await dispositivoAutenticado((admin.client as any), params.dispositivoId, secretoDeRequest(req));
  if (!disp) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

  const buf = Buffer.from(await req.arrayBuffer());
  if (buf.length > 4_000_000) return NextResponse.json({ error: 'Carga demasiado grande' }, { status: 413 });
  let parsed: ReturnType<typeof parsearPush>;
  try {
    parsed = parsearPush(buf, req.headers.get('content-type'));
  } catch {
    return NextResponse.json({ ok: true, ignorado: 'Formato no reconocido' });
  }
  if (!parsed.eventos.length) return NextResponse.json({ ok: true, ignorado: 'Sin evento de acceso' });
  const r = await registrarEventosHikvision((admin.client as any), disp, parsed.eventos, parsed.foto);
  return NextResponse.json({ ok: true, ...r });
}

/** Prueba de conexión desde el equipo o el navegador (no guarda nada). */
export async function GET(req: Request, { params }: { params: { dispositivoId: string } }) {
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const disp = await dispositivoAutenticado((admin.client as any), params.dispositivoId, secretoDeRequest(req));
  if (!disp) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  return NextResponse.json({ ok: true, dispositivo: disp.nombre });
}
