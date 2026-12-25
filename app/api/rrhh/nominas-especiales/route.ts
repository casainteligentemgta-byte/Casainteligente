import { NextResponse } from 'next/server';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { calcularNominaEspecial, esTipoNominaEspecial } from '@/lib/nomina/nominasEspeciales';

export const dynamic = 'force-dynamic';

export async function GET() {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const { data, error } = await admin.client.from('rrhh_nominas_especiales').select('*').order('fecha', { ascending: false }).limit(200);
  const { data: trabajadores } = await admin.client.from('ci_empleados').select('id, nombre_completo, cedula').order('nombre_completo').limit(3000);
  return NextResponse.json({ nominas: data ?? [], trabajadores: trabajadores ?? [], migracion_pendiente: Boolean(error && /rrhh_nominas_especiales/i.test(error.message)) });
}

/** POST { tipo, empleado_id, fecha, porcentaje_anticipo?, guardar? } */
export async function POST(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  let b: Record<string, unknown>;
  try {
    b = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  if (!esTipoNominaEspecial(b.tipo)) return NextResponse.json({ error: 'Tipo de nómina inválido.' }, { status: 400 });
  const fecha = String(b.fecha ?? new Date().toISOString().slice(0, 10)).slice(0, 10);
  try {
    const calc = await calcularNominaEspecial(admin.client, {
      tipo: b.tipo,
      empleadoId: String(b.empleado_id ?? ''),
      fecha,
      porcentajeAnticipo: b.porcentaje_anticipo == null ? null : Number(b.porcentaje_anticipo),
    });
    if (b.guardar === true) {
      const { error } = await admin.client.from('rrhh_nominas_especiales').insert({
        tipo: calc.tipo,
        empleado_id: calc.empleado_id,
        fecha,
        porcentaje_anticipo: b.porcentaje_anticipo == null ? null : Number(b.porcentaje_anticipo),
        modalidad: calc.modalidad,
        monto_usd: calc.monto_usd,
        monto_ves: calc.monto_ves,
        tasa_bcv: calc.tasa_bcv || null,
        detalle: { concepto: calc.concepto, lineas: calc.lineas, comparacion: calc.comparacion },
        estado: 'borrador',
      } as never);
      if (error) return NextResponse.json({ error: error.message, calculo: calc }, { status: 500 });
    }
    return NextResponse.json({ calculo: calc });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'No se pudo calcular.' }, { status: 400 });
  }
}
