import type { UnidadPartidaObra } from '@/lib/control-obra/tipos';

const DISCIPLINAS: Record<string, string> = {
  CAM: 'CCTV',
  CE: 'Cerco eléctrico',
  CA: 'Control de acceso',
  DOM: 'Domótica',
  P6: 'CCTV',
  M2: 'Domótica',
};

/** Disciplina a partir del código (CAM-01 → CCTV). Vacío si no se reconoce. */
export function disciplinaDesdeCodigo(codigo: string): string {
  const raw = String(codigo ?? '').trim().toUpperCase();
  if (!raw) return '';
  const prefijo = raw.split(/[-_\s]/)[0] ?? raw;
  if (DISCIPLINAS[prefijo]) return DISCIPLINAS[prefijo];
  const letras = prefijo.replace(/[0-9]+$/g, '');
  return DISCIPLINAS[letras] ?? '';
}

const UNIDADES: readonly UnidadPartidaObra[] = ['UND', 'ML', 'M2', 'PTO'];

export function normalizarUnidadPartida(valor: unknown): UnidadPartidaObra {
  const u = String(valor ?? '').trim().toUpperCase();
  if ((UNIDADES as readonly string[]).includes(u)) return u as UnidadPartidaObra;
  if (u === 'M' || u === 'ML.' || u === 'MTS') return 'ML';
  if (u === 'M²' || u === 'M^2' || u === 'MT2') return 'M2';
  if (u === 'PTO.' || u === 'PTOS' || u === 'PUNTO') return 'PTO';
  return 'UND';
}

export function codigoPartidaSeguro(codigo: string, indice: number): string {
  const limpio = String(codigo ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 24);
  return limpio || `P${String(indice + 1).padStart(2, '0')}`;
}
