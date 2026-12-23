/**
 * Descarga desde www.bcv.org.ve la tabla de tasas de interés sobre prestaciones sociales.
 * Solo servidor (node:https). Reutiliza el Agent TLS de la tasa diaria, que suma el
 * intermedio Sectigo que el BCV no envía (sin desactivar la verificación del certificado).
 */
import https from 'node:https';
import { createBcvHttpsAgent } from '@/lib/finanzas/bcvOficialFetch';
import {
  BCV_PRESTACIONES_XLSX_URL,
  BCV_TASAS_INTERES_PAGINA_URL,
  buscarEnlacePrestacionesEnHtml,
  parseLibroPrestacionesBcv,
  type ParseoPrestacionesBcv,
} from '@/lib/nomina/bcvPrestacionesTasas';

const HOSTS = new Set(['www.bcv.org.ve', 'bcv.org.ve']);
const MAX_BYTES = 8 * 1024 * 1024;

function esUrlBcv(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && HOSTS.has(u.hostname);
  } catch {
    return false;
  }
}

export async function descargarBcv(
  url: string,
  opts?: { timeoutMs?: number; agent?: https.Agent; accept?: string },
): Promise<Buffer> {
  const timeoutMs = opts?.timeoutMs ?? 25_000;
  const agent = opts?.agent ?? createBcvHttpsAgent();

  const once = (actual: string, hops: number): Promise<Buffer> =>
    new Promise((resolve, reject) => {
      if (hops > 4) return reject(new Error('Demasiadas redirecciones en bcv.org.ve'));
      if (!esUrlBcv(actual)) return reject(new Error(`URL fuera de bcv.org.ve: ${actual}`));
      const req = https.get(
        actual,
        {
          agent,
          headers: {
            Accept: opts?.accept ?? '*/*',
            'User-Agent': 'CasaInteligente/1.0 (sync tasas interes prestaciones BCV)',
          },
        },
        (res) => {
          const loc = res.headers.location;
          if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && loc) {
            res.resume();
            resolve(once(new URL(loc, actual).toString(), hops + 1));
            return;
          }
          if (!res.statusCode || res.statusCode >= 400) {
            res.resume();
            reject(new Error(`BCV HTTP ${res.statusCode ?? 'sin estado'} al leer ${actual}`));
            return;
          }
          const chunks: Buffer[] = [];
          let total = 0;
          res.on('data', (c) => {
            const b = Buffer.isBuffer(c) ? c : Buffer.from(c);
            total += b.length;
            if (total > MAX_BYTES) {
              req.destroy(new Error('El archivo del BCV es demasiado grande.'));
              return;
            }
            chunks.push(b);
          });
          res.on('end', () => resolve(Buffer.concat(chunks)));
          res.on('error', reject);
        },
      );
      req.setTimeout(timeoutMs, () => req.destroy(new Error('Timeout al leer www.bcv.org.ve')));
      req.on('error', reject);
    });

  return once(url, 0);
}

export type DescargaPrestacionesBcv = ParseoPrestacionesBcv & {
  urlArchivo: string;
  enlaceDesdePagina: boolean;
};

/**
 * 1) Lee la página de tasas de interés y ubica el enlace de «Prestaciones sociales».
 * 2) Descarga el xlsx (si la página falla, usa la URL conocida 1_3_18.xlsx).
 * 3) Lo parsea.
 */
export async function obtenerTasasPrestacionesBcv(opts?: { timeoutMs?: number }): Promise<DescargaPrestacionesBcv> {
  const agent = createBcvHttpsAgent();
  let urlArchivo = BCV_PRESTACIONES_XLSX_URL;
  let enlaceDesdePagina = false;
  try {
    const html = (await descargarBcv(BCV_TASAS_INTERES_PAGINA_URL, { timeoutMs: opts?.timeoutMs, agent })).toString(
      'utf8',
    );
    const enlace = buscarEnlacePrestacionesEnHtml(html);
    if (enlace) {
      urlArchivo = enlace;
      enlaceDesdePagina = true;
    }
  } catch {
    // La página puede cambiar o fallar; el archivo tiene URL estable.
  }
  let archivo: Buffer;
  try {
    archivo = await descargarBcv(urlArchivo, { timeoutMs: opts?.timeoutMs, agent });
  } catch (e) {
    if (urlArchivo !== BCV_PRESTACIONES_XLSX_URL) {
      urlArchivo = BCV_PRESTACIONES_XLSX_URL;
      enlaceDesdePagina = false;
      archivo = await descargarBcv(urlArchivo, { timeoutMs: opts?.timeoutMs, agent });
    } else {
      throw e;
    }
  }
  if (archivo.length < 4 || archivo[0] !== 0x50 || archivo[1] !== 0x4b) {
    // xlsx = zip (PK..). Un .xls antiguo empieza con D0 CF; SheetJS igual lo lee, así que solo se rechaza HTML.
    const inicio = archivo.subarray(0, 200).toString('utf8').toLowerCase();
    if (inicio.includes('<html') || inicio.includes('<!doctype')) {
      throw new Error('El BCV devolvió una página HTML en lugar del archivo de tasas.');
    }
  }
  const parseo = parseLibroPrestacionesBcv(archivo);
  return { ...parseo, urlArchivo, enlaceDesdePagina };
}
