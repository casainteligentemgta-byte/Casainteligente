import { NextResponse } from 'next/server';
import * as XLSX from 'xlsx';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { netoPorTrabajador, registrarPagoNomina, type OrigenNomina } from '@/lib/nomina/asientoNominaServer';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const origenOk = (v: unknown): v is OrigenNomina => v === 'obra' || v === 'oficina';

/** GET ?origen=obra|oficina&periodo_id=&formato=xlsx — lista de neto a pagar. */
export async function GET(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const url = new URL(req.url);
  const origen = url.searchParams.get('origen');
  const periodoId = url.searchParams.get('periodo_id') ?? '';
  if (!origenOk(origen) || !periodoId) return NextResponse.json({ error: 'Falta la nómina.' }, { status: 400 });
  const filas = await netoPorTrabajador(admin.client, origen, periodoId);
  if (url.searchParams.get('formato') === 'json') return NextResponse.json({ filas });
  const aoa: Array<Array<string | number>> = [['Trabajador', 'Cédula', 'Neto a pagar (Bs.)', 'Neto a pagar (USD)']];
  for (const f of filas) aoa.push([f.nombre, f.cedula, f.neto_ves, f.neto_usd]);
  aoa.push(['Total', '', filas.reduce((a, f) => a + f.neto_ves, 0), filas.reduce((a, f) => a + f.neto_usd, 0)]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Neto a pagar');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': 'attachment; filename="neto-a-pagar.xlsx"',
    },
  });
}

/** POST { origen, periodo_id, fecha_pago, instrumento, referencia } — registra el pago y genera su asiento. */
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
  const origen = b.origen;
  const periodoId = String(b.periodo_id ?? '');
  const fechaPago = String(b.fecha_pago ?? '').slice(0, 10);
  const instrumento = String(b.instrumento ?? '').trim();
  if (!origenOk(origen) || !periodoId) return NextResponse.json({ error: 'Falta la nómina.' }, { status: 400 });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaPago)) return NextResponse.json({ error: 'Indica la fecha de pago.' }, { status: 400 });
  if (!instrumento) return NextResponse.json({ error: 'Indica el instrumento (banco o cuenta).' }, { status: 400 });
  try {
    const pago = await registrarPagoNomina(admin.client, {
      origen,
      periodoId,
      fechaPago,
      instrumento,
      referencia: b.referencia ? String(b.referencia) : null,
    });
    return NextResponse.json({ ok: true, pago });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'No se pudo registrar el pago.' }, { status: 500 });
  }
}
