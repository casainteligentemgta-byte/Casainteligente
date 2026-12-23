import type { SupabaseClient } from '@supabase/supabase-js';
import {
  salarioTabuladorDelCargo,
  tabuladorVigente,
  vesAUsd4,
  type FilaTabuladorNivel,
  type SalarioTabulador,
} from '@/lib/nomina/tabuladorObrero';
import { obtenerTasaBcvVesPorUsd } from '@/lib/finanzas/bcvTasaPorFecha';

export const HINT_MIGRACION_430 =
  'Falta la migración 430 (tabulador de obreros por nivel). Mientras tanto se usa el tabulador homologado 2026 del código.';

export async function cargarFilasTabulador(db: SupabaseClient): Promise<FilaTabuladorNivel[]> {
  const { data, error } = await db
    .from('rrhh_tabulador_niveles')
    .select('nivel, salario_diario_ves, vigencia_desde, referencia');
  if (error || !data) return [];
  return (data as Array<Record<string, unknown>>).map((r) => ({
    nivel: Number(r.nivel),
    salario_diario_ves: Number(r.salario_diario_ves),
    vigencia_desde: String(r.vigencia_desde ?? '').slice(0, 10),
    referencia: (r.referencia as string | null) ?? null,
  }));
}

export type SalarioTabuladorTrabajador = SalarioTabulador & {
  tasaBcv: number | null;
  tasaBcvFecha: string | null;
  salarioDiarioUsd: number | null;
  salarioSemanalVes: number | null;
};

async function tasaBcv(db: SupabaseClient, fecha: string): Promise<{ tasa: number | null; fecha: string | null }> {
  try {
    const r = await obtenerTasaBcvVesPorUsd(fecha, { supabase: db });
    const t = Number(r.tasa_bcv_ves_por_usd) || 0;
    return { tasa: t > 0 ? t : null, fecha: r.fecha_valor ?? r.fecha ?? fecha };
  } catch {
    return { tasa: null, fecha: null };
  }
}

/** Salario de tabulador de un trabajador (cargo → nivel → Bs./día vigente), con override de la ficha. */
export async function salarioTabuladorTrabajador(
  db: SupabaseClient,
  empleadoId: string,
  opts?: { fecha?: string | null; tasaBcv?: number | null },
): Promise<SalarioTabuladorTrabajador | null> {
  const { data: emp } = await db
    .from('ci_empleados')
    .select('cargo_codigo, cargo_nombre, cargo_nivel')
    .eq('id', empleadoId)
    .maybeSingle();
  if (!emp) return null;
  const e = emp as { cargo_codigo?: string | null; cargo_nombre?: string | null; cargo_nivel?: number | null };
  let override: number | null = null;
  const { data: ficha } = await db
    .from('rrhh_liquidacion_trabajador')
    .select('*')
    .eq('empleado_id', empleadoId)
    .maybeSingle();
  const f = ficha as Record<string, unknown> | null;
  if (f && f.salario_diario_tabulador_ves != null) override = Number(f.salario_diario_tabulador_ves);
  const fecha = (opts?.fecha ?? new Date().toISOString()).slice(0, 10);
  const filas = await cargarFilasTabulador(db);
  const s = salarioTabuladorDelCargo({
    cargoCodigo: e.cargo_codigo,
    cargoNombre: e.cargo_nombre,
    cargoNivel: e.cargo_nivel,
    filas,
    fecha,
    overrideDiarioVes: override,
  });
  let tasa = opts?.tasaBcv && opts.tasaBcv > 0 ? opts.tasaBcv : null;
  let tasaFecha: string | null = tasa ? fecha : null;
  if (!tasa) {
    const t = await tasaBcv(db, fecha);
    tasa = t.tasa;
    tasaFecha = t.fecha;
  }
  return {
    ...s,
    tasaBcv: tasa,
    tasaBcvFecha: tasaFecha,
    salarioDiarioUsd: s.salarioDiarioVes != null && tasa ? vesAUsd4(s.salarioDiarioVes, tasa) : null,
    salarioSemanalVes: s.salarioDiarioVes != null ? Math.round(s.salarioDiarioVes * 7 * 100) / 100 : null,
  };
}

export async function tabuladorVigenteConCargos(db: SupabaseClient, fecha?: string | null) {
  const filas = await cargarFilasTabulador(db);
  return { ...tabuladorVigente(filas, fecha), todas: filas };
}

/**
 * Nómina semanal (Etapa 6): tabulador vigente por nivel y, por trabajador, el cargo
 * registrado en su ficha y el override de salario básico diario en Bs.
 */
export type TabuladorNomina = {
  diarioPorNivel: number[];
  porEmpleado: Record<string, { cargoCodigo: string | null; cargoNombre: string | null; overrideVes: number | null }>;
};

export async function cargarTabuladorNomina(
  db: SupabaseClient,
  fecha: string,
  empleadoIds: string[],
): Promise<TabuladorNomina> {
  const filas = await cargarFilasTabulador(db);
  const vig = tabuladorVigente(filas, fecha);
  const diarioPorNivel = vig.filas.map((f) => Number(f.salario_diario_ves));
  const porEmpleado: TabuladorNomina['porEmpleado'] = {};
  const ids = Array.from(new Set(empleadoIds.filter(Boolean)));
  if (ids.length === 0) return { diarioPorNivel, porEmpleado };
  const { data: emps } = await db.from('ci_empleados').select('id, cargo_codigo, cargo_nombre').in('id', ids);
  for (const e of (emps ?? []) as Array<{ id: string; cargo_codigo: string | null; cargo_nombre: string | null }>) {
    porEmpleado[e.id] = { cargoCodigo: e.cargo_codigo, cargoNombre: e.cargo_nombre, overrideVes: null };
  }
  const { data: fichas } = await db
    .from('rrhh_liquidacion_trabajador')
    .select('*')
    .in('empleado_id', ids);
  for (const f of (fichas ?? []) as Array<Record<string, unknown>>) {
    const id = String(f.empleado_id);
    const ov = f.salario_diario_tabulador_ves != null ? Number(f.salario_diario_tabulador_ves) : null;
    const prev = porEmpleado[id] ?? { cargoCodigo: null, cargoNombre: null, overrideVes: null };
    porEmpleado[id] = { ...prev, overrideVes: ov != null && ov > 0 ? ov : null };
  }
  return { diarioPorNivel, porEmpleado };
}

/** Aplica el tabulador a los ítems de la semana: cargo de la ficha si falta y override por trabajador. */
export function aplicarTabuladorAItems<T extends { empleado_id: string; cargo_codigo?: string | null; cargo_nombre?: string | null }>(
  items: T[],
  tab: TabuladorNomina,
): Array<T & { diario_tabulador_ves?: number | null; tabulador_por_nivel?: number[] }> {
  return items.map((it) => {
    const t = tab.porEmpleado[it.empleado_id];
    const cargoCodigo = (it.cargo_codigo ?? '').trim() || t?.cargoCodigo || null;
    const cargoNombre = (it.cargo_nombre ?? '').trim() || t?.cargoNombre || null;
    return {
      ...it,
      cargo_codigo: cargoCodigo,
      cargo_nombre: cargoNombre,
      diario_tabulador_ves: t?.overrideVes ?? null,
      tabulador_por_nivel: tab.diarioPorNivel,
    };
  });
}
