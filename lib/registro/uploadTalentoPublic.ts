import type { SupabaseClient } from '@supabase/supabase-js';
import { friendlyStorageError } from '@/lib/supabase/friendlyStorageError';
import { refStorageATexto } from '@/lib/storage/signedUrlRrhh';

export const TALENTO_PUBLIC_BUCKET = 'talento-public';

function extFromName(name: string): string {
  const m = /\.([a-z0-9]+)$/i.exec(name);
  return (m?.[1] ?? 'jpg').toLowerCase();
}

export async function uploadTalentoPublicFile(
  supabase: SupabaseClient,
  params: { needId: string; stagingId: string; kind: 'perfil' | 'cedula'; file: File },
): Promise<{ publicUrl: string | null; error: string | null }> {
  const ext = extFromName(params.file.name);
  const path = `postulaciones/${params.needId}/${params.stagingId}/${params.kind}.${ext}`;
  const { error: upErr } = await supabase.storage.from(TALENTO_PUBLIC_BUCKET).upload(path, params.file, {
    cacheControl: '3600',
    // Ruta única por stagingId: no hace falta upsert (que exigiría permisos de lectura/actualización anónimos).
    upsert: false,
    contentType: params.file.type || undefined,
  });
  if (upErr) {
    return { publicUrl: null, error: friendlyStorageError(TALENTO_PUBLIC_BUCKET, upErr.message) };
  }
  // Bucket privado (mig. 426): se guarda la ref; las pantallas piden URL firmada.
  const publicUrl = refStorageATexto({ bucket: TALENTO_PUBLIC_BUCKET, path });
  return { publicUrl, error: null };
}
