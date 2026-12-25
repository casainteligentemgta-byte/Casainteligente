import type { SupabaseClient } from '@supabase/supabase-js';
import { esFeriadoBancarioVE } from '@/lib/finanzas/feriadosBancariosVE';
import { esEstadoAsistencia, type EstadoAsistencia } from '@/lib/rrhh/asistencia/estados';

export type SitioAsistencia = {
  proyecto_id: string;
  obra_id: string | null;
  obra_nombre: string | null;
  proyecto_nombre: string | null;
  entidad_id: string | null;
};

export async function resolverSitioAsistencia(
  db: SupabaseClient,
  opts: { obraId?: string | null; proyectoId?: string | null },
): Promise<{ sitio: SitioAsistencia | null; error?: string }> {
  const obraId = (opts.obraId ?? '').trim();
  const proyectoId = (opts.proyectoId ?? '').trim();

  if (obraId) {
    const { data, error } = await db
      .from('obras')
      .select('id,nombre,proyecto_id')
      .eq('id', obraId)
      .maybeSingle();
    if (error) return { sitio: null, error: error.message };
    if (!data) return { sitio: null, error: 'Obra no encontrada' };
    const row = data as { id: string; nombre?: string | null; proyecto_id?: string | null };
    let entidadId: string | null = null;
    let proyectoNombre: string | null = null;
    const pid = String(row.proyecto_id ?? '').trim();
    if (pid) {
      const { data: pr } = await db.from('ci_proyectos').select('id,nombre,entidad_id').eq('id', pid).maybeSingle();
      const p = pr as { nombre?: string; entidad_id?: string } | null;
      entidadId = p?.entidad_id ?? null;
      proyectoNombre = p?.nombre ?? null;
    }
    if (!pid) return { sitio: null, error: 'Esa obra no tiene proyecto asociado' };
    return {
      sitio: {
        proyecto_id: pid,
        obra_id: row.id,
        obra_nombre: row.nombre ?? null,
        proyecto_nombre: proyectoNombre,
        entidad_id: entidadId,
      },
    };
  }

  if (proyectoId) {
    const { data, error } = await db
      .from('ci_proyectos')
      .select('id,nombre,entidad_id')
      .eq('id', proyectoId)
      .maybeSingle();
    if (error) return { sitio: null, error: error.message };
    if (!data) return { sitio: null, error: 'Proyecto no encontrado' };
    const p = data as { id: string; nombre?: string; entidad_id?: string };
    return {
      sitio: {
        proyecto_id: p.id,
        obra_id: null,
        obra_nombre: p.nombre ?? null,
        proyecto_nombre: p.nombre ?? null,
        entidad_id: p.entidad_id ?? null,
      },
    };
  }

  return { sitio: null, error: 'Falta obra_id o proyecto_id' };
}

const BAJA = new Set(['baja', 'inactivo', 'retirado', 'egresado', 'desvinculado']);

export async function listarTrabajadoresActivosSitio(
  db: SupabaseClient,
  proyectoId: string,
): Promise<Array<{
  id: string;
  nombre: string;
  cedula: string;
  oficio: string;
  estatus: string | null;
}>> {
  const ids = new Set<string>();

  const emp = await db
    .from('ci_empleados')
    .select('id,nombre_completo,cedula,documento,cargo_nombre,cargo_codigo,estado,estatus,proyecto_modulo_id')
    .eq('proyecto_modulo_id', proyectoId)
    .limit(800);
  for (const r of (emp.data ?? []) as Array<Record<string, unknown>>) {
    const estado = String(r.estado ?? '').toLowerCase();
    if (BAJA.has(estado) || String(r.estatus ?? '') === 'no_disponible') continue;
    ids.add(String(r.id));
  }

  const contratos = await db
    .from('ci_contratos_empleado_obra')
    .select('empleado_id,obra_id,estado_contrato')
    .eq('obra_id', proyectoId)
    .limit(800);
  if (!contratos.error) {
    for (const r of (contratos.data ?? []) as Array<{ empleado_id?: string }>) {
      if (r.empleado_id) ids.add(String(r.empleado_id));
    }
  }

  if (ids.size === 0) return [];
  const { data } = await db
    .from('ci_empleados')
    .select('id,nombre_completo,cedula,documento,cargo_nombre,cargo_codigo,estado,estatus')
    .in('id', Array.from(ids))
    .order('nombre_completo', { ascending: true })
    .limit(800);

  // Obreros de confianza: van en la nómina de la entidad, no en la de la obra.
  const confianza = new Set<string>();
  const fic = await db.from('rrhh_liquidacion_trabajador').select('empleado_id,nomina_ambito').in('empleado_id', Array.from(ids)).eq('nomina_ambito', 'entidad');
  if (!fic.error) for (const f of (fic.data ?? []) as Array<{ empleado_id: string }>) confianza.add(String(f.empleado_id));

  return ((data ?? []) as Array<Record<string, unknown>>)
    .filter((r) => !confianza.has(String(r.id)))
    .filter((r) => !BAJA.has(String(r.estado ?? '').toLowerCase()))
    .map((r) => ({
      id: String(r.id),
      nombre: String(r.nombre_completo ?? '').trim() || 'Sin nombre',
      cedula: String(r.cedula ?? r.documento ?? '').trim(),
      oficio: [r.cargo_codigo, r.cargo_nombre].filter(Boolean).join(' ').trim(),
      estatus: r.estatus != null ? String(r.estatus) : null,
    }));
}

export function filaAsistenciaDesdeBody(body: Record<string, unknown>, sitio: SitioAsistencia, actorId: string | null) {
  const estadoRaw = String(body.estado ?? 'presente').trim();
  const estado: EstadoAsistencia = esEstadoAsistencia(estadoRaw) ? estadoRaw : 'presente';
  const fecha = String(body.fecha ?? '').slice(0, 10);
  return {
    empleado_id: String(body.empleado_id ?? '').trim(),
    obra_id: sitio.obra_id,
    proyecto_id: sitio.proyecto_id,
    fecha,
    estado,
    primera_entrada: body.primera_entrada ? String(body.primera_entrada) : null,
    ultima_salida: body.ultima_salida ? String(body.ultima_salida) : null,
    horas_extra: Math.max(0, Number(body.horas_extra) || 0),
    horas_nocturnas: Math.max(0, Number(body.horas_nocturnas) || 0),
    nocturno: Boolean(body.nocturno),
    feriado: body.feriado == null ? esFeriadoBancarioVE(fecha) : Boolean(body.feriado),
    nota: String(body.nota ?? '').trim() || null,
    origen: String(body.origen ?? 'web').trim() || 'web',
    client_uuid: body.client_uuid ? String(body.client_uuid) : null,
    registrado_por: actorId,
    updated_at: new Date().toISOString(),
  };
}
