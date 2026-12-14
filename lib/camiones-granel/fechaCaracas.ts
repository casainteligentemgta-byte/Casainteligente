/** Día civil en Venezuela (America/Caracas) para informes y anti-duplicado. */

export function isoDiaCaracas(fecha: Date | string = new Date()): string {
  const d = typeof fecha === 'string' ? new Date(fecha) : fecha;
  if (Number.isNaN(d.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas' }).format(d);
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

export function yyyymmddCaracasDesdeIso(iso: string): string {
  return isoDiaCaracas(iso).replace(/-/g, '');
}

export function inicioDiaCaracasIso(diaIso: string): string {
  const d = diaIso.trim().slice(0, 10);
  return `${d}T04:00:00.000Z`;
}

export function finDiaCaracasIso(diaIso: string): string {
  const d = new Date(`${diaIso.trim().slice(0, 10)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  const next = d.toISOString().slice(0, 10);
  return `${next}T04:00:00.000Z`;
}
