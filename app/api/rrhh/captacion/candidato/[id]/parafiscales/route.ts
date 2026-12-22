import { NextResponse } from 'next/server';
import { requireAlgunPermisoWeb } from '@/lib/auth/requirePermisoRoute';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';

export const dynamic = 'force-dynamic';

const ORGANISMOS = new Set(['IVSS', 'FAOV', 'INCES']);
const ESTADOS = new Set(['pendiente', 'inscrito', 'no_aplica']);

type Ctx = { params: { id: string } };

export async function POST(req: Request, ctx: Ctx) {
  const acceso = await requireAlgunPermisoWeb(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const empleadoId = (ctx.params.id ?? '').trim();

  let body: { organismo?: string; estado?: string; numero?: string; fecha?: string; soporte_path?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  const organismo = String(body.organismo ?? '').toUpperCase();
  const estado = String(body.estado ?? '').trim();
  if (!ORGANISMOS.has(organismo) || !ESTADOS.has(estado)) {
    return NextResponse.json({ error: 'Organismo o estado no válido' }, { status: 400 });
  }

  const patch: Record<string, unknown> = {
    empleado_id: empleadoId,
    organismo,
    estado,
    numero: (body.numero ?? '').trim() || null,
    fecha: (body.fecha ?? '').trim() || null,
    updated_at: new Date().toISOString(),
  };
  if (body.soporte_path !== undefined) {
    patch.soporte_path = String(body.soporte_path ?? '').trim() || null;
  }

  const { error } = await admin.client.from('rrhh_inscripciones_parafiscales').upsert(patch as never, {
    onConflict: 'empleado_id,organismo',
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
