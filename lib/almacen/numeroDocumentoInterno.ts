/**
 * Números internos únicos para recepciones/compras cuyo documento es genérico
 * (S/N, Si, 0, «sin número», etc.). Evita el choque RIF S/R + EMG-S/N.
 *
 * Formato: {EMG|NE|ING|PREST}-<obra corta>-<YYYYMMDD>-<secuencia>
 * p. ej. EMG-RF-20261130-001
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import {
  esNumeroDocumentoPlaceholder,
  sanitizarNumeroDocumentoMovimiento,
} from '@/lib/almacen/documentoRecepcionCampo';
import { yyyymmddCaracas } from '@/lib/telegram/formatoFijoMovimiento';

export type TipoDocumentoInternoRecepcion =
  | 'emergencia'
  | 'nota_entrega'
  | 'factura_canal'
  | 'prestamo';

const STOPWORDS_OBRA = new Set(['DE', 'DEL', 'LA', 'LAS', 'EL', 'LOS', 'Y', 'EN']);

export function slugObraCorta(nombre: string, obraCodigo?: string | null): string {
  const codigo = String(obraCodigo ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase();
  if (codigo.length >= 2) return codigo.slice(0, 8);

  const words = String(nombre ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !STOPWORDS_OBRA.has(w));

  if (words.length >= 2) {
    const initials = words.map((w) => w[0]).join('');
    if (initials.length >= 2) return initials.slice(0, 8);
  }

  const compacto = words.join('') || 'OBRA';
  return compacto.slice(0, 8) || 'OBRA';
}

export function prefijoTipoDocumentoInterno(tipo: TipoDocumentoInternoRecepcion): string {
  if (tipo === 'nota_entrega') return 'NE';
  if (tipo === 'prestamo') return 'PREST';
  if (tipo === 'factura_canal') return 'ING';
  return 'EMG';
}

export function prefijoDocumentoInterno(params: {
  tipo: TipoDocumentoInternoRecepcion;
  obraCorta: string;
  fechaYyyymmdd: string;
}): string {
  const obra = (params.obraCorta || 'OBRA').replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 8) || 'OBRA';
  return `${prefijoTipoDocumentoInterno(params.tipo)}-${obra}-${params.fechaYyyymmdd}-`;
}

export function formatearNumeroDocumentoInterno(prefijo: string, secuencia: number): string {
  const seq = Math.max(1, Math.floor(secuencia));
  return `${prefijo}${String(seq).padStart(3, '0')}`;
}

const RE_INTERNO =
  /^(EMG|NE|ING|PREST)-[A-Z0-9]{2,8}-\d{8}-\d{3,}$/i;
const RE_ING_FORMATO_FIJO = /^ING-\d{8}-[A-Z0-9]+$/i;

/** Ya es un número interno generado (no hay que envolverlo otra vez). */
export function esNumeroDocumentoInternoGenerado(numDoc: string | null | undefined): boolean {
  const n = String(numDoc ?? '').trim();
  if (!n) return false;
  return RE_INTERNO.test(n) || RE_ING_FORMATO_FIJO.test(n);
}

export function siguienteSecuenciaDesdeExistentes(prefijo: string, existentes: string[]): number {
  const p = prefijo.toUpperCase();
  let max = 0;
  for (const raw of existentes) {
    const n = String(raw ?? '').trim().toUpperCase();
    if (!n.startsWith(p)) continue;
    const cola = n.slice(p.length);
    const seq = Number.parseInt(cola.replace(/^0+/, '') || '0', 10);
    if (Number.isFinite(seq) && seq > max) max = seq;
  }
  return max + 1;
}

export function necesitaNumeroDocumentoInterno(numDoc: string | null | undefined): boolean {
  if (esNumeroDocumentoInternoGenerado(numDoc)) return false;
  return sanitizarNumeroDocumentoMovimiento(numDoc) == null || esNumeroDocumentoPlaceholder(numDoc);
}

export async function cargarSlugObra(
  supabase: SupabaseClient,
  proyectoId: string,
): Promise<string> {
  const { data } = await supabase
    .from('ci_proyectos')
    .select('nombre, obra_codigo')
    .eq('id', proyectoId)
    .maybeSingle();
  return slugObraCorta(
    String((data as { nombre?: string } | null)?.nombre ?? ''),
    String((data as { obra_codigo?: string | null } | null)?.obra_codigo ?? ''),
  );
}

async function numerosExistentesConPrefijo(
  supabase: SupabaseClient,
  prefijo: string,
  proyectoId: string,
): Promise<string[]> {
  const out: string[] = [];
  const { data: recs, error: recErr } = await supabase
    .from('ci_recepciones_campo')
    .select('num_doc')
    .eq('proyecto_id', proyectoId)
    .ilike('num_doc', `${prefijo}%`)
    .limit(200);
  if (!recErr) {
    for (const r of recs ?? []) out.push(String((r as { num_doc?: string }).num_doc ?? ''));
  }

  const { data: compras, error: comErr } = await supabase
    .from('contabilidad_compras')
    .select('invoice_number')
    .eq('proyecto_id', proyectoId)
    .ilike('invoice_number', `${prefijo}%`)
    .limit(200);
  if (!comErr) {
    for (const r of compras ?? []) {
      out.push(String((r as { invoice_number?: string }).invoice_number ?? ''));
    }
  }
  return out;
}

export type NumeroDocumentoRecepcionResuelto = {
  numDoc: string;
  generado: boolean;
  numDocUsuario: string | null;
};

/**
 * Si el número es genérico, asigna uno interno único por obra/día.
 * Si es un número real, lo deja igual.
 */
export async function resolverNumeroDocumentoRecepcionUnico(
  supabase: SupabaseClient,
  params: {
    tipo: TipoDocumentoInternoRecepcion;
    numDoc: string | null | undefined;
    proyectoId: string;
    fecha?: Date | string | null;
    obraCorta?: string | null;
  },
): Promise<NumeroDocumentoRecepcionResuelto> {
  const crudo = String(params.numDoc ?? '').trim();
  if (!necesitaNumeroDocumentoInterno(crudo)) {
    return {
      numDoc: sanitizarNumeroDocumentoMovimiento(crudo) ?? crudo,
      generado: false,
      numDocUsuario: crudo || null,
    };
  }

  const fecha =
    params.fecha instanceof Date
      ? params.fecha
      : typeof params.fecha === 'string' && /^\d{4}-\d{2}-\d{2}/.test(params.fecha)
        ? new Date(`${params.fecha.slice(0, 10)}T12:00:00-04:00`)
        : new Date();
  const ymd = yyyymmddCaracas(fecha);
  const obraCorta =
    String(params.obraCorta ?? '').trim() || (await cargarSlugObra(supabase, params.proyectoId));
  const prefijo = prefijoDocumentoInterno({
    tipo: params.tipo,
    obraCorta,
    fechaYyyymmdd: ymd,
  });
  const existentes = await numerosExistentesConPrefijo(supabase, prefijo, params.proyectoId);
  const seq = siguienteSecuenciaDesdeExistentes(prefijo, existentes);
  return {
    numDoc: formatearNumeroDocumentoInterno(prefijo, seq),
    generado: true,
    numDocUsuario: crudo || 'S/N',
  };
}
