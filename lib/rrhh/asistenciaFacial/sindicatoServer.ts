import type { SupabaseClient } from '@supabase/supabase-js';
import { lunesDeSemanaIso } from '@/lib/nomina/semanaIsoNomina';
import { hashToken, tokenConFormatoValido } from '@/lib/rrhh/asistenciaFacial/tokens';
import { construirPlanilla, type PlanillaRow } from '@/lib/rrhh/asistenciaFacial/planillaServer';
import { trabajadoresDelSitio } from '@/lib/rrhh/asistenciaFacial/server';

export type EnlaceSindicato = {
  id: string;
  proyecto_id: string;
  obra_id: string | null;
  activo: boolean;
  expira_at: string | null;
  accesos: number;
};

export async function enlaceSindicatoValido(
  db: SupabaseClient,
  token: string,
): Promise<{ enlace: EnlaceSindicato | null; motivo?: 'invalido' | 'revocado' | 'vencido' }> {
  if (!tokenConFormatoValido(token)) return { enlace: null, motivo: 'invalido' };
  const { data } = await db
    .from('rrhh_sindicato_enlaces')
    .select('id,proyecto_id,obra_id,activo,expira_at,accesos')
    .eq('token_hash', hashToken(token))
    .maybeSingle();
  const e = data as EnlaceSindicato | null;
  if (!e) return { enlace: null, motivo: 'invalido' };
  if (!e.activo) return { enlace: null, motivo: 'revocado' };
  if (e.expira_at && new Date(e.expira_at).getTime() < Date.now()) return { enlace: null, motivo: 'vencido' };
  return { enlace: e };
}

export async function registrarAccesoSindicato(
  db: SupabaseClient,
  enlace: EnlaceSindicato,
  info: { ip: string | null; userAgent: string | null; semana: string | null; resultado?: string },
) {
  await db.from('rrhh_sindicato_accesos').insert({
    enlace_id: enlace.id,
    ip: info.ip,
    user_agent: info.userAgent ? info.userAgent.slice(0, 300) : null,
    semana: info.semana,
    resultado: info.resultado ?? 'ok',
  });
  await db
    .from('rrhh_sindicato_enlaces')
    .update({ ultimo_acceso_at: new Date().toISOString(), accesos: (enlace.accesos ?? 0) + 1 })
    .eq('id', enlace.id);
}

const ETIQUETA_DIA: Record<string, string> = {
  presente: 'Presente',
  ausente: '—',
  permiso: 'Permiso',
  reposo: 'Reposo',
  falta_injustificada: 'Falta',
};

/**
 * Datos visibles para el sindicato: solo nombre, cédula, cargo, fecha de ingreso, categoría,
 * asistencia semanal y resumen de horas extra / sábado / domingo / feriado. Sin salarios,
 * contacto, datos personales o médicos, ni fotos.
 */
export async function datosSindicato(db: SupabaseClient, enlace: EnlaceSindicato, semanaParam: string | null) {
  const semana = lunesDeSemanaIso(semanaParam ?? new Date(Date.now() - 240 * 60_000).toISOString().slice(0, 10));
  // Solo lectura: no se crea la planilla si no existe.
  const ex = await db
    .from('rrhh_asistencia_planillas')
    .select('id,proyecto_id,obra_id,semana_inicio,estado,aprobada_at')
    .eq('proyecto_id', enlace.proyecto_id)
    .eq('semana_inicio', semana)
    .maybeSingle();
  if (ex.error) throw new Error(ex.error.message);
  const planilla = (ex.data as PlanillaRow | null) ?? {
    id: '00000000-0000-0000-0000-000000000000',
    proyecto_id: enlace.proyecto_id,
    obra_id: enlace.obra_id,
    semana_inicio: semana,
    estado: 'borrador' as const,
    aprobada_at: null,
  };
  const r = await construirPlanilla(db, planilla);
  if ('error' in r && r.error) throw new Error(r.error.message);
  const datos = r as Exclude<typeof r, { error: unknown }> & {
    fechas: string[];
    semana_fin: string;
    feriados: Array<{ fecha: string; nombre: string }>;
    trabajadores: Array<{
      id: string;
      dias: Array<{ fecha: string; estado: string; horas_extra: number; tipo_dia: string }>;
      resumen: {
        dias_laborados: number;
        faltas: number;
        horas_extra: number;
        sabados_trabajados: number;
        domingos_trabajados: number;
        dias_feriado_trabajados: number;
      };
    }>;
  };

  const base = await trabajadoresDelSitio(db, enlace.proyecto_id);
  const ids = base.map((t) => t.id);
  const extra = new Map<string, { cargo: string; ingreso: string | null }>();
  if (ids.length) {
    const { data } = await db.from('ci_empleados').select('id,cargo_nombre,cargo,cargo_codigo,join_date').in('id', ids);
    for (const e of (data ?? []) as Array<Record<string, unknown>>) {
      extra.set(String(e.id), {
        cargo: String(e.cargo_nombre ?? e.cargo ?? '').trim(),
        ingreso: e.join_date ? String(e.join_date).slice(0, 10) : null,
      });
    }
    const contratos = await db
      .from('ci_contratos_empleado_obra')
      .select('empleado_id,fecha_ingreso,categoria_contrato,created_at')
      .in('empleado_id', ids)
      .order('created_at', { ascending: false });
    const categoria = new Map<string, string>();
    for (const c of (contratos.data ?? []) as Array<Record<string, unknown>>) {
      const id = String(c.empleado_id);
      const prev = extra.get(id) ?? { cargo: '', ingreso: null };
      if (!prev.ingreso && c.fecha_ingreso) prev.ingreso = String(c.fecha_ingreso).slice(0, 10);
      extra.set(id, prev);
      if (!categoria.has(id) && c.categoria_contrato) categoria.set(id, String(c.categoria_contrato));
    }
    for (const [id, cat] of categoria) {
      const prev = extra.get(id);
      if (prev) (prev as { categoria?: string }).categoria = cat;
    }
  }

  const { data: pr } = await db.from('ci_proyectos').select('nombre,nombre_proyecto').eq('id', enlace.proyecto_id).maybeSingle();
  const proy = pr as { nombre?: string | null; nombre_proyecto?: string | null } | null;

  return {
    obra: proy?.nombre || proy?.nombre_proyecto || 'Obra',
    semana_inicio: semana,
    semana_fin: datos.semana_fin,
    fechas: datos.fechas,
    feriados: datos.feriados,
    planilla_aprobada: planilla.estado === 'aprobada',
    trabajadores: datos.trabajadores.map((t) => {
      const b = base.find((x) => x.id === t.id);
      const e = extra.get(t.id) as { cargo: string; ingreso: string | null; categoria?: string } | undefined;
      return {
        nombre: b?.nombre ?? '',
        cedula: b?.cedula ?? '',
        cargo: e?.cargo || b?.oficio || '',
        fecha_ingreso: e?.ingreso ?? null,
        categoria: e?.categoria ?? null,
        dias: t.dias.map((d) => ({
          fecha: d.fecha,
          estado: ETIQUETA_DIA[d.estado] ?? d.estado,
          horas_extra: d.horas_extra,
        })),
        dias_laborados: t.resumen.dias_laborados,
        faltas: t.resumen.faltas,
        horas_extra: t.resumen.horas_extra,
        sabados: t.resumen.sabados_trabajados,
        domingos: t.resumen.domingos_trabajados,
        feriados_trabajados: t.resumen.dias_feriado_trabajados,
      };
    }),
  };
}
