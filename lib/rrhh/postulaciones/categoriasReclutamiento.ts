/**
 * Categorías de reclutamiento: obrero, obrero de confianza, técnico, oficina y empleado.
 * - obrero y obrero_confianza: cargos del tabulador de obra y hoja de vida fija (Gaceta).
 * - técnico: cargos TEC-*, plantilla editable.
 * - oficina: cargos OF-*, plantilla editable.
 * - empleado: oficina + técnicos, hoja de vida de empleado (adaptada de la del obrero).
 */
export type CategoriaReclutamiento = 'obrero' | 'obrero_confianza' | 'tecnico' | 'oficina' | 'empleado';

export const CATEGORIAS_RECLUTAMIENTO: Array<{ categoria: CategoriaReclutamiento; nombre: string }> = [
  { categoria: 'obrero', nombre: 'Obreros' },
  { categoria: 'obrero_confianza', nombre: 'Obreros de confianza' },
  { categoria: 'empleado', nombre: 'Empleados' },
  { categoria: 'tecnico', nombre: 'Técnicos' },
  { categoria: 'oficina', nombre: 'Personal de oficina' },
];

export function esCategoria(v: unknown): v is CategoriaReclutamiento {
  return CATEGORIAS_RECLUTAMIENTO.some((c) => c.categoria === v);
}

export function nombreCategoria(v: string | null | undefined): string {
  return CATEGORIAS_RECLUTAMIENTO.find((c) => c.categoria === v)?.nombre ?? '';
}

/** Grupos de cargos que se muestran para cada categoría. */
export function gruposDeCategoria(c: CategoriaReclutamiento): Array<'obra' | 'tecnico' | 'oficina'> {
  if (c === 'obrero' || c === 'obrero_confianza') return ['obra'];
  if (c === 'empleado') return ['oficina', 'tecnico'];
  return [c];
}

export function esCategoriaObrero(c: string | null | undefined): boolean {
  return c === 'obrero' || c === 'obrero_confianza';
}

/** Formato de hoja de vida según la categoría del enlace o el grupo del cargo elegido. */
export function formatoHojaVida(categoria: string | null | undefined, grupoCargo: string | null | undefined): 'gaceta' | 'empleado' | 'plantilla' {
  if (categoria === 'empleado') return 'empleado';
  if (esCategoriaObrero(categoria)) return 'gaceta';
  if (categoria === 'tecnico' || categoria === 'oficina') return 'plantilla';
  return grupoCargo === 'obra' ? 'gaceta' : 'plantilla';
}
