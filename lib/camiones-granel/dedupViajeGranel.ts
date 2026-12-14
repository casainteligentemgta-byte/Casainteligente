import type { SupabaseClient } from '@supabase/supabase-js';
import { m3Iguales, redondearM3 } from '@/lib/camiones-granel/normalizarPlaca';
import { isoDiaCaracas } from '@/lib/camiones-granel/fechaCaracas';

export const VENTANA_DEDUP_MINUTOS = 10;

export type ViajeGranelDedup = {
  id: string;
  proyecto_id: string;
  placa: string;
  material_id: string;
  m3: number;
  created_at: string;
};

export type CriterioDedupViaje = {
  proyectoId: string;
  placa: string;
  materialId: string;
  m3: number;
  ahora?: Date;
  ventanaMinutos?: number;
};

export function esDuplicadoViajeGranel(
  existente: ViajeGranelDedup,
  criterio: CriterioDedupViaje,
): boolean {
  const ahora = criterio.ahora ?? new Date();
  const ventanaMs = (criterio.ventanaMinutos ?? VENTANA_DEDUP_MINUTOS) * 60_000;
  if (existente.proyecto_id !== criterio.proyectoId) return false;
  if (existente.placa !== criterio.placa) return false;
  if (existente.material_id !== criterio.materialId) return false;
  if (!m3Iguales(Number(existente.m3), criterio.m3)) return false;
  const creado = new Date(existente.created_at);
  if (Number.isNaN(creado.getTime())) return false;
  if (isoDiaCaracas(creado) !== isoDiaCaracas(ahora)) return false;
  return ahora.getTime() - creado.getTime() >= 0 && ahora.getTime() - creado.getTime() <= ventanaMs;
}

export async function buscarViajeGranelDuplicado(
  supabase: SupabaseClient,
  criterio: CriterioDedupViaje,
): Promise<ViajeGranelDedup | null> {
  const ahora = criterio.ahora ?? new Date();
  const ventanaMin = criterio.ventanaMinutos ?? VENTANA_DEDUP_MINUTOS;
  const desde = new Date(ahora.getTime() - ventanaMin * 60_000).toISOString();
  const m3 = redondearM3(criterio.m3);

  const { data, error } = await supabase
    .from('ci_viajes_granel')
    .select('id, proyecto_id, placa, material_id, m3, created_at')
    .eq('proyecto_id', criterio.proyectoId)
    .eq('placa', criterio.placa)
    .eq('material_id', criterio.materialId)
    .gte('created_at', desde)
    .order('created_at', { ascending: false })
    .limit(20);

  if (error) {
    if (/ci_viajes_granel|does not exist|schema cache/i.test(error.message ?? '')) return null;
    throw new Error(error.message);
  }

  const hit = (data ?? []).find((row) =>
    esDuplicadoViajeGranel(
      {
        id: String(row.id),
        proyecto_id: String(row.proyecto_id),
        placa: String(row.placa),
        material_id: String(row.material_id),
        m3: Number(row.m3),
        created_at: String(row.created_at),
      },
      { ...criterio, m3, ahora },
    ),
  );
  if (!hit) return null;
  return {
    id: String(hit.id),
    proyecto_id: String(hit.proyecto_id),
    placa: String(hit.placa),
    material_id: String(hit.material_id),
    m3: Number(hit.m3),
    created_at: String(hit.created_at),
  };
}

export { redondearM3, m3Iguales };
