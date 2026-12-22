import { NextResponse } from 'next/server';
import { requireAlgunPermisoWeb } from '@/lib/auth/requirePermisoRoute';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { bufferExcelNominaPeriodo } from '@/lib/nomina/excelResumenNomina';
import { resumirNominaPeriodo } from '@/lib/nomina/resumenNominaPeriodo';
import { esResultadoCompleto } from '@/lib/nomina/reciboMeta';
import { cargarObra } from '@/lib/contratos-obra/mapearEntidadObra';
import type { ResultadoNominaCompleta } from '@/lib/nomina/calcularNominaCompleta';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  const acceso = await requireAlgunPermisoWeb(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;

  let body: { periodo_id?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  const periodoId = String(body.periodo_id ?? '').trim();
  if (!periodoId) return NextResponse.json({ error: 'Falta periodo_id.' }, { status: 400 });

  const { data: per, error: ePer } = await admin.client
    .from('ci_nomina_obra_periodos')
    .select('id, proyecto_id, semana_inicio, semana_fin, tasa_bcv_pago, tasa_bcv_fecha')
    .eq('id', periodoId)
    .maybeSingle();
  if (ePer || !per) return NextResponse.json({ error: ePer?.message ?? 'Periodo no encontrado.' }, { status: 404 });
  const p = per as Record<string, unknown>;
  const { data: recibos, error } = await admin.client
    .from('ci_nomina_obra_recibos')
    .select('empleado_id, estado, snapshot, neto_usd, neto_ves')
    .eq('periodo_id', periodoId);
  if (error) return NextResponse.json({ error: error.message, hint: 'Migración 428 pendiente.' }, { status: 503 });

  const calcs: ResultadoNominaCompleta[] = [];
  const filas = [];
  for (const r of recibos ?? []) {
    const rec = r as Record<string, unknown>;
    const snap = rec.snapshot;
    const { data: emp } = await admin.client
      .from('ci_empleados')
      .select('nombre_completo, cedula, documento, cargo_nombre')
      .eq('id', String(rec.empleado_id))
      .maybeSingle();
    const e = (emp ?? {}) as Record<string, unknown>;
    if (esResultadoCompleto(snap)) {
      calcs.push(snap);
      filas.push({
        trabajador: String(e.nombre_completo ?? ''),
        cedula: String(e.cedula ?? e.documento ?? ''),
        oficio: snap.oficio.denominacion,
        dias: snap.diasLaborados,
        asignacionesUsd: snap.brutoUsd,
        deduccionesUsd: snap.deducciones.totalTrabajadorUsd,
        netoUsd: snap.netoUsd,
        netoVes: snap.netoVes,
        estado: String(rec.estado ?? ''),
      });
    }
  }
  const resumen = resumirNominaPeriodo(calcs, {
    tasaBcvPago: Number(p.tasa_bcv_pago ?? 0),
    tasaBcvFecha: p.tasa_bcv_fecha ? String(p.tasa_bcv_fecha) : null,
  });
  const obra = p.proyecto_id ? await cargarObra(admin.client, String(p.proyecto_id)) : null;
  const buf = bufferExcelNominaPeriodo({
    resumen,
    filas,
    obra: obra?.nombre ?? '',
    semanaInicio: String(p.semana_inicio ?? ''),
    semanaFin: String(p.semana_fin ?? ''),
  });
  return new NextResponse(new Uint8Array(buf), {
    status: 200,
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="resumen-nomina-${periodoId.slice(0, 8)}.xlsx"`,
    },
  });
}
