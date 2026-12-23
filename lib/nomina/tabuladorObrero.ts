import { cargoPorCodigo } from '@/lib/constants/cargosObreros';
import { CARGOS_OBREROS } from '@/lib/constants/cargosObreros';
import {
  SALARIO_BASICO_DIARIO_VES_HOMOLOGADO_2026,
  TABULADOR_HOMOLOGADO_2026_REFERENCIA,
  TABULADOR_HOMOLOGADO_2026_VIGENCIA,
  nivelDesdeCodigoOficio,
} from '@/lib/nomina/tabuladorHomologado2026';

/**
 * Salario del obrero según el tabulador de la Convención Colectiva de la Construcción y su cargo.
 * Luis (23-12-2026): «el salario mínimo en los obreros está en el tabulador y según el cargo».
 * El salario mínimo nacional queda para el personal de oficina y como base del tope del IVSS.
 */

export type FilaTabuladorNivel = {
  nivel: number;
  salario_diario_ves: number;
  vigencia_desde: string;
  referencia?: string | null;
};

export type SalarioTabulador = {
  nivel: number | null;
  cargoCodigo: string | null;
  cargoNombre: string | null;
  salarioDiarioVes: number | null;
  vigenciaDesde: string | null;
  referencia: string | null;
  origen: 'override_trabajador' | 'tabulador_bd' | 'tabulador_codigo' | 'sin_cargo';
};

export const TABULADOR_CODIGO_FALLBACK: FilaTabuladorNivel[] = SALARIO_BASICO_DIARIO_VES_HOMOLOGADO_2026.map(
  (v, i) => ({
    nivel: i + 1,
    salario_diario_ves: v,
    vigencia_desde: TABULADOR_HOMOLOGADO_2026_VIGENCIA,
    referencia: TABULADOR_HOMOLOGADO_2026_REFERENCIA,
  }),
);

function norm(s: string | null | undefined): string {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

/** Nivel 1–9 del cargo: por código del tabulador; si falta, por denominación exacta. */
export function nivelDelCargo(
  cargoCodigo: string | null | undefined,
  cargoNombre?: string | null,
  cargoNivel?: number | null,
): number | null {
  const cod = String(cargoCodigo ?? '').trim().replace(',', '.');
  if (cod) {
    const c = cargoPorCodigo(cod);
    if (c) return c.nivel;
    const n = nivelDesdeCodigoOficio(cod);
    if (n != null) return n;
  }
  const nom = norm(cargoNombre);
  if (nom) {
    const c = CARGOS_OBREROS.find((x) => norm(x.nombre) === nom);
    if (c) return c.nivel;
  }
  if (cargoNivel != null && Number.isFinite(Number(cargoNivel))) {
    const n = Math.round(Number(cargoNivel));
    if (n >= 1 && n <= 9) return n;
  }
  return null;
}

/**
 * Filas vigentes a una fecha: por nivel, la de mayor vigencia_desde ≤ fecha.
 * Si la tabla no tiene nada vigente, cae al tabulador homologado 2026 en código.
 */
export function tabuladorVigente(
  filas: readonly FilaTabuladorNivel[] | null | undefined,
  fecha?: string | null,
): { filas: FilaTabuladorNivel[]; origen: 'tabulador_bd' | 'tabulador_codigo' } {
  const corte = (fecha ?? new Date().toISOString()).slice(0, 10);
  const porNivel = new Map<number, FilaTabuladorNivel>();
  for (const f of filas ?? []) {
    const nivel = Math.round(Number(f.nivel));
    const v = String(f.vigencia_desde ?? '').slice(0, 10);
    if (nivel < 1 || nivel > 9 || !v || v > corte) continue;
    const prev = porNivel.get(nivel);
    if (!prev || prev.vigencia_desde < v) porNivel.set(nivel, { ...f, nivel, vigencia_desde: v });
  }
  if (porNivel.size === 0) return { filas: TABULADOR_CODIGO_FALLBACK, origen: 'tabulador_codigo' };
  const out: FilaTabuladorNivel[] = [];
  for (let n = 1; n <= 9; n++) {
    const f = porNivel.get(n) ?? TABULADOR_CODIGO_FALLBACK[n - 1]!;
    out.push(f);
  }
  return { filas: out, origen: 'tabulador_bd' };
}

export function salarioTabuladorDelCargo(args: {
  cargoCodigo?: string | null;
  cargoNombre?: string | null;
  cargoNivel?: number | null;
  filas?: readonly FilaTabuladorNivel[] | null;
  fecha?: string | null;
  /** Override por trabajador: salario básico diario en Bs. */
  overrideDiarioVes?: number | null;
}): SalarioTabulador {
  const nivel = nivelDelCargo(args.cargoCodigo, args.cargoNombre, args.cargoNivel);
  const cargo = cargoPorCodigo(String(args.cargoCodigo ?? '').trim().replace(',', '.'));
  const base = {
    nivel,
    cargoCodigo: cargo?.codigo ?? (String(args.cargoCodigo ?? '').trim() || null),
    cargoNombre: cargo?.nombre ?? (String(args.cargoNombre ?? '').trim() || null),
  };
  const ov = Number(args.overrideDiarioVes);
  if (args.overrideDiarioVes != null && Number.isFinite(ov) && ov > 0) {
    return {
      ...base,
      salarioDiarioVes: Math.round(ov * 10000) / 10000,
      vigenciaDesde: null,
      referencia: 'Salario pactado en la ficha del trabajador',
      origen: 'override_trabajador',
    };
  }
  if (nivel == null) {
    return { ...base, salarioDiarioVes: null, vigenciaDesde: null, referencia: null, origen: 'sin_cargo' };
  }
  const vig = tabuladorVigente(args.filas, args.fecha);
  const fila = vig.filas.find((f) => f.nivel === nivel) ?? TABULADOR_CODIGO_FALLBACK[nivel - 1]!;
  const enBd = vig.origen === 'tabulador_bd' && (args.filas ?? []).some(
    (f) => Math.round(Number(f.nivel)) === nivel && String(f.vigencia_desde).slice(0, 10) === fila.vigencia_desde,
  );
  return {
    ...base,
    salarioDiarioVes: Number(fila.salario_diario_ves),
    vigenciaDesde: fila.vigencia_desde,
    referencia: fila.referencia ?? null,
    origen: enBd ? 'tabulador_bd' : 'tabulador_codigo',
  };
}

/** Bs. → USD a la tasa BCV, 4 decimales (salario diario). */
export function vesAUsd4(ves: number, tasa: number): number {
  if (!Number.isFinite(tasa) || tasa <= 0) return 0;
  return Math.round((ves / tasa) * 10000) / 10000;
}
