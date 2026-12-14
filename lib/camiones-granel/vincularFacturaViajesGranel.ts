import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * FASE 2 (helper listo; la UI de conciliación viene después).
 *
 * Enlaza una compra/factura real a uno o más viajes de camión a granel.
 * El stock YA se aplicó en el alta de cada viaje (ci_registrar_ingreso_manual_campo).
 * Esta función:
 *  - NO llama al RPC de recepción
 *  - NO inserta compras_facturas en estado «registrada» (evitar trigger de stock)
 *  - NO llama inv_stock_apply_delta
 * Solo escribe factura_vinculada_id en los viajes.
 */
export async function vincularFacturaAViajesGranel(
  supabase: SupabaseClient,
  params: {
    viajeIds: string[];
    contabilidadCompraId: string;
  },
): Promise<{ ok: true; actualizados: number } | { ok: false; error: string }> {
  const compraId = params.contabilidadCompraId.trim();
  const ids = Array.from(new Set(params.viajeIds.map((id) => id.trim()).filter(Boolean)));
  if (!compraId) return { ok: false, error: 'Falta la compra/factura a vincular.' };
  if (!ids.length) return { ok: false, error: 'Indique al menos un viaje.' };

  const { data: compra, error: cErr } = await supabase
    .from('contabilidad_compras')
    .select('id')
    .eq('id', compraId)
    .maybeSingle();
  if (cErr) return { ok: false, error: cErr.message };
  if (!compra?.id) return { ok: false, error: 'La compra no existe.' };

  const { data, error } = await supabase
    .from('ci_viajes_granel')
    .update({ factura_vinculada_id: compraId })
    .in('id', ids)
    .select('id');

  if (error) return { ok: false, error: error.message };
  return { ok: true, actualizados: (data ?? []).length };
}
