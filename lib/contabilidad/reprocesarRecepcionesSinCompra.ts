/**
 * Listado y reproceso en lote de recepciones de campo sin compra contable.
 * Reutiliza reintentarContabilidadRecepcionCampo (mismo efecto que el POST individual).
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { esTipoRecepcionPrestamo } from '@/lib/almacen/prestamoRecepcionCampo';
import { esUuid } from '@/lib/almacen/documentoRecepcionCampo';
import {
  reintentarContabilidadRecepcionCampo,
  type ResultadoReintentoContabilidadRecepcion,
} from '@/lib/contabilidad/contabilidadRecepcionCampoSync';
import { actualizarProcuraDesdeRecepcionCampo } from '@/lib/procuras/actualizarProcuraDesdeRecepcion';

export const TIPOS_RECEPCION_CON_COMPRA = ['nota_entrega', 'emergencia', 'factura_canal'] as const;
export const MAX_LOTE_REPROCESO_RECEPCIONES = 80;

export type EstadoReprocesoRecepcion = 'creada' | 'ya_tenia_compra' | 'error';

export type RecepcionSinCompra = {
  id: string;
  created_at: string;
  proyecto_id: string;
  proyecto_nombre: string | null;
  proveedor_nombre: string;
  tipo: string;
  /** Número interno (p. ej. EMG-RF-20261130-001) o el documento vigente. */
  num_doc: string;
  /** Lo que tecleó el depositario antes de generar el interno. */
  num_doc_usuario: string | null;
  documento_interno: boolean;
  observaciones: string | null;
  /** Texto para la UI: número original + notas del depositario. */
  texto_depositario: string;
  monto_provisional_usd: number | null;
  contabilidad_sync_pendiente: boolean;
  contabilidad_sync_error: string | null;
};

export type ResultadoReprocesoRecepcion = {
  recepcion_id: string;
  num_doc: string | null;
  proveedor_nombre: string | null;
  estado: EstadoReprocesoRecepcion;
  compra_id: string | null;
  error: string | null;
  provisional?: boolean;
  ya_existia?: boolean;
};

type RecepcionCampoListRow = {
  id: string;
  created_at?: string | null;
  proyecto_id?: string | null;
  proveedor_nombre?: string | null;
  tipo?: string | null;
  num_doc?: string | null;
  num_doc_usuario?: string | null;
  documento_interno?: boolean | null;
  observaciones?: string | null;
  estado?: string | null;
  contabilidad_compra_id?: string | null;
  contabilidad_sync_pendiente?: boolean | null;
  contabilidad_sync_error?: string | null;
};

const SELECT_CON_410 =
  'id, created_at, proyecto_id, proveedor_nombre, tipo, num_doc, num_doc_usuario, documento_interno, observaciones, estado, contabilidad_compra_id, contabilidad_sync_pendiente, contabilidad_sync_error';
const SELECT_SIN_410 =
  'id, created_at, proyecto_id, proveedor_nombre, tipo, num_doc, observaciones, estado, contabilidad_compra_id, contabilidad_sync_pendiente, contabilidad_sync_error';

function esColumna410Ausente(msg: string): boolean {
  return /num_doc_usuario|documento_interno|42703|schema cache/i.test(msg);
}

function esTablaAusente(msg: string): boolean {
  return /ci_recepciones_campo|42P01|does not exist/i.test(msg);
}

/** Quita notas automáticas del sistema y deja lo que escribió el depositario. */
export function textoDepositarioRecepcion(row: {
  num_doc_usuario?: string | null;
  observaciones?: string | null;
}): string {
  const escrito = String(row.num_doc_usuario ?? '').trim();
  const obs = String(row.observaciones ?? '')
    .split('\n')
    .map((l) => l.trim())
    .filter(
      (l) =>
        l &&
        !/^Contabilidad:/i.test(l) &&
        !/^Préstamo \/ transferencia/i.test(l) &&
        !/^Salida en origen/i.test(l) &&
        !/^Salida registrada/i.test(l),
    )
    .join('\n');
  const partes: string[] = [];
  if (escrito) partes.push(escrito);
  if (obs) partes.push(obs);
  return partes.join(' · ');
}

export function extraerMontoProvisionalUsd(observaciones: string | null | undefined): number | null {
  const t = String(observaciones ?? '');
  const m =
    t.match(/Precio ref\. USD\s+([\d]+(?:[.,]\d+)?)/i) ||
    t.match(/USD\s+([\d]+(?:[.,]\d+)?)/i);
  if (!m) return null;
  const n = Number(String(m[1]).replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function mapearResultadoReintento(
  recepcionId: string,
  result: ResultadoReintentoContabilidadRecepcion,
  extra?: { num_doc?: string | null; proveedor_nombre?: string | null },
): ResultadoReprocesoRecepcion {
  const base = {
    recepcion_id: recepcionId,
    num_doc: extra?.num_doc ?? null,
    proveedor_nombre: extra?.proveedor_nombre ?? null,
  };

  if (result.ok) {
    return {
      ...base,
      estado: 'creada',
      compra_id: result.compraId || null,
      error: null,
      provisional: result.provisional,
      ya_existia: result.yaExistia,
    };
  }

  if (result.yaSincronizada) {
    return {
      ...base,
      estado: 'ya_tenia_compra',
      compra_id: result.compraId ?? null,
      error: null,
    };
  }

  return {
    ...base,
    estado: 'error',
    compra_id: result.compraId ?? null,
    error: result.error,
  };
}

function esCandidataSinCompra(row: RecepcionCampoListRow): boolean {
  if (String(row.estado ?? 'registrado').trim() !== 'registrado') return false;
  if (esTipoRecepcionPrestamo(row.tipo)) return false;
  const tipo = String(row.tipo ?? '').trim();
  if (tipo && !(TIPOS_RECEPCION_CON_COMPRA as readonly string[]).includes(tipo)) return false;
  const compraId = String(row.contabilidad_compra_id ?? '').trim();
  const pendiente = Boolean(row.contabilidad_sync_pendiente);
  return !compraId || pendiente;
}

function mapearFilaListado(
  row: RecepcionCampoListRow,
  nombresObra: Map<string, string>,
): RecepcionSinCompra {
  const proyectoId = String(row.proyecto_id ?? '').trim();
  return {
    id: String(row.id),
    created_at: String(row.created_at ?? ''),
    proyecto_id: proyectoId,
    proyecto_nombre: nombresObra.get(proyectoId) ?? null,
    proveedor_nombre: String(row.proveedor_nombre ?? '').trim() || '—',
    tipo: String(row.tipo ?? ''),
    num_doc: String(row.num_doc ?? '').trim() || '—',
    num_doc_usuario: row.num_doc_usuario != null ? String(row.num_doc_usuario).trim() || null : null,
    documento_interno: Boolean(row.documento_interno),
    observaciones: row.observaciones != null ? String(row.observaciones) : null,
    texto_depositario: textoDepositarioRecepcion(row) || '—',
    monto_provisional_usd: extraerMontoProvisionalUsd(row.observaciones),
    contabilidad_sync_pendiente: Boolean(row.contabilidad_sync_pendiente),
    contabilidad_sync_error: row.contabilidad_sync_error
      ? String(row.contabilidad_sync_error)
      : null,
  };
}

async function consultarRecepcionesCampo(
  supabase: SupabaseClient,
  params: { proyectoId?: string | null; ids?: string[] },
): Promise<RecepcionCampoListRow[]> {
  const ejecutar = async (
    selectCols: string,
    extra: (q: {
      is: (col: string, v: null) => unknown;
      eq: (col: string, v: unknown) => unknown;
    }) => unknown,
  ) => {
    let q = supabase
      .from('ci_recepciones_campo')
      .select(selectCols)
      .eq('estado', 'registrado')
      .in('tipo', [...TIPOS_RECEPCION_CON_COMPRA])
      .order('created_at', { ascending: false })
      .limit(200);
    const proyectoId = params.proyectoId?.trim();
    if (proyectoId) q = q.eq('proyecto_id', proyectoId);
    if (params.ids?.length) q = q.in('id', params.ids);
    return extra(q as never) as typeof q;
  };

  const fusionar = async (selectCols: string) => {
    const sinCompra = await ejecutar(selectCols, (q) => q.is('contabilidad_compra_id', null));
    if (sinCompra.error) return sinCompra;
    const pendientes = await ejecutar(selectCols, (q) => q.eq('contabilidad_sync_pendiente', true));
    if (pendientes.error) return pendientes;
    const porId = new Map<string, RecepcionCampoListRow>();
    const filasA = (sinCompra.data ?? []) as unknown as RecepcionCampoListRow[];
    const filasB = (pendientes.data ?? []) as unknown as RecepcionCampoListRow[];
    for (const row of [...filasA, ...filasB]) {
      porId.set(String(row.id), row);
    }
    return { data: Array.from(porId.values()), error: null };
  };

  let { data, error } = await fusionar(SELECT_CON_410);
  if (error && esColumna410Ausente(error.message ?? '')) {
    ({ data, error } = await fusionar(SELECT_SIN_410));
  }
  if (error) {
    if (esTablaAusente(error.message ?? '')) return [];
    throw new Error(error.message);
  }
  return ((data ?? []) as RecepcionCampoListRow[]).sort((a, b) =>
    String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')),
  );
}

async function nombresProyectos(
  supabase: SupabaseClient,
  ids: string[],
): Promise<Map<string, string>> {
  const unicos = Array.from(new Set(ids.filter(Boolean))).slice(0, 200);
  if (!unicos.length) return new Map();
  const { data, error } = await supabase.from('ci_proyectos').select('id, nombre').in('id', unicos);
  if (error) return new Map();
  return new Map(
    (data ?? []).map((p) => [String((p as { id: string }).id), String((p as { nombre?: string }).nombre ?? '').trim()]),
  );
}

export async function listarRecepcionesSinCompra(
  supabase: SupabaseClient,
  params: { proyectoId?: string | null } = {},
): Promise<RecepcionSinCompra[]> {
  const filas = await consultarRecepcionesCampo(supabase, { proyectoId: params.proyectoId });
  const candidatas = filas.filter(esCandidataSinCompra);
  const nombres = await nombresProyectos(
    supabase,
    candidatas.map((r) => String(r.proyecto_id ?? '')),
  );
  return candidatas.map((r) => mapearFilaListado(r, nombres));
}

async function extraMetaRecepcion(
  supabase: SupabaseClient,
  recepcionId: string,
): Promise<{ num_doc: string | null; proveedor_nombre: string | null; procura_id: string | null }> {
  const { data } = await supabase
    .from('ci_recepciones_campo')
    .select('num_doc, proveedor_nombre, procura_id')
    .eq('id', recepcionId)
    .maybeSingle();
  const row = data as { num_doc?: string | null; proveedor_nombre?: string | null; procura_id?: string | null } | null;
  return {
    num_doc: row?.num_doc != null ? String(row.num_doc).trim() || null : null,
    proveedor_nombre: row?.proveedor_nombre != null ? String(row.proveedor_nombre).trim() || null : null,
    procura_id: row?.procura_id != null ? String(row.procura_id).trim() || null : null,
  };
}

/**
 * Un reintento: misma función interna que POST /api/almacen/recepcion/[id]/reintentar-contabilidad.
 * Idempotente: si ya hay compra enlazada, devuelve ya_tenia_compra (no duplica).
 */
export async function ejecutarReintentoContabilidadRecepcionCampo(
  supabase: SupabaseClient,
  recepcionId: string,
): Promise<ResultadoReprocesoRecepcion> {
  const meta = await extraMetaRecepcion(supabase, recepcionId);
  let result: ResultadoReintentoContabilidadRecepcion;
  try {
    result = await reintentarContabilidadRecepcionCampo(supabase, recepcionId);
  } catch (e) {
    return {
      recepcion_id: recepcionId,
      num_doc: meta.num_doc,
      proveedor_nombre: meta.proveedor_nombre,
      estado: 'error',
      compra_id: null,
      error: e instanceof Error ? e.message : 'Error al reintentar contabilidad.',
    };
  }

  const mapped = mapearResultadoReintento(recepcionId, result, meta);

  if (mapped.estado === 'creada' && meta.procura_id) {
    try {
      await actualizarProcuraDesdeRecepcionCampo(supabase, {
        recepcionId,
        procuraId: meta.procura_id,
      });
    } catch (e) {
      console.warn(
        '[reprocesarRecepcionesSinCompra] procura:',
        e instanceof Error ? e.message : e,
      );
    }
  }

  return mapped;
}

export async function reprocesarRecepcionesSinCompra(
  supabase: SupabaseClient,
  params: {
    recepcionIds?: string[] | null;
    todas?: boolean;
    proyectoId?: string | null;
  },
  ejecutarUno: (
    supabase: SupabaseClient,
    recepcionId: string,
  ) => Promise<ResultadoReprocesoRecepcion> = ejecutarReintentoContabilidadRecepcionCampo,
): Promise<{ resultados: ResultadoReprocesoRecepcion[]; omitidas: number }> {
  let ids: string[] = [];

  if (params.todas) {
    const lista = await listarRecepcionesSinCompra(supabase, { proyectoId: params.proyectoId });
    ids = lista.map((r) => r.id);
  } else {
    ids = Array.from(
      new Set(
        (params.recepcionIds ?? [])
          .map((id) => String(id ?? '').trim())
          .filter((id) => esUuid(id)),
      ),
    );
  }

  if (ids.length > MAX_LOTE_REPROCESO_RECEPCIONES) {
    throw new Error(
      `El lote no puede superar ${MAX_LOTE_REPROCESO_RECEPCIONES} recepciones. Seleccione menos o filtre por obra.`,
    );
  }

  const resultados: ResultadoReprocesoRecepcion[] = [];
  for (const id of ids) {
    resultados.push(await ejecutarUno(supabase, id));
  }

  return { resultados, omitidas: 0 };
}
