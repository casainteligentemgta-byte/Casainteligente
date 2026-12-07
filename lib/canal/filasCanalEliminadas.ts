import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * La papelera de la lista del canal hace un DELETE duro sin auditoría. Aquí se guarda una
 * copia mínima en ci_facturas_canal_eliminadas (migración 414) para el resumen diario.
 * Nunca lanza: si la tabla no existe o falla, el borrado sigue igual.
 */

function txt(v: unknown): string | null {
  const s = String(v ?? '').trim();
  return s ? s : null;
}

export function copiaFilaCanalEliminada(
  fila: Record<string, unknown>,
  opts?: { completo?: boolean; borradoPor?: string | null },
): Record<string, unknown> {
  const ex = (fila.extracted && typeof fila.extracted === 'object' ? fila.extracted : {}) as Record<
    string,
    unknown
  >;
  return {
    pendiente_id: fila.id,
    canal: txt(fila.canal),
    chat_id: txt(fila.chat_id),
    chat_label: txt(fila.chat_label),
    estado: txt(fila.estado),
    proyecto_id: fila.proyecto_id ?? null,
    invoice_number: txt(ex.invoice_number),
    supplier_name: txt(ex.supplier_name),
    mensaje_error: txt(fila.mensaje_error),
    document_storage_path: txt(fila.document_storage_path),
    document_parts: Array.isArray(fila.document_parts) ? fila.document_parts : [],
    pendiente_created_at: fila.created_at ?? null,
    borrado_completo: opts?.completo === true,
    borrado_por: txt(opts?.borradoPor),
  };
}

export async function registrarFilaCanalEliminada(
  supabase: SupabaseClient,
  fila: Record<string, unknown>,
  opts?: { completo?: boolean; borradoPor?: string | null },
): Promise<boolean> {
  try {
    const { error } = await supabase
      .from('ci_facturas_canal_eliminadas')
      .insert(copiaFilaCanalEliminada(fila, opts));
    if (error) {
      console.warn('[filasCanalEliminadas] no se registró el borrado', error.message);
      return false;
    }
    return true;
  } catch (e) {
    console.warn('[filasCanalEliminadas]', e instanceof Error ? e.message : e);
    return false;
  }
}
