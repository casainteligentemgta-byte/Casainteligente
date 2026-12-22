import type { SupabaseClient } from '@supabase/supabase-js';
import {
  type ConfigNominaLegal,
  CONFIG_NOMINA_LEGAL_2026,
  configDesdeFilaDb,
} from '@/lib/nomina/configNominaLegal';

/** Config legal vigente a una fecha (default: hoy). Fallback 2026 si falta la tabla. */
export async function cargarConfigNominaLegal(
  db: SupabaseClient,
  vigenciaHastaIso?: string | null,
): Promise<ConfigNominaLegal> {
  const hasta = (vigenciaHastaIso ?? new Date().toISOString()).slice(0, 10);
  const { data, error } = await db
    .from('ci_config_nomina_legal')
    .select('*')
    .lte('vigencia_desde', hasta)
    .order('vigencia_desde', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!error && data) return configDesdeFilaDb(data as Record<string, unknown>);

  const { data: global } = await db
    .from('ci_config_nomina')
    .select('parametros_legales')
    .eq('cargo_codigo', 'GLOBAL')
    .maybeSingle();
  const params = (global as { parametros_legales?: Record<string, unknown> } | null)?.parametros_legales;
  if (params && typeof params === 'object') return configDesdeFilaDb(params);

  return { ...CONFIG_NOMINA_LEGAL_2026 };
}
