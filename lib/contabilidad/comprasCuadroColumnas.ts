/**
 * Esquema único de columnas del cuadro de compras (UI, CSV, TSV, PDF).
 * Evita que encabezados y contenido se desfasen entre vistas.
 * Cada monto va en su moneda: P.U. USD / P.U. Bs / Subtotal USD / Subtotal Bs.
 */

/** Columnas numéricas (alineadas a la derecha en PDF). */
export const COMPRAS_CUADRO_COLUMNAS_NUMERICAS = [
  'Cant.',
  'P.U. USD',
  'P.U. Bs',
  'Subtotal USD',
  'Subtotal Bs',
  'Tasa BCV',
] as const;

export const COMPRAS_CUADRO_HEADERS = [
  'Fecha',
  'Factura',
  'Proveedor',
  'RIF',
  'Almacén',
  'Artículo',
  'Código',
  'Cant.',
  'Moneda',
  'P.U. USD',
  'P.U. Bs',
  'Subtotal USD',
  'Subtotal Bs',
  'Tasa BCV',
  'Estado',
  'Entidad',
  'Obra / Proyecto',
] as const;

export type CompraCuadroHeader = (typeof COMPRAS_CUADRO_HEADERS)[number];
