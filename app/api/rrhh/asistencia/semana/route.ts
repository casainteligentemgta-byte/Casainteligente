import { NextResponse } from 'next/server';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { actorPuedeRegistrarAsistencia } from '@/lib/rrhh/asistencia/permisoAsistencia';
import { esErrorTablaAsistencia, HINT_MIGRACION_427 } from '@/lib/rrhh/asistencia/estados';
import { esEstadoAsistencia } from '@/lib/rrhh/asistencia/estados';
import { prefillDiasNominaDesdeAsistencia } from '@/lib/rrhh/asistencia/prefillNomina';
import { fechasDeSemanaIso, resumirSemanaEmpleado, type MarcaResumen } from '@/lib/rrhh/asistencia/resumenSemanal';
import { listarTrabajadoresActivosSitio, resolverSitioAsistencia } from '@/lib/rrhh/asistencia/server';
import { domingoDeSemanaIso, lunesDeSemanaIso } from '@/lib/nomina/semanaIsoNomina';
import { cargarFeriadosLaborales } from '@/lib/rrhh/feriadosLaborales';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';

export const dynamic = 'force-dynamic';

async function accesoAsistencia(proyectoId: string | null) {
  const sesion = await requireAlgunPermisoWebO503(['equipo.gestionar', 'procura.solicitar', 'almacen.despacho']);
  if (!sesion.ok) return sesion;
  if (!actorPuedeRegistrarAsistencia(sesion.actor, proyectoId)) {
    return {
      ok: false as const,
      response: NextResponse.json({ error: 'No tiene permiso para ver asistencia de esta obra' }, { status: 403 }),
    };
  }
  return sesion;
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const obraId = url.searchParams.get('obra_id');
  const proyectoIdParam = url.searchParams.get('proyecto_id');
  const lunes = lunesDeSemanaIso(url.searchParams.get('semana') ?? new Date().toISOString().slice(0, 10));
  const domingo = domingoDeSemanaIso(lunes);

  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const sitioRes = await resolverSitioAsistencia(admin.client, { obraId, proyectoId: proyectoIdParam });
  if (!sitioRes.sitio) {
    return NextResponse.json({ error: sitioRes.error ?? 'Sitio no válido' }, { status: 400 });
  }
  const sitio = sitioRes.sitio;
  const acceso = await accesoAsistencia(sitio.proyecto_id);
  if (!acceso.ok) return acceso.response;

  const trabajadores = await listarTrabajadoresActivosSitio(admin.client, sitio.proyecto_id);

  let q = admin.client
    .from('rrhh_asistencias_diarias')
    .select('empleado_id,fecha,estado,horas_extra,horas_nocturnas,nocturno,feriado')
    .eq('proyecto_id', sitio.proyecto_id)
    .gte('fecha', lunes)
    .lte('fecha', domingo);
  if (sitio.obra_id) q = q.eq('obra_id', sitio.obra_id);

  const { data, error } = await q;
  if (error && esErrorTablaAsistencia(error.message)) {
    return NextResponse.json({ error: error.message, hint: HINT_MIGRACION_427 }, { status: 503 });
  }
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const marcas: MarcaResumen[] = ((data ?? []) as Array<Record<string, unknown>>).map((m) => {
    const estadoRaw = String(m.estado);
    return {
      empleado_id: String(m.empleado_id),
      fecha: String(m.fecha).slice(0, 10),
      estado: esEstadoAsistencia(estadoRaw) ? estadoRaw : 'ausente',
      horas_extra: Number(m.horas_extra) || 0,
      horas_nocturnas: Number(m.horas_nocturnas) || 0,
      nocturno: Boolean(m.nocturno),
      feriado: Boolean(m.feriado),
    };
  });

  // Misma lista de feriados que la planilla de asistencia (por defecto solo LOTTT art. 184).
  const politicaFeriados = await cargarFeriadosLaborales(admin.client, { proyectoId: sitio.proyecto_id });
  const feriados = new Set(Array.from(politicaFeriados.feriados.keys()));
  const resumenes = trabajadores.map((t) => resumirSemanaEmpleado(t.id, lunes, marcas, feriados));
  const prefill = prefillDiasNominaDesdeAsistencia({
    empleadoIds: trabajadores.map((t) => t.id),
    resumenes,
    defaultDias: 5,
  });

  return NextResponse.json({
    sitio,
    semana_inicio: lunes,
    semana_fin: domingo,
    fechas: fechasDeSemanaIso(lunes),
    trabajadores: trabajadores.map((t) => ({
      ...t,
      resumen: resumenes.find((r) => r.empleado_id === t.id) ?? null,
      prefill: prefill.find((p) => p.empleado_id === t.id) ?? null,
    })),
  });
}
