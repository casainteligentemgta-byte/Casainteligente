import { NextResponse } from 'next/server';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { lunesDeSemanaIso } from '@/lib/nomina/semanaIsoNomina';
import { accesoRrhhObra, resolverSitio, respuestaErrorDb, urlFirmada } from '@/lib/rrhh/asistenciaFacial/server';
import { construirPlanilla, obtenerOCrearPlanilla, type CeldaPlanilla } from '@/lib/rrhh/asistenciaFacial/planillaServer';
import { tipoDeDia, type EstadoDia } from '@/lib/rrhh/asistenciaFacial/motorHoras';
import { feriadosActivos } from '@/lib/rrhh/asistenciaFacial/server';

export const dynamic = 'force-dynamic';

const ESTADOS: EstadoDia[] = ['presente', 'ausente', 'permiso', 'reposo', 'falta_injustificada'];

export async function GET(req: Request) {
  const sesionPermiso = await requireAlgunPermisoWebO503(['equipo.gestionar', 'procura.solicitar', 'almacen.despacho']);
  if (!sesionPermiso.ok) return sesionPermiso.response;
  const url = new URL(req.url);
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const db = (admin.client as any);
  const s = await resolverSitio(db, {
    obraId: url.searchParams.get('obra_id'),
    proyectoId: url.searchParams.get('proyecto_id'),
  });
  if (!s.sitio) return NextResponse.json({ error: s.error ?? 'Sitio no válido' }, { status: 400 });
  const acc = await accesoRrhhObra(s.sitio.proyecto_id);
  if (!acc.ok) return acc.response;
  const semana = lunesDeSemanaIso(url.searchParams.get('semana') ?? new Date().toISOString().slice(0, 10));
  const p = await obtenerOCrearPlanilla(db, s.sitio.proyecto_id, s.sitio.obra_id, semana);
  if (!p.planilla) return respuestaErrorDb(p.error ?? null);
  const r = await construirPlanilla(db, p.planilla);
  if ('error' in r && r.error) return respuestaErrorDb(r.error);

  const pendientes = await db
    .from('rrhh_asistencia_marcajes')
    .select('id,empleado_id,tipo,marcado_en,metodo,motivo_revision,foto_path,fecha_local')
    .eq('proyecto_id', s.sitio.proyecto_id)
    .eq('revision_estado', 'pendiente')
    .order('marcado_en', { ascending: false })
    .limit(200);
  const rev = [];
  for (const m of (pendientes.data ?? []) as Array<Record<string, unknown>>) {
    rev.push({ ...m, foto_url: await urlFirmada(db, m.foto_path as string | null) });
  }
  const auditoria = await db
    .from('rrhh_asistencia_planilla_auditoria')
    .select('id,empleado_id,fecha,accion,antes,despues,motivo,actor_id,created_at')
    .eq('planilla_id', p.planilla.id)
    .order('created_at', { ascending: false })
    .limit(100);

  return NextResponse.json({ sitio: s.sitio, ...r, revisiones: rev, auditoria: auditoria.data ?? [] });
}

/** Edita una celda (excepción) mientras la planilla está en borrador. Queda auditado. */
export async function PATCH(req: Request) {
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

  const empleadoId = String(body.empleado_id ?? '');
  const fecha = String(body.fecha ?? '').slice(0, 10);
  if (!empleadoId || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
    return NextResponse.json({ error: 'Faltan trabajador o fecha' }, { status: 400 });
  }
  const p = await obtenerOCrearPlanilla(db, s.sitio.proyecto_id, s.sitio.obra_id, fecha);
  if (!p.planilla) return respuestaErrorDb(p.error ?? null);
  if (p.planilla.estado === 'aprobada') {
    return NextResponse.json({ error: 'La planilla ya está aprobada. Reábrala para corregir.' }, { status: 409 });
  }
  const actual = await construirPlanilla(db, p.planilla);
  if ('error' in actual && actual.error) return respuestaErrorDb(actual.error);
  const fila = (actual as { trabajadores: Array<{ id: string; dias: CeldaPlanilla[] }> }).trabajadores.find((t) => t.id === empleadoId);
  const antes = fila?.dias.find((d) => d.fecha === fecha);
  if (!antes) return NextResponse.json({ error: 'Trabajador no pertenece a esta obra' }, { status: 404 });

  const feriados = await feriadosActivos(db, s.sitio.proyecto_id);
  const estadoRaw = String(body.estado ?? antes.estado) as EstadoDia;
  const estado = ESTADOS.includes(estadoRaw) ? estadoRaw : antes.estado;
  const horasExtra = body.horas_extra == null ? antes.horas_extra : Math.max(0, Math.min(16, Number(body.horas_extra) || 0));
  const horasNormales = body.horas_normales == null ? antes.horas_normales : Math.max(0, Math.min(24, Number(body.horas_normales) || 0));
  const tipo = tipoDeDia(fecha, new Set(feriados.keys()));

  const despues = {
    estado,
    horas_extra: Math.round(horasExtra * 100) / 100,
    horas_normales: estado === 'presente' ? Math.round(horasNormales * 100) / 100 : 0,
    nota: body.nota == null ? antes.nota : String(body.nota).slice(0, 500) || null,
  };

  const up = await db.from('rrhh_asistencia_planilla_dias').upsert(
    {
      planilla_id: p.planilla.id,
      empleado_id: empleadoId,
      fecha,
      estado: despues.estado,
      primera_entrada: antes.primera_entrada,
      ultima_salida: antes.ultima_salida,
      horas_trabajadas: antes.horas_trabajadas,
      horas_normales: despues.horas_normales,
      horas_extra: despues.horas_extra,
      tipo_dia: tipo,
      incompleto: false,
      revisar: false,
      editado: true,
      nota: despues.nota,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'planilla_id,empleado_id,fecha' },
  );
  if (up.error) return respuestaErrorDb(up.error);

  await db.from('rrhh_asistencia_planilla_auditoria').insert({
    planilla_id: p.planilla.id,
    empleado_id: empleadoId,
    fecha,
    accion: 'editar_celda',
    antes: { estado: antes.estado, horas_extra: antes.horas_extra, horas_normales: antes.horas_normales, nota: antes.nota },
    despues,
    motivo: body.motivo ? String(body.motivo).slice(0, 500) : null,
    actor_id: acc.userId ?? null,
  });
  return NextResponse.json({ ok: true });
}
