/**
 * Helpers para armar filtros PostgREST `.or()` con valores de usuario.
 *
 * Sin comillas, una coma, un paréntesis o unas comillas en el término
 * parten el árbol del filtro (p. ej. «1,1/2"» → HTTP 400).
 * PostgREST exige comillas dobles y escapar `\` y `"` dentro del valor.
 */

/** Escapa literales de ILIKE y el comodín `*` de PostgREST. */
export function escapeIlikeLiteral(term: string): string {
  return term
    .replace(/\\/g, '\\\\')
    .replace(/%/g, '\\%')
    .replace(/_/g, '\\_')
    .replace(/\*/g, '\\*');
}

/** Cita un valor para una cláusula dentro de `.or()`. */
export function quotePostgrestOrValue(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

export type ModoIlikeOr = 'contiene' | 'prefijo';

/**
 * Patrón ILIKE ya citado para `.or()`.
 * `contiene` → "%término%", `prefijo` → "término%".
 * Los comodines `%`, `_` y `*` del usuario se tratan como literales.
 */
export function patronIlikeOr(term: string, modo: ModoIlikeOr = 'contiene'): string {
  const escaped = escapeIlikeLiteral(term.trim());
  if (!escaped) return '';
  const pattern = modo === 'prefijo' ? `${escaped}%` : `%${escaped}%`;
  return quotePostgrestOrValue(pattern);
}

/** `col1.ilike."…",col2.ilike."…"`. Vacío si el término no sirve. */
export function filtroOrIlike(
  columnas: readonly string[],
  term: string,
  modo: ModoIlikeOr = 'contiene',
): string {
  const patron = patronIlikeOr(term, modo);
  if (!patron || columnas.length === 0) return '';
  return columnas.map((col) => `${col}.ilike.${patron}`).join(',');
}

/** Aviso claro para el usuario cuando la búsqueda de materiales falla. */
export const MENSAJE_ERROR_BUSQUEDA_MATERIAL =
  '❌ No pude buscar ese material. Inténtalo de nuevo o escribe el nombre de otra forma.';
