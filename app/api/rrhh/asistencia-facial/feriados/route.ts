import { NextResponse } from 'next/server';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { respuestaErrorDb } from '@/lib/rrhh/asistenciaFacial/server';

export const dynamic = 'force-dynamic';

async function rrhh() {
  return requireAlgunPermisoWebO503(['equipo.gestionar']);
}

export async function GET() {
  const s = await rrhh();
  if (!s.ok) return s.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const { data, error } = await (admin.client as any).from('rrhh_feriados').select('fecha,nombre,ambito,activo').order('fecha');
  if (error) return respuestaErrorDb(error);
  return NextResponse.json({ feriados: data ?? [] });
}

/** Agrega o actualiza un feriado: { fecha, nombre, ambito?, activo? } */
export async function POST(req: Request) {
  const s = await rrhh();
  if (!s.ok) return s.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const fecha = String(b.fecha ?? '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return NextResponse.json({ error: 'Fecha inválida' }, { status: 400 });
  const ambito = ['nacional', 'regional', 'contractual'].includes(String(b.ambito)) ? String(b.ambito) : 'nacional';
  const { error } = await (admin.client as any).from('rrhh_feriados').upsert({
    fecha,
    nombre: String(b.nombre ?? 'Feriado').slice(0, 120),
    ambito,
    activo: b.activo == null ? true : Boolean(b.activo),
  });
  if (error) return respuestaErrorDb(error);
  return NextResponse.json({ ok: true });
}
