import type { SupabaseClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { actorPuedeRegistrarAsistencia } from '@/lib/rrhh/asistencia/permisoAsistencia';
import { listarTrabajadoresActivosSitio, resolverSitioAsistencia, type SitioAsistencia } from '@/lib/rrhh/asistencia/server';
import { hashToken, tokenConFormatoValido } from '@/lib/rrhh/asistenciaFacial/tokens';
import { CONFIG_MOTOR_DEFECTO, type ConfigMotor } from '@/lib/rrhh/asistenciaFacial/motorHoras';
import { cargarFeriadosLaborales } from '@/lib/rrhh/feriadosLaborales';

export const BUCKET_FACIAL = 'rrhh-asistencia-facial';
export const HINT_MIGRACION_450 =
  'Falta la migración 450_asistencia_facial_sindicato.sql en la base de datos.';

export function esErrorMigracion450(msg: string | undefined | null): boolean {
  const m = String(msg ?? '').toLowerCase();
  return (
    (m.includes('rrhh_asistencia_') || m.includes('rrhh_sindicato_') || m.includes('rrhh_feriados')) &&
    (m.includes('does not exist') || m.includes('schema cache') || m.includes('could not find'))
  );
}

export function respuestaErrorDb(error: { message?: string } | null) {
  if (error && esErrorMigracion450(error.message)) {
    return NextResponse.json({ error: error.message, hint: HINT_MIGRACION_450 }, { status: 503 });
  }
  return NextResponse.json({ error: error?.message ?? 'Error' }, { status: 500 });
}

export type SitioFacial = SitioAsistencia;

export async function resolverSitio(
  db: any,
  opts: { obraId?: string | null; proyectoId?: string | null },
) {
  return resolverSitioAsistencia(db, opts);
}

export type TrabajadorSitio = {
  id: string;
  nombre: string;
  cedula: string;
  oficio: string;
  estatus: string | null;
};

export async function trabajadoresDelSitio(db: any, proyectoId: string): Promise<TrabajadorSitio[]> {
  return listarTrabajadoresActivosSitio(db, proyectoId);
}

/** Sesión + permiso de RRHH o capataz/residente de la obra. */
export async function accesoRrhhObra(proyectoId: string | null) {
  const sesion = await requireAlgunPermisoWebO503(['equipo.gestionar', 'procura.solicitar', 'almacen.despacho']);
  if (!sesion.ok) return sesion;
  if (!actorPuedeRegistrarAsistencia(sesion.actor, proyectoId)) {
    return {
      ok: false as const,
      response: NextResponse.json({ error: 'No tiene permiso para la asistencia de esta obra' }, { status: 403 }),
    };
  }
  return sesion;
}

export type KioscoRow = {
  id: string;
  proyecto_id: string;
  obra_id: string | null;
  nombre: string;
  activo: boolean;
};

export async function kioscoPorToken(db: any, token: string): Promise<KioscoRow | null> {
  if (!tokenConFormatoValido(token)) return null;
  const { data } = await db
    .from('rrhh_asistencia_kioscos')
    .select('id,proyecto_id,obra_id,nombre,activo')
    .eq('token_hash', hashToken(token))
    .maybeSingle();
  const k = data as KioscoRow | null;
  if (!k || !k.activo) return null;
  void db.from('rrhh_asistencia_kioscos').update({ ultimo_uso_at: new Date().toISOString() }).eq('id', k.id);
  return k;
}

export type ConfigObra = ConfigMotor & {
  umbralSimilitud: number;
  margenSimilitud: number;
  exigirVivacidad: boolean;
};

export async function cargarConfigObra(db: any, proyectoId: string): Promise<ConfigObra> {
  let horasJornada = CONFIG_MOTOR_DEFECTO.horasJornada;
  const legal = await db.from('ci_config_nomina_legal').select('horas_jornada_diaria').limit(1).maybeSingle();
  const hj = Number((legal.data as { horas_jornada_diaria?: number } | null)?.horas_jornada_diaria);
  if (Number.isFinite(hj) && hj > 0) horasJornada = hj;

  const { data } = await db.from('rrhh_asistencia_config').select('*').eq('proyecto_id', proyectoId).maybeSingle();
  const c = (data ?? {}) as Record<string, unknown>;
  const n = (v: unknown, d: number) => (v == null || !Number.isFinite(Number(v)) ? d : Number(v));
  return {
    horasJornada: n(c.horas_jornada, horasJornada),
    minutosDescanso: n(c.minutos_descanso, 0),
    redondeoExtraMin: n(c.redondeo_extra_min, 0),
    toleranciaExtraMin: n(c.tolerancia_extra_min, 0),
    umbralSimilitud: n(c.umbral_similitud, 0.55),
    margenSimilitud: n(c.margen_similitud, 0.05),
    exigirVivacidad: c.exigir_vivacidad == null ? true : Boolean(c.exigir_vivacidad),
    extraEnDescansoFeriado: c.extra_en_descanso_feriado == null ? true : Boolean(c.extra_en_descanso_feriado),
  };
}

/**
 * Feriados aplicables a la obra, según la fuente configurada para su entidad
 * (por defecto solo LOTTT art. 184). Misma lista que usa el resumen semanal de nómina.
 */
export async function feriadosActivos(db: any, proyectoId?: string | null): Promise<Map<string, string>> {
  const p = await cargarFeriadosLaborales(db, { proyectoId: proyectoId ?? null });
  return p.feriados;
}

/**
 * Consentimiento biométrico. Se guarda en rrhh_asistencia_rostros. Si otra migración
 * agregó en ci_empleados una columna de consentimiento (p. ej. desde la hoja de vida),
 * un "no" explícito allí también bloquea el registro.
 */
export async function consentimientoEnFicha(db: any, empleadoId: string): Promise<boolean | null> {
  for (const col of ['consentimiento_biometrico', 'consentimiento_biometria']) {
    const r = await db.from('ci_empleados').select(col).eq('id', empleadoId).maybeSingle();
    if (!r.error && r.data) {
      const v = (r.data as Record<string, unknown>)[col];
      if (v == null) return null;
      return Boolean(v);
    }
  }
  return null;
}

/** Foto de referencia disponible en la ficha (selfie de hoja de vida si existe, o foto de perfil). */
export async function fotoReferenciaFicha(
  db: any,
  empleadoId: string,
): Promise<{ url: string; origen: 'selfie_hoja_vida' | 'foto_perfil' } | null> {
  const r = await db.from('ci_empleados').select('*').eq('id', empleadoId).maybeSingle();
  if (r.error || !r.data) return null;
  const row = r.data as Record<string, unknown>;
  for (const col of ['selfie_url', 'selfie_path', 'foto_selfie_url']) {
    const v = row[col];
    if (typeof v === 'string' && v.trim()) return { url: v.trim(), origen: 'selfie_hoja_vida' };
  }
  const f = row.foto_perfil_url;
  if (typeof f === 'string' && f.trim()) return { url: f.trim(), origen: 'foto_perfil' };
  return null;
}

export async function urlFirmada(db: any, path: string | null | undefined, segundos = 300): Promise<string | null> {
  if (!path) return null;
  const { data } = await db.storage.from(BUCKET_FACIAL).createSignedUrl(path, segundos);
  return data?.signedUrl ?? null;
}

export function decodificarImagen(dataUrl: unknown): { bytes: Buffer; mime: string; ext: string } | null {
  const s = String(dataUrl ?? '');
  const m = /^data:(image\/(jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(s);
  if (!m) return null;
  const bytes = Buffer.from(m[3], 'base64');
  if (!bytes.length || bytes.length > 1_500_000) return null;
  return { bytes, mime: m[1], ext: m[2] === 'jpeg' ? 'jpg' : m[2] };
}

export async function subirImagen(
  db: any,
  path: string,
  img: { bytes: Buffer; mime: string },
): Promise<string | null> {
  const { error } = await db.storage.from(BUCKET_FACIAL).upload(path, img.bytes, { contentType: img.mime, upsert: true });
  return error ? null : path;
}

export function ipDe(req: Request): string | null {
  const h = req.headers.get('x-forwarded-for') ?? req.headers.get('x-real-ip');
  return h ? h.split(',')[0].trim().slice(0, 64) : null;
}
