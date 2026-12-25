import { NextResponse } from 'next/server';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { digitosCedula, normalizarCedulaRegistro } from '@/lib/rrhh/registroTrabajadores';
import { cargoPostulacionPorCodigo } from '@/lib/rrhh/postulaciones/cargosPostulacion';
import {
  buscarEnlace,
  enlaceVencido,
  hashIp,
  ipDeRequest,
  permitirIntento,
} from '@/lib/rrhh/postulaciones/postulacionesServer';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * GET /api/postulacion/[token]/cedula?cedula=V-12345678&cargo=5.1
 * Validación de duplicados en vivo. Solo responde sí/no; no revela nombres ni datos.
 */
export async function GET(req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const db = admin.client;

  const { enlace } = await buscarEnlace(db, token);
  if (!enlace || !enlace.activo || enlaceVencido(enlace)) return NextResponse.json({ error: 'Enlace no válido' }, { status: 404 });

  const ipHash = hashIp(ipDeRequest(req));
  if (!(await permitirIntento(db, ipHash, 'cedula', 40, 10))) {
    return NextResponse.json({ error: 'Demasiadas consultas. Espera unos minutos.' }, { status: 429 });
  }

  const q = new URL(req.url).searchParams;
  const { cedula } = normalizarCedulaRegistro(String(q.get('cedula') ?? ''));
  const dig = digitosCedula(cedula);
  if (!cedula || dig.length < 5) return NextResponse.json({ valida: false });
  const cargo = cargoPostulacionPorCodigo(q.get('cargo'));

  const { data: previas } = await db
    .from('rrhh_postulaciones')
    .select('cargo_codigo,estado')
    .eq('cedula_digitos', dig)
    .neq('estado', 'rechazada')
    .limit(20);
  const ya = ((previas ?? []) as Array<{ cargo_codigo: string }>).some((p) => !cargo || p.cargo_codigo === cargo.codigo);

  return NextResponse.json(
    { valida: true, cedula, ya_postulado: ya },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
