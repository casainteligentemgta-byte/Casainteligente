/** Venezuela no usa horario de verano: UTC-4 fijo. */
export const OFFSET_VE_MIN = -240;

/** Fecha local (YYYY-MM-DD) en Venezuela de un instante ISO. */
export function fechaLocalVE(iso: string | Date): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return '';
  return new Date(d.getTime() + OFFSET_VE_MIN * 60_000).toISOString().slice(0, 10);
}

/** Hora local HH:MM en Venezuela. */
export function horaLocalVE(iso: string | Date | null | undefined): string {
  if (!iso) return '';
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return '';
  return new Date(d.getTime() + OFFSET_VE_MIN * 60_000).toISOString().slice(11, 16);
}

export function diaSemanaIso(fecha: string): number {
  const [y, m, d] = fecha.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function sumarDias(fecha: string, dias: number): string {
  const [y, m, d] = fecha.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + dias)).toISOString().slice(0, 10);
}
