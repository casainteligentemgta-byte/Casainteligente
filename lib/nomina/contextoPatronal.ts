import type { SupabaseClient } from '@supabase/supabase-js';
import type { ContextoPatronal } from '@/lib/nomina/calcularDeducciones';
import {
  incesPermitidoPorPerfil,
  perfilDesdeFila,
  tasaIvssPatronalPorClase,
  type PerfilLaboralEntidad,
} from '@/lib/nomina/perfilLaboral';

export type DetalleContextoPatronal = ContextoPatronal & {
  entidadId: string | null;
  /** De dónde sale el número de trabajadores. */
  fuenteTrabajadores: 'declarado' | 'sistema' | 'sin_datos';
  trabajadoresSistema: number;
  /** Perfil laboral de la entidad (clase de riesgo IVSS, persona jurídica, registros). */
  perfil?: PerfilLaboralEntidad | null;
};

const ESTADOS_CONTRATO_VIGENTE = ['firmado_activo', 'firmado_y_archivado'];

async function idsProyectosEntidad(db: SupabaseClient, entidadId: string): Promise<string[]> {
  const { data } = await db.from('ci_proyectos').select('id').eq('entidad_id', entidadId);
  return ((data ?? []) as Array<{ id: string }>).map((p) => String(p.id));
}

/**
 * Trabajadores activos de una entidad empleadora (unión de fuentes, sin repetir):
 * - contrataciones aprobadas/contratadas de la entidad, menos los egresos registrados;
 * - contratos de obra firmados vigentes en obras de la entidad;
 * - trabajadores con ficha asignada a la entidad.
 */
export async function contarTrabajadoresEntidad(db: SupabaseClient, entidadId: string): Promise<number> {
  const ids = new Set<string>();
  const egresados = new Set<string>();

  const { data: egr } = await db
    .from('rrhh_egresos')
    .select('empleado_id, estado')
    .eq('entidad_id', entidadId);
  for (const e of (egr ?? []) as Array<{ empleado_id: string; estado: string }>) {
    if (e.estado !== 'anulado') egresados.add(String(e.empleado_id));
  }

  const { data: contr } = await db
    .from('rrhh_contrataciones')
    .select('empleado_id, estado')
    .eq('entidad_id', entidadId)
    .in('estado', ['aprobado', 'contratado']);
  for (const c of (contr ?? []) as Array<{ empleado_id: string }>) ids.add(String(c.empleado_id));

  const proyectos = await idsProyectosEntidad(db, entidadId);
  if (proyectos.length) {
    const { data: ct } = await db
      .from('ci_contratos_empleado_obra')
      .select('empleado_id, proyecto_id, estado_contrato')
      .in('proyecto_id', proyectos)
      .in('estado_contrato', ESTADOS_CONTRATO_VIGENTE);
    for (const c of (ct ?? []) as Array<{ empleado_id: string }>) ids.add(String(c.empleado_id));

    const { data: per } = await db.from('ci_nomina_obra_periodos').select('id').in('proyecto_id', proyectos);
    const perIds = ((per ?? []) as Array<{ id: string }>).map((p) => String(p.id));
    for (let i = 0; i < perIds.length; i += 100) {
      const { data: its } = await db
        .from('ci_nomina_obra_items')
        .select('empleado_id')
        .in('periodo_id', perIds.slice(i, i + 100));
      for (const it of (its ?? []) as Array<{ empleado_id: string }>) ids.add(String(it.empleado_id));
    }
  }

  const { data: fichas } = await db
    .from('ci_empleados')
    .select('id, estatus')
    .eq('entidad_id', entidadId);
  for (const f of (fichas ?? []) as Array<{ id: string; estatus: string | null }>) {
    const st = String(f.estatus ?? '').toLowerCase();
    if (st === 'contratado' || st === 'activo' || st === 'en_obra') ids.add(String(f.id));
  }

  egresados.forEach((e) => ids.delete(e));
  return ids.size;
}

/** Completa el contexto con el perfil laboral: tasa IVSS por clase de riesgo e INCES permitido. */
export function aplicarPerfilAlContexto<T extends DetalleContextoPatronal>(
  ctx: T,
  fila: Record<string, unknown> | null | undefined,
): T {
  if (!ctx.entidadId) return ctx;
  const perfil = perfilDesdeFila(ctx.entidadId, fila);
  return {
    ...ctx,
    perfil,
    ivssPatronalTasa: tasaIvssPatronalPorClase(perfil.ivss_clase_riesgo),
    incesPermitido: incesPermitidoPorPerfil({
      personaJuridicaPrivada: perfil.persona_juridica_privada,
      incesAplicaOverride: perfil.inces_aplica_override,
    }),
  };
}

/**
 * Contexto patronal de la entidad empleadora de una obra (proyecto):
 * trabajadores de la entidad (declarados o contados) y tasa LOPCYMAT de la entidad.
 */
export async function cargarContextoPatronalProyecto(
  db: SupabaseClient,
  proyectoId: string,
  empleadosSemana: string[] = [],
): Promise<DetalleContextoPatronal> {
  const vacio: DetalleContextoPatronal = {
    entidadId: null,
    trabajadoresEntidad: null,
    lopcymatTasa: null,
    fuenteTrabajadores: 'sin_datos',
    trabajadoresSistema: 0,
  };
  try {
    const { data: pr } = await db.from('ci_proyectos').select('entidad_id').eq('id', proyectoId).maybeSingle();
    const entidadId = (pr as { entidad_id?: string | null } | null)?.entidad_id ?? null;
    if (!entidadId) return vacio;

    let lopcymatTasa: number | null = null;
    let declarados: number | null = null;
    // select('*'): incluye el perfil laboral (migración 460) y funciona aunque aún no esté aplicada.
    const { data: par } = await db
      .from('rrhh_nomina_parametros_entidad')
      .select('*')
      .eq('entidad_id', entidadId)
      .maybeSingle();
    const filaPar = (par ?? null) as Record<string, unknown> | null;
    if (par) {
      const p = par as { lopcymat_tasa: unknown; trabajadores_declarados: unknown };
      if (p.lopcymat_tasa != null && Number.isFinite(Number(p.lopcymat_tasa))) lopcymatTasa = Number(p.lopcymat_tasa);
      if (p.trabajadores_declarados != null && Number.isFinite(Number(p.trabajadores_declarados))) {
        declarados = Number(p.trabajadores_declarados);
      }
    }

    const sistema = await contarTrabajadoresEntidad(db, entidadId);
    const enSemana = new Set(empleadosSemana.filter(Boolean)).size;
    if (declarados != null) {
      return aplicarPerfilAlContexto(
        { entidadId, lopcymatTasa, trabajadoresEntidad: declarados, fuenteTrabajadores: 'declarado', trabajadoresSistema: sistema },
        filaPar,
      );
    }
    const contados = Math.max(sistema, enSemana);
    if (contados === 0) return aplicarPerfilAlContexto({ ...vacio, entidadId, lopcymatTasa }, filaPar);
    return aplicarPerfilAlContexto(
      { entidadId, lopcymatTasa, trabajadoresEntidad: contados, fuenteTrabajadores: 'sistema', trabajadoresSistema: sistema },
      filaPar,
    );
  } catch {
    return vacio;
  }
}
