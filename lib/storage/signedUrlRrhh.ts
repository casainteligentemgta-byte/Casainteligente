import type { SupabaseClient } from '@supabase/supabase-js';

/** Buckets que dejan de ser públicos (migración 426) más worker-docs (ya privado). */
export const BUCKETS_RRHH_PRIVADOS = [
  'talento-firmas',
  'talento-public',
  'documentos_rrhh',
  'ci-talento-media',
  'worker-docs',
  'nomina-recibos',
] as const;

export type BucketRrhhPrivado = (typeof BUCKETS_RRHH_PRIVADOS)[number];

export const SIGNED_URL_TTL_CORTA_SEG = 15 * 60;
export const SIGNED_URL_TTL_DESCARGA_SEG = 120;

const PUBLIC_OBJECT_RE = /\/storage\/v1\/object\/public\/([^/?#]+)\/(.+?)(?:\?|#|$)/i;
const SIGNED_OBJECT_RE = /\/storage\/v1\/object\/sign\/([^/?#]+)\/(.+?)(?:\?|#|$)/i;
const STORAGE_SCHEME_RE = /^storage:\/\/([^/]+)\/(.+)$/i;

export type RefStorage = { bucket: string; path: string };

export function esBucketRrhhPrivado(bucket: string): bucket is BucketRrhhPrivado {
  return (BUCKETS_RRHH_PRIVADOS as readonly string[]).includes(bucket);
}

function decodePath(path: string): string {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

/**
 * Extrae bucket + path de:
 * - URL pública `/storage/v1/object/public/{bucket}/{path}`
 * - URL firmada `/storage/v1/object/sign/{bucket}/{path}`
 * - `storage://{bucket}/{path}`
 * - `{bucket}/{path}` si el primer segmento es un bucket conocido
 */
export function parseRefStorage(raw: string | null | undefined): RefStorage | null {
  const s = String(raw ?? '').trim();
  if (!s) return null;

  const scheme = STORAGE_SCHEME_RE.exec(s);
  if (scheme) {
    return { bucket: scheme[1], path: decodePath(scheme[2]) };
  }

  const pub = PUBLIC_OBJECT_RE.exec(s);
  if (pub) {
    return { bucket: pub[1], path: decodePath(pub[2]) };
  }

  const signed = SIGNED_OBJECT_RE.exec(s);
  if (signed) {
    return { bucket: signed[1], path: decodePath(signed[2]) };
  }

  const slash = s.indexOf('/');
  if (slash > 0) {
    const bucket = s.slice(0, slash);
    const path = s.slice(slash + 1);
    if (esBucketRrhhPrivado(bucket) && path) {
      return { bucket, path };
    }
  }

  return null;
}

export function refStorageATexto(ref: RefStorage): string {
  return `storage://${ref.bucket}/${ref.path}`;
}

export function necesitaUrlFirmada(raw: string | null | undefined): boolean {
  const ref = parseRefStorage(raw);
  return Boolean(ref && esBucketRrhhPrivado(ref.bucket));
}

export async function signedUrlRrhh(
  admin: SupabaseClient,
  rawOrRef: string | RefStorage,
  expiresSec = SIGNED_URL_TTL_CORTA_SEG,
): Promise<{ url: string } | { error: string }> {
  const ref = typeof rawOrRef === 'string' ? parseRefStorage(rawOrRef) : rawOrRef;
  if (!ref?.bucket || !ref.path) {
    return { error: 'Referencia de archivo inválida' };
  }
  const ttl = Math.max(30, Math.min(expiresSec, 60 * 60));
  const { data, error } = await admin.storage.from(ref.bucket).createSignedUrl(ref.path, ttl);
  if (error || !data?.signedUrl) {
    return { error: error?.message ?? 'No se pudo firmar la URL' };
  }
  return { url: data.signedUrl };
}

/** Para PDFs/imagenes: si ya es http ajeno se deja; si es de un bucket privado, se firma. */
export async function resolverSrcMediaRrhh(
  admin: SupabaseClient,
  raw: string | null | undefined,
  expiresSec = SIGNED_URL_TTL_CORTA_SEG,
): Promise<string | null> {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  if (!necesitaUrlFirmada(s)) {
    return /^https?:\/\//i.test(s) ? s : null;
  }
  const out = await signedUrlRrhh(admin, s, expiresSec);
  return 'url' in out ? out.url : null;
}
