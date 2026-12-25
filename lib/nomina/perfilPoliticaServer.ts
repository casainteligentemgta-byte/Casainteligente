import type { SupabaseClient } from '@supabase/supabase-js';
import type { ConfigNominaLegal } from '@/lib/nomina/configNominaLegal';
import {
  aplicarPoliticaAConfigNomina,
  politicaDesdeFila,
  politicaVigenteEn,
  type ConfigNominaConPolitica,
  type PoliticaLaboral,
} from '@/lib/nomina/politicaLaboral';
import { perfilDesdeFila, type PerfilLaboralEntidad } from '@/lib/nomina/perfilLaboral';

/** Perfil laboral de una entidad. Si falta la tabla o la migración 460, devuelve el perfil vacío. */
export async function cargarPerfilLaboralEntidad(
  db: SupabaseClient,
  entidadId: string,
): Promise<PerfilLaboralEntidad> {
  try {
    const { data, error } = await db
      .from('rrhh_nomina_parametros_entidad')
      .select('*')
      .eq('entidad_id', entidadId)
      .maybeSingle();
    if (error) return perfilDesdeFila(entidadId, null);
    return perfilDesdeFila(entidadId, data as Record<string, unknown> | null);
  } catch {
    return perfilDesdeFila(entidadId, null);
  }
}

/** Todas las vigencias de política laboral de una entidad (más reciente primero). Vacío si falta la tabla. */
export async function listarPoliticasEntidad(db: SupabaseClient, entidadId: string): Promise<PoliticaLaboral[]> {
  try {
    const { data, error } = await db
      .from('rrhh_politica_laboral_entidad')
      .select('*')
      .eq('entidad_id', entidadId)
      .order('vigente_desde', { ascending: false });
    if (error || !data) return [];
    return (data as Array<Record<string, unknown>>).map(politicaDesdeFila);
  } catch {
    return [];
  }
}

/** Política laboral vigente de la entidad a la fecha del cálculo. null si no hay o falta la tabla. */
export async function cargarPoliticaVigenteEntidad(
  db: SupabaseClient,
  entidadId: string | null | undefined,
  fechaIso?: string | null,
): Promise<PoliticaLaboral | null> {
  if (!entidadId) return null;
  const fecha = (fechaIso ?? new Date().toISOString()).slice(0, 10);
  try {
    const { data, error } = await db
      .from('rrhh_politica_laboral_entidad')
      .select('*')
      .eq('entidad_id', entidadId)
      .lte('vigente_desde', fecha)
      .order('vigente_desde', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error || !data) return null;
    return politicaDesdeFila(data as Record<string, unknown>);
  } catch {
    return null;
  }
}

/** Config legal de nómina con la política vigente de la entidad aplicada. */
export async function configNominaConPoliticaEntidad(
  db: SupabaseClient,
  cfg: ConfigNominaLegal,
  entidadId: string | null | undefined,
  fechaIso?: string | null,
): Promise<ConfigNominaConPolitica> {
  const p = await cargarPoliticaVigenteEntidad(db, entidadId, fechaIso);
  return aplicarPoliticaAConfigNomina(cfg, p);
}

export { politicaVigenteEn };
