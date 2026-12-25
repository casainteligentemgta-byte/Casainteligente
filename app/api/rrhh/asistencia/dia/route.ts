import { NextResponse } from 'next/server';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { actorPuedeRegistrarAsistencia } from '@/lib/rrhh/asistencia/permisoAsistencia';
import { esEstadoAsistencia } from '@/lib/rrhh/asistencia/estados';
import { esErrorTablaAsistencia, HINT_MIGRACION_427 } from '@/lib/rrhh/asistencia/estados';
import {
  filaAsistenciaDesdeBody,
  listarTrabajadoresActivosSitio,
  resolverSitioAsistencia,
} from '@/lib/rrhh/asistencia/server';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { cargarFeriadosLaborales } from '@/lib/rrhh/feriadosLaborales';

export const dynamic = 'force-dynamic';

async function accesoAsistencia(proyectoId: string | null) {
  const sesion = await requireAlgunPermisoWebO503(['equipo.gestionar', 'procura.solicitar', 'almacen.despacho']);
  if (!sesion.ok) return sesion;
  if (!actorPuedeRegistrarAsistencia(sesion.actor, proyectoId)) {
    return {
      ok: false as const,
      response: NextResponse.json(
        { error: 'No tiene permiso para marcar asistencia en esta obra' },
        { status: 403 },
      ),
    };
  }
  return sesion;
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const obraId = url.searchParams.get('obra_id');
  const proyectoIdParam = url.searchParams.get('proyecto_id');
  const fecha = (url.searchParams.get('fecha') ?? new Date().toISOString().slice(0, 10)).slice(0, 10);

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

  let marcasQuery = admin.client
    .from('rrhh_asistencias_diarias')
    .select('*')
    .eq('fecha', fecha)
    .eq('proyecto_id', sitio.proyecto_id);
  if (sitio.obra_id) marcasQuery = marcasQuery.eq('obra_id', sitio.obra_id);

  const { data: marcas, error } = await marcasQuery;
  if (error && esErrorTablaAsistencia(error.message)) {
    return NextResponse.json({ error: error.message, hint: HINT_MIGRACION_427 }, { status: 503 });
  }
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const porEmpleado = new Map(
    ((marcas ?? []) as Array<{ empleado_id: string }>).map((m) => [m.empleado_id, m]),
  );

  const politicaFeriados = await cargarFeriadosLaborales(admin.client, { proyectoId: sitio.proyecto_id });
  return NextResponse.json({
    sitio,
    fecha,
    // Feriado según la lista configurada de la entidad (por defecto solo LOTTT art. 184).
    feriado: politicaFeriados.feriados.has(fecha),
    feriado_nombre: politicaFeriados.feriados.get(fecha) ?? null,
    fuente_feriados: politicaFeriados.fuente,
    trabajadores: trabajadores.map((t) => ({
      ...t,
      marca: porEmpleado.get(t.id) ?? null,
    })),
  });
}

export async function POST(req: Request) {
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }

  const sitioRes = await resolverSitioAsistencia(admin.client, {
    obraId: body.obra_id ? String(body.obra_id) : null,
    proyectoId: body.proyecto_id ? String(body.proyecto_id) : null,
  });
  if (!sitioRes.sitio) {
    return NextResponse.json({ error: sitioRes.error ?? 'Sitio no válido' }, { status: 400 });
  }
  const sitio = sitioRes.sitio;
  const acceso = await accesoAsistencia(sitio.proyecto_id);
  if (!acceso.ok) return acceso.response;

  const filasRaw = Array.isArray(body.marcas) ? (body.marcas as Record<string, unknown>[]) : [body];
  const filas = filasRaw
    .map((m) =>
      filaAsistenciaDesdeBody(
        { ...m, fecha: m.fecha ?? body.fecha, obra_id: sitio.obra_id, proyecto_id: sitio.proyecto_id },
        sitio,
        acceso.actor.userId ?? null,
      ),
    )
    .filter((f) => f.empleado_id && /^\d{4}-\d{2}-\d{2}$/.test(f.fecha) && esEstadoAsistencia(f.estado));

  if (!filas.length) {
    return NextResponse.json({ error: 'No hay marcas válidas' }, { status: 400 });
  }

  // La marca feriado se guarda según la lista configurada, no según lo que mande el teléfono.
  const politicaFeriados = await cargarFeriadosLaborales(admin.client, { proyectoId: sitio.proyecto_id });
  for (const f of filas) f.feriado = politicaFeriados.feriados.has(f.fecha);

  const { error } = await admin.client.from('rrhh_asistencias_diarias').upsert(filas as never, {
    onConflict: 'empleado_id,sitio_id,fecha',
  });
  if (error && esErrorTablaAsistencia(error.message)) {
    return NextResponse.json({ error: error.message, hint: HINT_MIGRACION_427 }, { status: 503 });
  }
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, count: filas.length });
}
