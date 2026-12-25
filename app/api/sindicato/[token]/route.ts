import { NextResponse } from 'next/server';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { datosSindicato, enlaceSindicatoValido, registrarAccesoSindicato } from '@/lib/rrhh/asistenciaFacial/sindicatoServer';
import { ipDe } from '@/lib/rrhh/asistenciaFacial/server';

export const dynamic = 'force-dynamic';

export async function GET(req: Request, { params }: { params: { token: string } }) {
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const db = (admin.client as any);
  const v = await enlaceSindicatoValido(db, params.token);
  if (!v.enlace) {
    const msg =
      v.motivo === 'revocado'
        ? 'Este enlace fue revocado.'
        : v.motivo === 'vencido'
          ? 'Este enlace venció.'
          : 'Enlace no válido.';
    return NextResponse.json({ error: msg }, { status: 404 });
  }
  const semana = new URL(req.url).searchParams.get('semana');
  try {
    const datos = await datosSindicato(db, v.enlace, semana);
    await registrarAccesoSindicato(db, v.enlace, {
      ip: ipDe(req),
      userAgent: req.headers.get('user-agent'),
      semana: datos.semana_inicio,
    });
    return NextResponse.json(datos, { headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Error' }, { status: 500 });
  }
}
