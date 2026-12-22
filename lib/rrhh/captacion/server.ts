import type { SupabaseClient } from '@supabase/supabase-js';
import {
  TIPOS_DOCUMENTO_CAPTACION,
  type TipoDocumentoCaptacion,
} from '@/lib/rrhh/captacion/checklist';
import { esEtapaCandidato, etapaDesdeEstadoProceso, type EtapaCandidato } from '@/lib/rrhh/captacion/etapas';

export const HINT_MIGRACION_425 =
  'Ejecuta la migración 425_rrhh_captacion_contratacion.sql en el SQL Editor de Supabase (no se aplica desde este PR).';

export function esErrorTablaCaptacion(msg: string): boolean {
  const m = (msg ?? '').toLowerCase();
  return (
    m.includes('rrhh_candidato_etapas') ||
    m.includes('rrhh_candidato_documentos_check') ||
    m.includes('rrhh_contrataciones') ||
    m.includes('rrhh_inscripciones_parafiscales')
  );
}

export async function registrarEtapa(
  db: SupabaseClient,
  opts: { empleadoId: string; etapa: EtapaCandidato; actorId?: string | null; nota?: string | null },
): Promise<{ error?: string }> {
  const { error } = await db.from('rrhh_candidato_etapas').insert({
    empleado_id: opts.empleadoId,
    etapa: opts.etapa,
    actor_id: opts.actorId ?? null,
    nota: opts.nota?.trim() || null,
  } as never);
  if (error) return { error: error.message };
  return {};
}

export async function ultimaEtapaEmpleado(
  db: SupabaseClient,
  empleadoId: string,
  estadoProceso?: string | null,
): Promise<EtapaCandidato> {
  const { data } = await db
    .from('rrhh_candidato_etapas')
    .select('etapa')
    .eq('empleado_id', empleadoId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  const etapa = (data as { etapa?: string } | null)?.etapa;
  if (esEtapaCandidato(etapa)) return etapa;
  return etapaDesdeEstadoProceso(estadoProceso);
}

export async function sembrarChecklistSiFalta(db: SupabaseClient, empleadoId: string): Promise<{ error?: string }> {
  const { data, error } = await db
    .from('rrhh_candidato_documentos_check')
    .select('tipo')
    .eq('empleado_id', empleadoId);
  if (error) return { error: error.message };
  const hay = new Set(((data ?? []) as Array<{ tipo: string }>).map((r) => r.tipo));
  const faltan = TIPOS_DOCUMENTO_CAPTACION.filter((t) => !hay.has(t));
  if (!faltan.length) return {};
  const { error: ins } = await db.from('rrhh_candidato_documentos_check').insert(
    faltan.map((tipo) => ({
      empleado_id: empleadoId,
      tipo,
      estado: 'pendiente',
    })) as never,
  );
  if (ins) return { error: ins.message };
  return {};
}

export function storagePathDocumento(
  empleadoId: string,
  tipo: TipoDocumentoCaptacion,
  filename: string,
): string {
  const ext = (/\.([a-z0-9]+)$/i.exec(filename)?.[1] ?? 'bin').toLowerCase().slice(0, 8);
  return `captacion/${empleadoId}/${tipo}.${ext}`;
}

export function entidadEsDimaquinas(nombre: string | null | undefined): boolean {
  return /dimaquinas/i.test(String(nombre ?? ''));
}

export function ordenarEntidadesDimaquinasPrimero<T extends { nombre?: string | null }>(filas: T[]): T[] {
  return [...filas].sort((a, b) => {
    const da = entidadEsDimaquinas(a.nombre) ? 0 : 1;
    const db = entidadEsDimaquinas(b.nombre) ? 0 : 1;
    if (da !== db) return da - db;
    return String(a.nombre ?? '').localeCompare(String(b.nombre ?? ''), 'es');
  });
}
