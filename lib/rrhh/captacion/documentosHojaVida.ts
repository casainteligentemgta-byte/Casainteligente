import type { SupabaseClient } from '@supabase/supabase-js';
import { signedUrlRrhh, resolverSrcMediaRrhh } from '@/lib/storage/signedUrlRrhh';
import type { TipoDocumentoCaptacion } from '@/lib/rrhh/captacion/checklist';

/**
 * Documentos que el postulado ya subió al llenar la hoja de vida (/registro o /postulacion).
 * Se leen sin escribir nada: si el espacio de Documentos sigue pendiente y sin archivo,
 * se muestra el archivo de la hoja de vida como «cargado».
 */
export type DocChecklist = {
  tipo: string;
  estado: string;
  storage_path?: string | null;
  url?: string | null;
  origen?: 'hoja_vida' | 'captacion';
  [k: string]: unknown;
};

const texto = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

function obj(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

/** Referencia de la foto de la cédula guardada en la hoja de vida. */
export function refCedulaHojaVida(row: Record<string, unknown>): string {
  const directa = texto(row.cedula_foto_url) || texto(row.foto_cedula_url);
  if (directa) return directa;
  const hv = obj(row.hoja_vida_obrero);
  const dp = obj(hv.datosPersonales);
  return texto(dp.fotoCedulaUrl);
}

export async function documentosDesdeHojaVida(
  db: SupabaseClient,
  row: Record<string, unknown>,
): Promise<Partial<Record<TipoDocumentoCaptacion, string>>> {
  const out: Partial<Record<TipoDocumentoCaptacion, string>> = {};
  const ced = refCedulaHojaVida(row);
  if (ced) out.cedula = ced;
  return out;
}

/** Completa los espacios pendientes del checklist con los archivos de la hoja de vida (solo en la respuesta). */
export async function completarChecklistConHojaVida<T extends DocChecklist>(
  db: SupabaseClient,
  row: Record<string, unknown>,
  items: T[],
): Promise<Array<T & { url: string | null; origen: 'hoja_vida' | 'captacion' }>> {
  const desdeHoja = await documentosDesdeHojaVida(db, row);
  const out: Array<T & { url: string | null; origen: 'hoja_vida' | 'captacion' }> = [];
  for (const d of items) {
    let url: string | null = null;
    if (d.storage_path) {
      const signed = await signedUrlRrhh(db, String(d.storage_path));
      url = 'url' in signed ? signed.url : null;
      out.push({ ...d, url, origen: 'captacion' });
      continue;
    }
    const ref = desdeHoja[d.tipo as TipoDocumentoCaptacion];
    if (ref) {
      url = await resolverSrcMediaRrhh(db, ref);
      out.push({ ...d, storage_path: ref, estado: d.estado === 'validado' ? 'validado' : 'cargado', url, origen: 'hoja_vida' });
      continue;
    }
    out.push({ ...d, url, origen: 'captacion' });
  }
  return out;
}

/** Foto (o selfie) que el postulado subió en la hoja de vida. */
export function refFotoHojaVida(row: Record<string, unknown>): string {
  const directa = texto(row.foto_perfil_url);
  if (directa) return directa;
  const hv = obj(row.hoja_vida_obrero);
  const dp = obj(hv.datosPersonales);
  return texto(dp.fotoUrl) || texto(dp.selfieUrl);
}
