/**
 * Sincroniza rrhh_tasas_interes_bcv con la tabla oficial del BCV de intereses sobre prestaciones sociales.
 * Lo usan el cron /api/cron/tasas-bcv y el botón «Actualizar desde BCV».
 *
 * Reglas:
 * - Inserta los meses que falten (incluye el histórico desde julio 1997: primera carga = backfill).
 * - Actualiza un mes solo si cambió la tasa y la fila vino del BCV (fuente empieza por «BCV (descarga automática»).
 *   Las tasas cargadas o corregidas a mano no se pisan, salvo que se pida sobrescribir_manuales.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  claveMes,
  fuenteTasaBcv,
  mesAnteriorCaracas,
  type TasaPrestacionesBcv,
} from '@/lib/nomina/bcvPrestacionesTasas';
import { obtenerTasasPrestacionesBcv } from '@/lib/nomina/bcvPrestacionesTasasFetch';

export const PREFIJO_FUENTE_AUTO = 'BCV (descarga automática';
/** Primer año que se carga del histórico. */
export const ANIO_DESDE_BACKFILL = 1997;

type FilaExistente = {
  anio: number;
  mes: number;
  tasa_promedio: number | string;
  tasa_activa: number | string | null;
  fuente: string | null;
};

export type ResultadoSyncTasasBcv = {
  ok: boolean;
  url_archivo: string;
  enlace_desde_pagina: boolean;
  leidas: number;
  insertadas: number;
  actualizadas: number;
  sin_cambios: number;
  manuales_respetadas: number;
  ultima_publicada: { anio: number; mes: number; tasa_promedio: number; tasa_activa: number | null } | null;
  mes_esperado: { anio: number; mes: number };
  /** true si el BCV ya publicó el mes anterior al actual. */
  mes_esperado_publicado: boolean;
  avisos: string[];
};

function num(v: number | string | null): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function igual(a: number | null, b: number | null): boolean {
  if (a === null || b === null) return a === b;
  return Math.abs(a - b) < 0.00005;
}

export function planificarSyncTasas(
  bcv: TasaPrestacionesBcv[],
  existentes: FilaExistente[],
  opts?: { desdeAnio?: number; sobrescribirManuales?: boolean },
) {
  const desde = opts?.desdeAnio ?? ANIO_DESDE_BACKFILL;
  const mapa = new Map<number, FilaExistente>();
  for (const e of existentes) mapa.set(claveMes(Number(e.anio), Number(e.mes)), e);

  const insertar: Record<string, unknown>[] = [];
  const actualizar: Record<string, unknown>[] = [];
  let sinCambios = 0;
  let manuales = 0;

  for (const t of bcv) {
    if (t.anio < desde) continue;
    const fila = {
      anio: t.anio,
      mes: t.mes,
      tasa_promedio: t.tasa_promedio,
      tasa_activa: t.tasa_activa,
      fuente: fuenteTasaBcv(t),
    };
    const ex = mapa.get(claveMes(t.anio, t.mes));
    if (!ex) {
      insertar.push(fila);
      continue;
    }
    const mismo =
      igual(num(ex.tasa_promedio), t.tasa_promedio) &&
      (t.tasa_activa === null || igual(num(ex.tasa_activa), t.tasa_activa));
    if (mismo) {
      sinCambios++;
      continue;
    }
    const esAuto = (ex.fuente ?? '').startsWith(PREFIJO_FUENTE_AUTO);
    if (!esAuto && !opts?.sobrescribirManuales) {
      manuales++;
      continue;
    }
    actualizar.push(fila);
  }
  return { insertar, actualizar, sinCambios, manuales };
}

export async function sincronizarTasasInteresBcv(
  client: SupabaseClient,
  opts?: { desdeAnio?: number; sobrescribirManuales?: boolean; ahora?: Date },
): Promise<ResultadoSyncTasasBcv> {
  const descarga = await obtenerTasasPrestacionesBcv();

  const { data, error } = await client
    .from('rrhh_tasas_interes_bcv')
    .select('anio, mes, tasa_promedio, tasa_activa, fuente');
  if (error) throw new Error(`No se pudieron leer las tasas guardadas: ${error.message}`);

  const plan = planificarSyncTasas(descarga.tasas, (data ?? []) as FilaExistente[], opts);

  if (plan.insertar.length) {
    const { error: eIns } = await client
      .from('rrhh_tasas_interes_bcv')
      .upsert(plan.insertar as never[], { onConflict: 'anio,mes', ignoreDuplicates: true });
    if (eIns) throw new Error(`No se pudieron insertar las tasas: ${eIns.message}`);
  }
  for (const fila of plan.actualizar) {
    const { error: eUp } = await client
      .from('rrhh_tasas_interes_bcv')
      .update(fila as never)
      .eq('anio', fila.anio as number)
      .eq('mes', fila.mes as number);
    if (eUp) throw new Error(`No se pudo actualizar la tasa ${fila.mes}/${fila.anio}: ${eUp.message}`);
  }

  const ultima = descarga.tasas[0] ?? null;
  const esperado = mesAnteriorCaracas(opts?.ahora);
  const publicado = descarga.tasas.some((t) => t.anio === esperado.anio && t.mes === esperado.mes);

  return {
    ok: true,
    url_archivo: descarga.urlArchivo,
    enlace_desde_pagina: descarga.enlaceDesdePagina,
    leidas: descarga.tasas.length,
    insertadas: plan.insertar.length,
    actualizadas: plan.actualizar.length,
    sin_cambios: plan.sinCambios,
    manuales_respetadas: plan.manuales,
    ultima_publicada: ultima
      ? { anio: ultima.anio, mes: ultima.mes, tasa_promedio: ultima.tasa_promedio, tasa_activa: ultima.tasa_activa }
      : null,
    mes_esperado: esperado,
    mes_esperado_publicado: publicado,
    avisos: descarga.avisos,
  };
}
