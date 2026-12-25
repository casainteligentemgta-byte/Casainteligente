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
  tipo: 'general' | 'cargo' | 'entidad_tipo';
  cargo_codigo: string | null;
  etiqueta: string | null;
  activo: boolean;
  usos: number;
  created_at: string;
  entidad_id?: string | null;
  tipo_personal?: string | null;
  vence_el?: string | null;
  proyecto_id?: string | null;
  categoria?: string | null;
};

export const HINT_MIGRACION_438 =
  'Falta aplicar la migración 438_rrhh_enlaces_entidad_plantillas.sql en Supabase.';

/** Fecha de hoy en Venezuela (YYYY-MM-DD). */
export function hoyVenezuela(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

export function enlaceVencido(e: { vence_el?: string | null }): boolean {
  return !!e.vence_el && String(e.vence_el).slice(0, 10) < hoyVenezuela();
}

export async function buscarEnlace(db: SupabaseClient, token: string): Promise<{ enlace: EnlaceRow | null; error?: string }> {
  const t = String(token ?? '').trim();
  if (!/^[A-Za-z0-9_-]{16,80}$/.test(t)) return { enlace: null };
  const base = 'id,token,tipo,cargo_codigo,etiqueta,activo,usos,created_at';
  const res = await db
    .from('rrhh_postulacion_enlaces')
    .select(base + ',entidad_id,tipo_personal,vence_el,proyecto_id,categoria')
    .eq('token', t)
    .maybeSingle();
  let data: unknown = res.data;
  let error = res.error;
  if (error && /proyecto_id|categoria/.test(error.message)) {
    // Migración 439 aún no aplicada.
    const r1 = await db.from('rrhh_postulacion_enlaces').select(base + ',entidad_id,tipo_personal,vence_el').eq('token', t).maybeSingle();
    data = r1.data;
    error = r1.error;
  }
  if (error && /entidad_id|tipo_personal|vence_el/.test(error.message)) {
    // Migración 438 aún no aplicada: el enlace general sigue funcionando como antes.
    const r2 = await db.from('rrhh_postulacion_enlaces').select(base).eq('token', t).maybeSingle();
    data = r2.data;
    error = r2.error;
  }
  if (error) return { enlace: null, error: error.message };
  return { enlace: (data as EnlaceRow | null) ?? null };
}

/**
 * Preguntas activas de una familia. Si la entidad tiene preguntas propias activas en esa familia,
 * se usan esas; si no, el banco global.
 */
export async function preguntasParaEntidad(
  db: SupabaseClient,
  familia: string,
  entidadId: string | null | undefined,
): Promise<PreguntaTest[]> {
  if (entidadId) {
    const { data, error } = await db
      .from('rrhh_test_preguntas_entidad')
      .select('id,familia,categoria,enunciado,opciones,correcta,orden,activa')
      .eq('entidad_id', entidadId)
      .eq('familia', familia)
      .eq('activa', true)
      .order('orden', { ascending: true })
      .order('created_at', { ascending: true })
      .limit(60);
    if (!error && (data ?? []).length) return mapPreguntas(data as Array<Record<string, unknown>>);
  }
  return preguntasActivas(db, familia);
}

function mapPreguntas(rows: Array<Record<string, unknown>>): PreguntaTest[] {
  return rows.map((r) => ({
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
  return mapPreguntas((data ?? []) as Array<Record<string, unknown>>);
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

/** Plantilla de técnico/oficina de una entidad, o la base si no hay una guardada. */
export async function plantillaDeEntidad(
  db: SupabaseClient,
  entidadId: string | null | undefined,
  tipo: 'tecnico' | 'oficina',
): Promise<{ campos: import('./plantillasHojaVida').CampoPlantilla[]; propia: boolean }> {
  const { plantillaBase, normalizarPlantilla } = await import('./plantillasHojaVida');
  if (entidadId) {
    const { data, error } = await db
      .from('rrhh_hv_plantillas')
      .select('campos')
      .eq('entidad_id', entidadId)
      .eq('tipo_personal', tipo)
      .maybeSingle();
    if (!error && data) {
      const n = normalizarPlantilla((data as { campos: unknown }).campos);
      if (n.ok) return { campos: n.campos, propia: true };
    }
  }
  return { campos: plantillaBase(), propia: false };
}

export async function nombreProyecto(db: SupabaseClient, proyectoId: string | null | undefined): Promise<string | null> {
  if (!proyectoId) return null;
  const { data } = await db.from('ci_proyectos').select('nombre').eq('id', proyectoId).maybeSingle();
  return (data as { nombre?: string } | null)?.nombre ?? null;
}

export async function nombreEntidad(db: SupabaseClient, entidadId: string | null | undefined): Promise<string | null> {
  if (!entidadId) return null;
  const { data } = await db.from('ci_entidades').select('nombre').eq('id', entidadId).maybeSingle();
  return (data as { nombre?: string } | null)?.nombre ?? null;
}
