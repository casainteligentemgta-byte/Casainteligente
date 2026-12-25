/**
 * Parentesco de familiares dependientes: lista de selección + «Otro» (con texto libre).
 * Se guarda la etiqueta legible ('Hijo(a)', 'Madre', …) o, si es «Otro», el texto que escribió la persona.
 */
export const PARENTESCOS = [
  'Cónyuge',
  'Concubino(a)',
  'Hijo(a)',
  'Padre',
  'Madre',
  'Hermano(a)',
  'Abuelo(a)',
  'Nieto(a)',
  'Tío(a)',
  'Sobrino(a)',
  'Primo(a)',
  'Suegro(a)',
  'Cuñado(a)',
] as const;
export const PARENTESCO_OTRO = 'Otro';

const SINONIMOS: Record<string, string> = {
  conyuge: 'Cónyuge', esposa: 'Cónyuge', esposo: 'Cónyuge', pareja: 'Cónyuge',
  concubino: 'Concubino(a)', concubina: 'Concubino(a)', 'concubino(a)': 'Concubino(a)', concubinato: 'Concubino(a)',
  hijo: 'Hijo(a)', hija: 'Hijo(a)', 'hijo(a)': 'Hijo(a)', 'hija(o)': 'Hijo(a)',
  padre: 'Padre', papa: 'Padre',
  madre: 'Madre', mama: 'Madre',
  hermano: 'Hermano(a)', hermana: 'Hermano(a)', 'hermano(a)': 'Hermano(a)',
  abuelo: 'Abuelo(a)', abuela: 'Abuelo(a)', 'abuelo(a)': 'Abuelo(a)',
  nieto: 'Nieto(a)', nieta: 'Nieto(a)', 'nieto(a)': 'Nieto(a)',
  tio: 'Tío(a)', tia: 'Tío(a)', 'tio(a)': 'Tío(a)',
  sobrino: 'Sobrino(a)', sobrina: 'Sobrino(a)', 'sobrino(a)': 'Sobrino(a)',
  primo: 'Primo(a)', prima: 'Primo(a)', 'primo(a)': 'Primo(a)',
  suegro: 'Suegro(a)', suegra: 'Suegro(a)', 'suegro(a)': 'Suegro(a)',
  cunado: 'Cuñado(a)', cunada: 'Cuñado(a)', 'cunado(a)': 'Cuñado(a)',
};

function clave(v: string): string {
  return v.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ');
}

/** Opción de la lista que corresponde a un valor guardado ('' vacío, 'Otro' si no coincide). */
export function opcionParentesco(valor: unknown): string {
  const v = String(valor ?? '').trim();
  if (!v) return '';
  if (clave(v) === 'otro') return PARENTESCO_OTRO;
  return SINONIMOS[clave(v)] ?? PARENTESCO_OTRO;
}

/** Texto libre cuando el valor guardado es «Otro» (vacío si el valor es exactamente «Otro»). */
export function textoOtroParentesco(valor: unknown): string {
  const v = String(valor ?? '').trim();
  if (opcionParentesco(v) !== PARENTESCO_OTRO) return '';
  return clave(v) === 'otro' ? '' : v;
}

/** Normaliza al guardar: sinónimos pasan a la etiqueta de la lista; lo demás se conserva tal cual. */
export function normalizarParentesco(valor: unknown): string {
  const v = String(valor ?? '').trim();
  if (!v) return '';
  const op = opcionParentesco(v);
  return op === PARENTESCO_OTRO ? v : op;
}
