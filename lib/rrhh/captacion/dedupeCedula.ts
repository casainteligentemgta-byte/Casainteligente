import { normalizarCedula } from '@/lib/rrhh/cargaMasivaObreros';

export type CandidatoConCedula = {
  id: string;
  cedula?: string | null;
  documento?: string | null;
};

/**
 * Una fila por cédula normalizada (V-12345678). Sin cédula válida: no se agrupa
 * (cada id queda aparte, clave `__id:{uuid}`).
 */
export function claveDedupeCedula(row: CandidatoConCedula): string {
  const n = normalizarCedula(String(row.cedula ?? row.documento ?? ''));
  if (n) return n;
  return `__id:${row.id}`;
}

export function dedupeCandidatosPorCedula<T extends CandidatoConCedula>(
  filas: readonly T[],
  elegir: (prev: T, next: T) => T = (a, b) => a,
): T[] {
  const map = new Map<string, T>();
  for (const f of filas) {
    const k = claveDedupeCedula(f);
    const prev = map.get(k);
    map.set(k, prev ? elegir(prev, f) : f);
  }
  return Array.from(map.values());
}

export function agruparIdsPorCedula<T extends CandidatoConCedula>(filas: readonly T[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const f of filas) {
    const k = claveDedupeCedula(f);
    const arr = map.get(k);
    if (arr) arr.push(f.id);
    else map.set(k, [f.id]);
  }
  return map;
}
