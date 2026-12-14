/** Placa venezolana para camiones a granel: mayúsculas, sin espacios ni guiones. */

const MIN_LEN = 4;
const MAX_LEN = 12;

export function normalizarPlaca(raw: string | null | undefined): string | null {
  const t = String(raw ?? '')
    .trim()
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Z0-9]/g, '');
  if (t.length < MIN_LEN) return null;
  return t.slice(0, MAX_LEN);
}

export function placaValida(placa: string | null | undefined): placa is string {
  return Boolean(placa && /^[A-Z0-9]{4,12}$/.test(placa));
}

export function redondearM3(valor: number): number {
  if (!Number.isFinite(valor)) return 0;
  return Math.round(valor * 1000) / 1000;
}

export function m3Iguales(a: number, b: number): boolean {
  return redondearM3(a) === redondearM3(b);
}
