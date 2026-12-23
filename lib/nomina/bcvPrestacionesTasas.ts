/**
 * Tasas de interés del BCV aplicables a los intereses sobre prestaciones sociales (art. 143 LOTTT).
 *
 * Fuente oficial: https://www.bcv.org.ve/estadisticas/tasas-de-interes → fila
 * «Tasa de interés. Prestaciones sociales.» (columna mensual) →
 * https://www.bcv.org.ve/sites/default/files/GEE%20-%20Tasas%20de%20Interes/1_3_18.xlsx
 *
 * Este módulo solo parsea (sin red) para poder probarlo y reutilizarlo.
 */
import * as XLSX from 'xlsx';

export const BCV_TASAS_INTERES_PAGINA_URL = 'https://www.bcv.org.ve/estadisticas/tasas-de-interes';
export const BCV_PRESTACIONES_XLSX_URL =
  'https://www.bcv.org.ve/sites/default/files/GEE%20-%20Tasas%20de%20Interes/1_3_18.xlsx';

export type TasaPrestacionesBcv = {
  anio: number;
  mes: number;
  /** Promedio entre la activa y la pasiva, % anual (art. 143 tercer aparte). */
  tasa_promedio: number;
  /** Tasa activa, % anual (opcional en la tabla). */
  tasa_activa: number | null;
  gaceta_numero: string | null;
  /** Fecha de la Gaceta Oficial, ISO yyyy-mm-dd. */
  gaceta_fecha: string | null;
};

export type ParseoPrestacionesBcv = {
  tasas: TasaPrestacionesBcv[];
  hoja: string;
  avisos: string[];
};

const MESES: Record<string, number> = {
  enero: 1,
  febrero: 2,
  marzo: 3,
  abril: 4,
  mayo: 5,
  junio: 6,
  julio: 7,
  agosto: 8,
  septiembre: 9,
  setiembre: 9,
  octubre: 10,
  noviembre: 11,
  diciembre: 12,
};

function sinAcentos(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function texto(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return v.toISOString();
  return String(v).replace(/\s+/g, ' ').trim();
}

function normal(v: unknown): string {
  return sinAcentos(texto(v)).toLowerCase();
}

/** Número de porcentaje: 52.39, "52,39", "52.39 %". Devuelve null si no es un número válido. */
export function parsePorcentaje(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let s = texto(v).replace(/%/g, '').replace(/\s/g, '');
  if (!s) return null;
  if (s.includes(',') && s.includes('.')) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** Fecha de Gaceta: Date, serial de Excel o texto dd/mm/yyyy. */
export function parseFechaGaceta(v: unknown): string | null {
  if (v === null || v === undefined || v === '') return null;
  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    // SheetJS con cellDates puede devolver la fecha con un pequeño desfase; se redondea al día.
    const d = new Date(v.getTime() + 12 * 3600 * 1000);
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  }
  if (typeof v === 'number' && Number.isFinite(v) && v > 1000) {
    const ms = Math.round((v - 25569) * 86400 * 1000);
    const d = new Date(ms);
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  }
  const s = texto(v);
  let m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
  if (m) {
    let y = Number(m[3]);
    if (y < 100) y += y < 50 ? 2000 : 1900;
    return `${y}-${pad(Number(m[2]))}-${pad(Number(m[1]))}`;
  }
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  return null;
}

function mesDeEtiqueta(v: unknown): number | null {
  const s = normal(v);
  if (!s) return null;
  return MESES[s] ?? null;
}

function anioDeCelda(v: unknown): number | null {
  if (typeof v === 'number' && Number.isInteger(v) && v >= 1970 && v <= 2200) return v;
  const s = texto(v);
  if (/^(19|20|21)\d{2}$/.test(s)) return Number(s);
  return null;
}

/**
 * Lee el libro del BCV. Busca la hoja cuya cabecera dice «PRESTACIONES SOCIALES» y localiza las
 * columnas por su título (Promedio entre Activa y Pasiva / Activa / Gaceta Número / Fecha),
 * de modo que un cambio de posición de columnas no rompa la lectura.
 */
export function parseLibroPrestacionesBcv(buf: Buffer | Uint8Array): ParseoPrestacionesBcv {
  const wb = XLSX.read(buf, { type: 'buffer', cellDates: true });
  const avisos: string[] = [];

  type Hoja = { nombre: string; filas: unknown[][] };
  const hojas: Hoja[] = wb.SheetNames.map((nombre) => ({
    nombre,
    filas: XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[nombre], { header: 1, raw: true, defval: null }),
  }));

  const esHojaPrestaciones = (h: Hoja) =>
    h.filas
      .slice(0, 15)
      .some((f) => (f ?? []).some((c) => normal(c).includes('intereses sobre prestaciones sociales')));

  const candidatas = hojas.filter(esHojaPrestaciones);
  const hoja = candidatas[0] ?? hojas[0];
  if (!hoja) throw new Error('El archivo del BCV no tiene hojas.');
  if (!candidatas.length) {
    throw new Error('El archivo descargado no parece ser la tabla de tasas de prestaciones sociales del BCV.');
  }

  // Cabecera: localizar columnas.
  let colPromedio = -1;
  let colActiva = -1;
  let colGaceta = -1;
  let colFecha = -1;
  let filaCabecera = -1;
  for (let i = 0; i < Math.min(hoja.filas.length, 20); i++) {
    const f = hoja.filas[i] ?? [];
    const idxProm = f.findIndex((c) => normal(c).includes('promedio'));
    if (idxProm >= 0) {
      colPromedio = idxProm;
      filaCabecera = i;
      const idxAct = f.findIndex((c, j) => j !== idxProm && /^activa\b/.test(normal(c)));
      colActiva = idxAct;
      colGaceta = f.findIndex((c) => normal(c).includes('gaceta'));
      break;
    }
  }
  if (filaCabecera < 0 || colPromedio < 0) {
    throw new Error('No se encontró la columna «Promedio entre Activa y Pasiva» en la tabla del BCV.');
  }
  for (let i = filaCabecera; i < Math.min(hoja.filas.length, filaCabecera + 4); i++) {
    const f = hoja.filas[i] ?? [];
    const idxFecha = f.findIndex((c) => normal(c) === 'fecha');
    if (idxFecha >= 0) {
      colFecha = idxFecha;
      if (colGaceta < 0) colGaceta = f.findIndex((c) => normal(c) === 'numero');
      break;
    }
  }
  if (colActiva < 0) avisos.push('No se encontró la columna «Activa»; se guarda solo la tasa promedio.');

  const tasas: TasaPrestacionesBcv[] = [];
  const vistos = new Set<string>();
  let anioActual: number | null = null;

  for (let i = filaCabecera + 1; i < hoja.filas.length; i++) {
    const f = hoja.filas[i] ?? [];
    const etiqueta = f[0];
    const t0 = texto(etiqueta);
    if (/^fin$/i.test(t0)) break;
    if (/^\d+\//.test(t0) && tasas.length > 0 && anioActual !== null && anioActual < 1998) break; // notas al pie

    const anio = anioDeCelda(etiqueta);
    if (anio !== null) {
      anioActual = anio;
      continue;
    }
    const mes = mesDeEtiqueta(etiqueta);
    if (mes === null || anioActual === null) continue; // p. ej. «19/06 - 30/06» de 1997

    const promedio = parsePorcentaje(f[colPromedio]);
    if (promedio === null) continue; // mes aún no publicado
    if (promedio < 0 || promedio > 1000) {
      avisos.push(`Tasa fuera de rango en ${t0} ${anioActual}: ${promedio}`);
      continue;
    }
    const activa = colActiva >= 0 ? parsePorcentaje(f[colActiva]) : null;
    const key = `${anioActual}-${mes}`;
    if (vistos.has(key)) {
      avisos.push(`Mes repetido en la tabla del BCV: ${t0} ${anioActual}; se usa la primera aparición.`);
      continue;
    }
    vistos.add(key);
    const gacetaRaw = colGaceta >= 0 ? f[colGaceta] : null;
    tasas.push({
      anio: anioActual,
      mes,
      tasa_promedio: Math.round(promedio * 10000) / 10000,
      tasa_activa: activa === null ? null : Math.round(activa * 10000) / 10000,
      gaceta_numero: gacetaRaw === null || gacetaRaw === undefined || gacetaRaw === '' ? null : texto(gacetaRaw),
      gaceta_fecha: colFecha >= 0 ? parseFechaGaceta(f[colFecha]) : null,
    });
  }

  if (tasas.length === 0) throw new Error('No se leyó ninguna tasa mensual en la tabla del BCV.');
  tasas.sort((a, b) => b.anio - a.anio || b.mes - a.mes);
  return { tasas, hoja: hoja.nombre, avisos };
}

/**
 * Busca en https://www.bcv.org.ve/estadisticas/tasas-de-interes el enlace de descarga de la fila
 * «Tasa de interés. Prestaciones sociales.» Si no lo encuentra devuelve null (se usa la URL conocida).
 */
export function buscarEnlacePrestacionesEnHtml(html: string): string | null {
  const filas = html.split(/<tr[\s>]/i);
  for (const fila of filas) {
    const plano = sinAcentos(fila.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').toLowerCase();
    if (!plano.includes('prestaciones sociales')) continue;
    const hrefs = Array.from(fila.matchAll(/href="([^"]+\.xlsx?)"/gi)).map((m) => m[1]);
    if (!hrefs.length) continue;
    const elegido = hrefs.find((h) => /1_3_18/i.test(h)) ?? hrefs[0];
    try {
      const u = new URL(elegido.replace(/&amp;/g, '&'), BCV_TASAS_INTERES_PAGINA_URL);
      if (u.protocol !== 'https:' || !['www.bcv.org.ve', 'bcv.org.ve'].includes(u.hostname)) return null;
      return u.toString();
    } catch {
      return null;
    }
  }
  return null;
}

/** Texto para la columna fuente: «BCV 1_3_18.xlsx · G.O. 43.510 del 26/11/2026». */
export function fuenteTasaBcv(t: TasaPrestacionesBcv): string {
  const partes = ['BCV (descarga automática 1_3_18.xlsx)'];
  if (t.gaceta_numero) {
    const n = Number(t.gaceta_numero);
    const num = Number.isFinite(n) ? n.toLocaleString('es-VE') : t.gaceta_numero;
    let f = '';
    if (t.gaceta_fecha) {
      const [y, m, d] = t.gaceta_fecha.split('-');
      f = ` del ${d}/${m}/${y}`;
    }
    partes.push(`G.O. ${num}${f}`);
  }
  return partes.join(' · ').slice(0, 200);
}

export function claveMes(anio: number, mes: number): number {
  return anio * 12 + (mes - 1);
}

/** Mes anterior al actual en hora de Caracas (UTC-4), que es el último que el BCV pudo haber publicado. */
export function mesAnteriorCaracas(ahora: Date = new Date()): { anio: number; mes: number } {
  const caracas = new Date(ahora.getTime() - 4 * 3600 * 1000);
  let anio = caracas.getUTCFullYear();
  let mes = caracas.getUTCMonth() + 1 - 1;
  if (mes === 0) {
    mes = 12;
    anio -= 1;
  }
  return { anio, mes };
}
