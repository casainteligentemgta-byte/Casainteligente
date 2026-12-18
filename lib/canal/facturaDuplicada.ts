import type { SupabaseClient } from '@supabase/supabase-js';

export const MENSAJE_FACTURA_DUPLICADA =
  'Esta factura ya fue cargada (mismo RIF y número). No se creó un registro duplicado.';

export const ESTADO_FACTURA_DUPLICADA = 'duplicado';

/** Error que lanzan las funciones de servidor cuando el cambio repetiría RIF + número. */
export class FacturaDuplicadaError extends Error {
  constructor() {
    super(MENSAJE_FACTURA_DUPLICADA);
    this.name = 'FacturaDuplicadaError';
  }
}

/** Violación de índice único de Postgres (código 23505): factura con mismo RIF + número. */
export function esErrorFacturaDuplicada(error: { code?: string } | null | undefined): boolean {
  return String(error?.code ?? '') === '23505';
}

function esCheckEstadoDesconocido(error: { message?: string } | null | undefined): boolean {
  const msg = String(error?.message ?? '');
  return /estado_check|violates check constraint/i.test(msg);
}

/**
 * Marca la carga como duplicada con estado propio `duplicado` (no `error`).
 * El índice único excluye este estado (mig. 421) para no bloquear una carga válida.
 * Si el CHECK de producción aún no admite `duplicado`, cae a `error` con el mismo motivo.
 */
export async function marcarPendienteDuplicado(
  supabase: SupabaseClient,
  pendingId: string,
  opts?: {
    extracted?: Record<string, unknown> | null;
    mensaje?: string | null;
  },
): Promise<void> {
  const mensaje = String(opts?.mensaje ?? '').trim() || MENSAJE_FACTURA_DUPLICADA;
  const payload: Record<string, unknown> = {
    estado: ESTADO_FACTURA_DUPLICADA,
    mensaje_error: mensaje,
    updated_at: new Date().toISOString(),
  };
  if (opts?.extracted && typeof opts.extracted === 'object') {
    payload.extracted = opts.extracted;
  }

  const intento = await supabase
    .from('ci_facturas_canal_pendientes')
    .update(payload)
    .eq('id', pendingId);
  if (!intento.error) return;

  if (esErrorFacturaDuplicada(intento.error) && payload.extracted) {
    delete payload.extracted;
    const sinExtracted = await supabase
      .from('ci_facturas_canal_pendientes')
      .update(payload)
      .eq('id', pendingId);
    if (!sinExtracted.error) return;
    if (!esCheckEstadoDesconocido(sinExtracted.error)) {
      console.warn('[marcarPendienteDuplicado]', sinExtracted.error.message);
      return;
    }
  } else if (!esCheckEstadoDesconocido(intento.error)) {
    console.warn('[marcarPendienteDuplicado]', intento.error.message);
    return;
  }

  await supabase
    .from('ci_facturas_canal_pendientes')
    .update({
      estado: 'error',
      mensaje_error: mensaje,
      updated_at: new Date().toISOString(),
    })
    .eq('id', pendingId);
}
