/**
 * Recepción de campo que es un PRÉSTAMO o TRANSFERENCIA: entra stock al destino
 * sin crear compra ni cuenta por pagar. Si el origen es un almacén del sistema,
 * intenta descontar ahí; si es texto libre (p. ej. «Juan Griego») la salida
 * queda pendiente.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { aplicarDeltaStockInventario } from '@/lib/almacen/aplicarDeltaStockInventario';
import type { LineaRecepcionCampoInput, TipoRecepcionCampo } from '@/lib/almacen/recepcionCampoTypes';

export const TIPO_RECEPCION_PRESTAMO: TipoRecepcionCampo = 'prestamo';

export function esTipoRecepcionPrestamo(tipo: string | null | undefined): boolean {
  return String(tipo ?? '').trim().toLowerCase() === 'prestamo';
}

export function etiquetaOrigenPrestamo(params: {
  origenUbicacionNombre?: string | null;
  origenTexto?: string | null;
}): string {
  const ubi = String(params.origenUbicacionNombre ?? '').trim();
  const texto = String(params.origenTexto ?? '').trim();
  return ubi || texto || 'Origen no indicado';
}

export function observacionesPrestamoRecepcion(params: {
  origen: string;
  salidaPendiente: boolean;
  extra?: string | null;
}): string {
  const partes = [
    `Préstamo / transferencia desde ${params.origen}`,
    params.salidaPendiente
      ? 'Salida en origen pendiente (origen externo o stock insuficiente)'
      : 'Salida registrada en el almacén de origen',
  ];
  const extra = String(params.extra ?? '').trim();
  if (extra) partes.push(extra);
  return partes.join('\n');
}

export type ResultadoSalidaOrigenPrestamo =
  | { ok: true; pendiente: false; descontadas: number }
  | { ok: true; pendiente: true; motivo: string; descontadas: number };

/**
 * Descuenta el material en el almacén de origen. Si no hay ubicación del sistema
 * o el RPC falla, deja la salida pendiente (el destino ya recibió).
 */
export async function aplicarSalidaOrigenPrestamo(
  supabase: SupabaseClient,
  params: {
    origenUbicacionId: string | null | undefined;
    origenTexto?: string | null;
    destinoNombre?: string | null;
    recepcionId: string;
    lineas: Array<Pick<LineaRecepcionCampoInput, 'material_id' | 'cantidad' | 'descripcion'>>;
  },
): Promise<ResultadoSalidaOrigenPrestamo> {
  const origenId = String(params.origenUbicacionId ?? '').trim();
  if (!origenId) {
    return {
      ok: true,
      pendiente: true,
      motivo: `Origen externo «${String(params.origenTexto ?? '').trim() || 'texto libre'}»: no hay almacén del sistema para descontar.`,
      descontadas: 0,
    };
  }

  let descontadas = 0;
  const fallos: string[] = [];
  const dest = String(params.destinoNombre ?? '').trim() || 'obra destino';

  for (const linea of params.lineas) {
    const materialId = String(linea.material_id ?? '').trim();
    const qty = Number(linea.cantidad);
    if (!materialId || !Number.isFinite(qty) || qty <= 0) continue;
    try {
      await aplicarDeltaStockInventario(supabase, {
        ubicacionId: origenId,
        materialId,
        deltaDisponible: -qty,
        tipoMovimiento: 'transferencia_salida',
        referenciaTipo: 'ci_recepciones_campo',
        referenciaId: params.recepcionId,
        notas: `Préstamo / transferencia hacia ${dest} · ${linea.descripcion ?? 'material'}`,
      });
      descontadas += 1;
    } catch (err) {
      fallos.push(
        `${linea.descripcion ?? materialId}: ${err instanceof Error ? err.message : 'error de stock'}`,
      );
    }
  }

  if (fallos.length) {
    return {
      ok: true,
      pendiente: true,
      motivo: `No se pudo descontar todo en origen: ${fallos.join('; ')}`,
      descontadas,
    };
  }

  return { ok: true, pendiente: false, descontadas };
}

export async function persistirMetadatosPrestamoRecepcion(
  supabase: SupabaseClient,
  params: {
    recepcionId: string;
    origenUbicacionId?: string | null;
    origenTexto?: string | null;
    salidaPendiente: boolean;
    observaciones: string;
    numDoc?: string | null;
    numDocUsuario?: string | null;
    documentoInterno?: boolean;
  },
): Promise<void> {
  const patch: Record<string, unknown> = {
    tipo: TIPO_RECEPCION_PRESTAMO,
    observaciones: params.observaciones,
    updated_at: new Date().toISOString(),
    origen_prestamo_ubicacion_id: params.origenUbicacionId?.trim() || null,
    origen_prestamo_texto: params.origenTexto?.trim() || null,
    salida_origen_pendiente: params.salidaPendiente,
  };
  if (params.numDoc?.trim()) patch.num_doc = params.numDoc.trim();
  if (params.numDocUsuario != null) patch.num_doc_usuario = params.numDocUsuario;
  if (params.documentoInterno != null) patch.documento_interno = params.documentoInterno;

  const { error } = await supabase
    .from('ci_recepciones_campo')
    .update(patch as never)
    .eq('id', params.recepcionId);

  if (!error) return;

  // Columnas 410 ausentes o CHECK de tipo aún sin 'prestamo': guardar al menos
  // observaciones (el stock destino ya está registrado).
  const fallback: Record<string, unknown> = {
    observaciones: params.observaciones,
    updated_at: new Date().toISOString(),
  };
  if (params.numDoc?.trim()) fallback.num_doc = params.numDoc.trim();
  const retry = await supabase
    .from('ci_recepciones_campo')
    .update(fallback as never)
    .eq('id', params.recepcionId);
  if (retry.error) {
    console.warn('[prestamoRecepcionCampo] no se pudieron persistir metadatos', retry.error.message);
  }
}
