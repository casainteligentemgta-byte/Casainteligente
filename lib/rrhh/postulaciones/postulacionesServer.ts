import { createHash } from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { PreguntaTest } from './postulacionesLogica';

export const HINT_MIGRACION_435 =
  'Falta aplicar la migración 435_rrhh_postulaciones_hoja_vida_test.sql en Supabase.';

export function esErrorMigracion435(msg: string | null | undefined): boolean {
  const m = String(msg ?? '').toLowerCase();
  return m.includes('rrhh_postulacion') || m.includes('rrhh_test_preguntas');
}

export type EnlaceRow = {
  id: string;
  token: string;
  tipo: 'general' | 'cargo';
  cargo_codigo: string | null;
  etiqueta: string | null;
  activo: boolean;
  usos: number;
  created_at: string;
};

export async function buscarEnlace(db: SupabaseClient, token: string): Promise<{ enlace: EnlaceRow | null; error?: string }> {
  const t = String(token ?? '').trim();
  if (!/^[A-Za-z0-9_-]{16,80}$/.test(t)) return { enlace: null };
  const { data, error } = await db
    .from('rrhh_postulacion_enlaces')
    .select('id,token,tipo,cargo_codigo,etiqueta,activo,usos,created_at')
    .eq('token', t)
    .maybeSingle();
  if (error) return { enlace: null, error: error.message };
  return { enlace: (data as EnlaceRow | null) ?? null };
}

export async function preguntasActivas(db: SupabaseClient, familia: string): Promise<PreguntaTest[]> {
  const { data, error } = await db
    .from('rrhh_test_preguntas')
    .select('id,familia,categoria,enunciado,opciones,correcta,orden,activa')
    .eq('familia', familia)
    .eq('activa', true)
    .order('orden', { ascending: true })
    .order('created_at', { ascending: true })
    .limit(60);
  if (error) throw new Error(error.message);
  return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
    id: String(r.id),
    familia: String(r.familia),
    categoria: (r.categoria as PreguntaTest['categoria']) ?? 'tecnica',
    enunciado: String(r.enunciado ?? ''),
    opciones: Array.isArray(r.opciones) ? (r.opciones as unknown[]).map(String) : [],
    correcta: Number(r.correcta ?? 0),
    orden: Number(r.orden ?? 0),
    activa: Boolean(r.activa),
  }));
}

export function ipDeRequest(req: Request): string {
  const xf = req.headers.get('x-forwarded-for') ?? '';
  return (xf.split(',')[0] || req.headers.get('x-real-ip') || 'desconocida').trim();
}

export function hashIp(ip: string): string {
  return createHash('sha256').update(`ci-postulacion:${ip}`).digest('hex').slice(0, 32);
}

/** Límite anti-spam por IP: devuelve true si se permite y registra el intento. */
export async function permitirIntento(
  db: SupabaseClient,
  ipHash: string,
  accion: string,
  maximo: number,
  ventanaMin: number,
): Promise<boolean> {
  const desde = new Date(Date.now() - ventanaMin * 60_000).toISOString();
  const { count, error } = await db
    .from('rrhh_postulacion_intentos')
    .select('id', { count: 'exact', head: true })
    .eq('ip_hash', ipHash)
    .eq('accion', accion)
    .gte('created_at', desde);
  if (error) return true; // no bloquear si falla el conteo
  if ((count ?? 0) >= maximo) return false;
  await db.from('rrhh_postulacion_intentos').insert({ ip_hash: ipHash, accion } as never);
  // Limpieza ocasional de intentos viejos
  if (Math.random() < 0.05) {
    await db
      .from('rrhh_postulacion_intentos')
      .delete()
      .lt('created_at', new Date(Date.now() - 2 * 24 * 3600_000).toISOString());
  }
  return true;
}

export function basePublica(req: Request): string {
  const env = (process.env.NEXT_PUBLIC_BASE_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? '').trim().replace(/\/$/, '');
  if (env && /^https?:\/\//i.test(env) && !/localhost|127\.0\.0\.1/.test(env)) return env;
  try {
    const o = new URL(req.url).origin;
    if (!/localhost|127\.0\.0\.1/.test(o)) return o;
  } catch {
    /* noop */
  }
  return 'https://casainteligente.company';
}
