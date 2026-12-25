import { NextResponse } from 'next/server';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { lunesDeSemanaIso } from '@/lib/nomina/semanaIsoNomina';
import { accesoRrhhObra, resolverSitio, respuestaErrorDb } from '@/lib/rrhh/asistenciaFacial/server';
import { celdaAFila, construirPlanilla, obtenerOCrearPlanilla, type CeldaPlanilla } from '@/lib/rrhh/asistenciaFacial/planillaServer';

export const dynamic = 'force-dynamic';

/**
 * Aprobar (viernes) o reabrir la planilla semanal.
 * Al aprobar se congelan las celdas y se vuelcan a rrhh_asistencias_diarias, que es lo que
 * la nómina semanal de obra usa para prefijar días, horas extra, feriados y descansos trabajados.
 */
export async function POST(req: Request) {
  const sesionPermiso = await requireAlgunPermisoWebO503(['equipo.gestionar', 'procura.solicitar', 'almacen.despacho']);
  if (!sesionPermiso.ok) return sesionPermiso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const db = (admin.client as any);
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const s = await resolverSitio(db, {
    obraId: body.obra_id ? String(body.obra_id) : null,
    proyectoId: body.proyecto_id ? String(body.proyecto_id) : null,
  });
  if (!s.sitio) return NextResponse.json({ error: s.error ?? 'Sitio no válido' }, { status: 400 });
  const acc = await accesoRrhhObra(s.sitio.proyecto_id);
  if (!acc.ok) return acc.response;
  const semana = lunesDeSemanaIso(String(body.semana ?? new Date().toISOString().slice(0, 10)));
  const p = await obtenerOCrearPlanilla(db, s.sitio.proyecto_id, s.sitio.obra_id, semana);
  if (!p.planilla) return respuestaErrorDb(p.error ?? null);
  const accion = String(body.accion ?? '');

  if (accion === 'reabrir') {
    if (p.planilla.estado !== 'aprobada') return NextResponse.json({ ok: true });
    const { error } = await db
      .from('rrhh_asistencia_planillas')
      .update({ estado: 'borrador', reabierta_por: acc.userId ?? null, reabierta_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq('id', p.planilla.id);
    if (error) return respuestaErrorDb(error);
    await db.from('rrhh_asistencia_planilla_auditoria').insert({
      planilla_id: p.planilla.id,
      accion: 'reabrir',
      motivo: body.motivo ? String(body.motivo).slice(0, 500) : null,
      actor_id: acc.userId ?? null,
    });
    return NextResponse.json({ ok: true });
  }

  if (accion !== 'aprobar') return NextResponse.json({ error: 'Acción no reconocida' }, { status: 400 });
  if (p.planilla.estado === 'aprobada') return NextResponse.json({ ok: true, ya_aprobada: true });

  const r = await construirPlanilla(db, p.planilla);
  if ('error' in r && r.error) return respuestaErrorDb(r.error);
  const datos = r as { trabajadores: Array<{ id: string; dias: CeldaPlanilla[] }> };

  const incompletos = datos.trabajadores.flatMap((t) => t.dias.filter((d) => d.incompleto || d.revisar));
  if (incompletos.length && body.forzar !== true) {
    return NextResponse.json(
      { error: `Hay ${incompletos.length} día(s) con marcación incompleta o pendiente de revisión. Corríjalos o apruebe de todos modos.`, incompletos: incompletos.length },
      { status: 409 },
    );
  }

  const celdas = datos.trabajadores.flatMap((t) => t.dias);
  if (celdas.length) {
    const up = await db
      .from('rrhh_asistencia_planilla_dias')
      .upsert(celdas.map((c) => celdaAFila(p.planilla!.id, c)), { onConflict: 'planilla_id,empleado_id,fecha' });
    if (up.error) return respuestaErrorDb(up.error);
  }

  const diarias = celdas
    .filter((c) => !(c.estado === 'ausente' && c.tipo_dia !== 'laborable'))
    .map((c) => ({
      empleado_id: c.empleado_id,
      proyecto_id: s.sitio!.proyecto_id,
      obra_id: s.sitio!.obra_id,
      fecha: c.fecha,
      estado: c.estado,
      primera_entrada: c.primera_entrada,
      ultima_salida: c.ultima_salida,
      horas_efectivas: c.horas_trabajadas,
      horas_extra: c.horas_extra,
      feriado: c.tipo_dia === 'feriado',
      nota: c.nota,
      origen: 'planilla',
      registrado_por: acc.userId ?? null,
      updated_at: new Date().toISOString(),
    }));
  if (diarias.length) {
    const up2 = await db.from('rrhh_asistencias_diarias').upsert(diarias, { onConflict: 'empleado_id,sitio_id,fecha' });
    if (up2.error) return respuestaErrorDb(up2.error);
  }

  const { error } = await db
    .from('rrhh_asistencia_planillas')
    .update({ estado: 'aprobada', aprobada_por: acc.userId ?? null, aprobada_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq('id', p.planilla.id);
  if (error) return respuestaErrorDb(error);
  await db.from('rrhh_asistencia_planilla_auditoria').insert({
    planilla_id: p.planilla.id,
    accion: 'aprobar',
    despues: { dias_volcados: diarias.length, forzado: body.forzar === true },
    actor_id: acc.userId ?? null,
  });
  return NextResponse.json({ ok: true, dias_volcados: diarias.length });
}
