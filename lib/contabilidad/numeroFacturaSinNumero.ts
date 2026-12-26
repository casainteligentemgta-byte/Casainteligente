/**
 * Número propio para documentos de compra que llegan sin número (notas de entrega,
 * facturas con el número ilegible, «S/N», «Si», «0», etc.).
 *
 * compras_facturas tiene UNIQUE (numero_factura, proveedor_rif): dos «S/N» del mismo
 * proveedor chocan. En vez de «S/N» se guarda un número único y estable:
 *
 *   NE-<YYYYMMDD de la fecha del documento>-<8 primeros caracteres del id>
 *   p. ej. NE-20261201-BF04603F
 *
 * - NE = nota de entrega; SN = factura u otro documento sin número.
 * - El id es el de la fila de la cola del canal (o el purchase_invoice_id / un uuid
 *   cuando no viene del canal). Con el mismo id siempre sale el mismo número, así que un
 *   reintento de confirmación no crea otro distinto.
 */

import { esNumeroDocumentoPlaceholder } from '@/lib/almacen/documentoRecepcionCampo';

export type TipoNumeroPropio = 'nota_entrega' | 'documento';

const RE_NUMERO_PROPIO = /^(NE|SN)-\d{8}-[A-Z0-9]{8}$/i;

/** Ya es un número propio generado por esta regla. */
export function esNumeroPropioSinNumero(numero: string | null | undefined): boolean {
  return RE_NUMERO_PROPIO.test(String(numero ?? '').trim());
}

/** Vacío, null, «S/N», «SN», «Si», «0»… (no es un número real del proveedor). */
export function esNumeroFacturaVacio(numero: string | null | undefined): boolean {
  const n = String(numero ?? '').trim();
  if (!n) return true;
  return esNumeroDocumentoPlaceholder(n);
}

/**
 * Número real del proveedor o null. Los números propios generados cuentan como «sin número»
 * (sirve para los chequeos de duplicado por proveedor + fecha + total).
 */
export function numeroFacturaRealONull(numero: string | null | undefined): string | null {
  if (esNumeroFacturaVacio(numero) || esNumeroPropioSinNumero(numero)) return null;
  return String(numero ?? '').trim();
}

function ymdDesdeFecha(fecha: string | Date | null | undefined): string {
  if (typeof fecha === 'string') {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(fecha.trim());
    if (m) return `${m[1]}${m[2]}${m[3]}`;
  }
  const d = fecha instanceof Date && !Number.isNaN(fecha.getTime()) ? fecha : new Date();
  // Día en Caracas (UTC-4, sin horario de verano).
  const caracas = new Date(d.getTime() - 4 * 60 * 60 * 1000);
  return caracas.toISOString().slice(0, 10).replace(/-/g, '');
}

function sufijoDesdeSemilla(semilla: string | null | undefined): string {
  const limpio = String(semilla ?? '')
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase();
  if (limpio.length >= 8) return limpio.slice(0, 8);
  const azar = globalThis.crypto.randomUUID().replace(/-/g, '').toUpperCase();
  return (limpio + azar).slice(0, 8);
}

export function generarNumeroPropioSinNumero(params: {
  fecha?: string | Date | null;
  /** id de la fila del canal, purchase_invoice_id, etc. Sin semilla se usa un uuid al azar. */
  semilla?: string | null;
  tipo?: TipoNumeroPropio;
}): string {
  const prefijo = params.tipo === 'documento' ? 'SN' : 'NE';
  return `${prefijo}-${ymdDesdeFecha(params.fecha)}-${sufijoDesdeSemilla(params.semilla)}`;
}

/**
 * Si el número es real lo devuelve igual (recortado). Si está vacío o es «S/N», genera el
 * número propio. Nunca devuelve «S/N».
 */
export function resolverNumeroFacturaCompra(
  numero: string | null | undefined,
  params: { fecha?: string | Date | null; semilla?: string | null; tipo?: TipoNumeroPropio },
): { numero: string; generado: boolean } {
  const crudo = String(numero ?? '').trim();
  if (!esNumeroFacturaVacio(crudo)) return { numero: crudo.slice(0, 80), generado: false };
  return { numero: generarNumeroPropioSinNumero(params), generado: true };
}
