import type { SupabaseClient } from '@supabase/supabase-js';

export const MODALIDADES_CONTRATO = ['administracion_delegada', 'contrato_cerrado'] as const;
export type ModalidadContrato = (typeof MODALIDADES_CONTRATO)[number];

export const ETIQUETA_MODALIDAD: Record<ModalidadContrato, string> = {
  administracion_delegada: 'Administración delegada',
  contrato_cerrado: 'Contrato cerrado',
};

const COL_MISSING = /modalidad_contrato|42703|PGRST204|schema cache/i;

/** null / desconocido = administración delegada. */
export function parseModalidadContrato(v: unknown): ModalidadContrato {
  const s = String(v ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_');
  if (s === 'contrato_cerrado' || s === 'cerrado') return 'contrato_cerrado';
  return 'administracion_delegada';
}

export function esContratoCerrado(v: unknown): boolean {
  return parseModalidadContrato(v) === 'contrato_cerrado';
}

export async function obtenerModalidadObra(
  supabase: SupabaseClient,
  proyectoId: string | null | undefined,
): Promise<ModalidadContrato> {
  const pid = proyectoId?.trim();
  if (!pid) return 'administracion_delegada';
  try {
    const { data, error } = await supabase
      .from('ci_proyectos')
      .select('modalidad_contrato')
      .eq('id', pid)
      .maybeSingle();
    if (error) {
      if (COL_MISSING.test(error.message ?? '')) return 'administracion_delegada';
      return 'administracion_delegada';
    }
    return parseModalidadContrato(
      (data as { modalidad_contrato?: string | null } | null)?.modalidad_contrato,
    );
  } catch {
    return 'administracion_delegada';
  }
}

/** En contrato cerrado no se cobran honorarios de administración delegada. */
export function honorariosUsdSegunModalidad(
  modalidad: unknown,
  honorarios: number | null | undefined,
): number | null {
  if (esContratoCerrado(modalidad)) return 0;
  if (honorarios == null) return null;
  const n = Number(honorarios);
  return Number.isFinite(n) ? n : null;
}
