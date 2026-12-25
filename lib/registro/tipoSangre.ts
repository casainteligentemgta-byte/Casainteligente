/**
 * Tipo de sangre: selección entre los grupos existentes o «No sabe».
 * Se guarda en ASCII: 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'NO_SABE'.
 */
export const TIPOS_SANGRE = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const;
export const TIPO_SANGRE_NO_SABE = 'NO_SABE';

export const OPCIONES_TIPO_SANGRE: { valor: string; etiqueta: string }[] = [
  ...TIPOS_SANGRE.map((t) => ({ valor: t, etiqueta: t.replace('-', '−') })),
  { valor: TIPO_SANGRE_NO_SABE, etiqueta: 'No sabe' },
];

/**
 * Lleva un valor (nuevo o escrito a mano antes) al formato guardado.
 * Si no se reconoce, devuelve el texto original recortado para no perderlo.
 */
export function normalizarTipoSangre(valor: unknown): string {
  const original = String(valor ?? '').trim();
  if (!original) return '';
  const t = original
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[−–—]/g, '-')
    .replace(/\s+/g, ' ');
  if (/^(NO_SABE|NO SABE|NOSE|NO SE|DESCONOCE|DESCONOCIDO|N\/A|NS)$/.test(t)) return TIPO_SANGRE_NO_SABE;
  const m = t.match(/^(AB|A|B|O|0)\s*(?:\(\s*)?([+-]|POSITIV[OA]|NEGATIV[OA]|POS|NEG)?\s*\)?$/);
  if (m && m[2]) {
    const grupo = m[1] === '0' ? 'O' : m[1];
    const signo = m[2].startsWith('+') || m[2].startsWith('POS') ? '+' : '-';
    return grupo + signo;
  }
  return original;
}

/** Texto para mostrar: 'A-' → 'A−', 'NO_SABE' → 'No sabe'; lo demás tal cual. */
export function etiquetaTipoSangre(valor: unknown): string {
  const n = normalizarTipoSangre(valor);
  if (!n) return '';
  if (n === TIPO_SANGRE_NO_SABE) return 'No sabe';
  return n.replace('-', '−');
}

/** Valor que debe quedar seleccionado en la lista ('' si está vacío). */
export function valorSelectTipoSangre(valor: unknown): string {
  return normalizarTipoSangre(valor);
}

/** Si el valor guardado no es una opción conocida, se muestra como opción extra para no perderlo. */
export function esTipoSangreConocido(valor: unknown): boolean {
  const n = normalizarTipoSangre(valor);
  return !n || n === TIPO_SANGRE_NO_SABE || (TIPOS_SANGRE as readonly string[]).includes(n);
}
