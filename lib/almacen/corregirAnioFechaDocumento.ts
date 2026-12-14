/**
 * Normalización y corrección de año en fechas extraídas por OCR.
 *
 * Los modelos (Gemini y los de respaldo tras 503) a menudo leen 2026 como 2020
 * (el 6 parece 0) o arrastran un año de entrenamiento. Se aplica a todos los
 * tipos de documento (factura, nota de entrega, recibo, etc.) sin importar el modelo.
 *
 * No toca fechas del año actual ni del año anterior (atrasos legítimos).
 */

/** Venezuela no usa DST: UTC−4. */
const OFFSET_CARACAS_MS = 4 * 60 * 60 * 1000;

/**
 * Años de atraso a partir de los cuales un año pasado se considera OCR erróneo
 * (p. ej. 2020 o 2023 leídos en 2026). El año anterior se conserva siempre.
 */
export const ANIOS_DIFERENCIA_PARA_CORREGIR = 3;

export function hoyIsoCaracas(ahora: Date = new Date()): string {
  return new Date(ahora.getTime() - OFFSET_CARACAS_MS).toISOString().slice(0, 10);
}

export function esFechaIsoValida(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  if (!y || !m || !d) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function fechaIsoDePartes(y: number, m: number, d: number): string | null {
  const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return esFechaIsoValida(iso) ? iso : null;
}

function diasCiviles(isoA: string, isoB: string): number {
  const a = new Date(`${isoA}T12:00:00.000Z`).getTime();
  const b = new Date(`${isoB}T12:00:00.000Z`).getTime();
  return Math.round((b - a) / (24 * 60 * 60 * 1000));
}

/**
 * Interpreta DD/MM/YYYY, YYYY-MM-DD y variantes. No corrige el año.
 * Devuelve null si no se puede leer una fecha real.
 */
export function parseFechaDocumento(raw: unknown): string | null {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!s) return null;

  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    return esFechaIsoValida(s) ? s : null;
  }

  const dmy = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
  if (dmy) {
    const day = dmy[1]!.padStart(2, '0');
    const month = dmy[2]!.padStart(2, '0');
    let year = dmy[3]!;
    if (year.length === 2) year = `20${year}`;
    const iso = `${year}-${month}-${day}`;
    return esFechaIsoValida(iso) ? iso : null;
  }

  const ymd = s.match(/^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})$/);
  if (ymd) {
    const iso = `${ymd[1]}-${ymd[2]!.padStart(2, '0')}-${ymd[3]!.padStart(2, '0')}`;
    return esFechaIsoValida(iso) ? iso : null;
  }

  return null;
}

/**
 * Si el año OCR está ≥ 3 años en el pasado, o es un año futuro, lo sustituye
 * por el año (o el anterior) que deja día/mes más cerca de hoy en Venezuela.
 */
export function corregirAnioFechaDocumento(
  fechaIso: string,
  ref: Date = new Date(),
): string {
  const s = String(fechaIso ?? '').trim().slice(0, 10);
  if (!esFechaIsoValida(s)) return s;

  const [y, m, d] = s.split('-').map(Number) as [number, number, number];
  const hoy = hoyIsoCaracas(ref);
  const hy = Number(hoy.slice(0, 4));

  if (y === hy) return s;
  // Año anterior: factura o nota atrasada, no se toca.
  if (y === hy - 1) return s;
  if (Math.abs(y - hy) < ANIOS_DIFERENCIA_PARA_CORREGIR && y < hy) return s;

  const candidatos = [hy, hy - 1]
    .map((anio) => fechaIsoDePartes(anio, m, d))
    .filter((iso): iso is string => Boolean(iso));
  if (candidatos.length === 0) return s;

  let mejor = candidatos[0]!;
  let mejorAbs = Math.abs(diasCiviles(mejor, hoy));
  for (const c of candidatos.slice(1)) {
    const abs = Math.abs(diasCiviles(c, hoy));
    if (abs < mejorAbs) {
      mejor = c;
      mejorAbs = abs;
    }
  }
  return mejor;
}

/** Parsea y corrige el año. Cadena vacía si no hay fecha usable. */
export function normalizarFechaDocumentoOcr(
  raw: unknown,
  ref: Date = new Date(),
): string {
  const parsed = parseFechaDocumento(raw);
  if (!parsed) return '';
  return corregirAnioFechaDocumento(parsed, ref);
}

export function aplicarCorreccionAnioAExtracted<T extends Record<string, unknown>>(
  extracted: T,
  ref: Date = new Date(),
): T {
  const raw = extracted.date ?? extracted.fecha;
  const corregida = normalizarFechaDocumentoOcr(raw, ref);
  if (!corregida) return extracted;
  const actual = typeof extracted.date === 'string' ? extracted.date.trim().slice(0, 10) : '';
  if (actual === corregida) return extracted;
  return { ...extracted, date: corregida };
}
