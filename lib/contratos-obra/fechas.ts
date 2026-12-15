const MESES_ES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
] as const;

export type PartesFechaEs = { dia: string; mes: string; anio: string };

function parseFechaLocal(raw: string | null | undefined): Date | null {
  const t = (raw ?? '').trim();
  if (!t) return null;
  const ymd = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (ymd) {
    const d = new Date(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3]), 12, 0, 0);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const dmy = t.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    const d = new Date(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1]), 12, 0, 0);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(t.includes('T') ? t : `${t}T12:00:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function partesFechaEs(raw: string | null | undefined): PartesFechaEs {
  const d = parseFechaLocal(raw);
  if (!d) return { dia: '____', mes: '______________', anio: '______' };
  return {
    dia: String(d.getDate()),
    mes: MESES_ES[d.getMonth()] ?? '______________',
    anio: String(d.getFullYear()),
  };
}

export function formatoBsVe(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '______________';
  return new Intl.NumberFormat('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
}

export function hoyIsoLocal(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
