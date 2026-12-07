import type { FiltrosFacturaCanal } from '@/lib/contabilidad/filtrosFacturaCanal';

/**
 * Presentación de los filtros de «Facturas del canal» como chips.
 * Solo describe cómo se agrupan y resumen los campos; el filtrado sigue en
 * `filtrarFilasFacturaCanal`.
 */

export type CampoFiltroCanal =
  | 'fechaDesde'
  | 'fechaHasta'
  | 'proveedor'
  | 'rif'
  | 'montoMinBs'
  | 'montoMaxBs'
  | 'montoMinUsd'
  | 'montoMaxUsd'
  | 'articulo'
  | 'cantidadMin'
  | 'cantidadMax';

export type ChipFiltroCanalId =
  | 'fecha'
  | 'proveedor'
  | 'rif'
  | 'montoBs'
  | 'montoUsd'
  | 'articulo'
  | 'cantidad';

type EntradaChip = {
  campo: CampoFiltroCanal;
  etiqueta: string;
  tipo: 'date' | 'search' | 'decimal';
  placeholder?: string;
};

export type ChipFiltroCanal = {
  id: ChipFiltroCanalId;
  etiqueta: string;
  /** Una entrada = texto; dos = rango (desde/hasta o mín/máx) lado a lado. */
  campos: EntradaChip[];
  /** Sufijo de unidad para el resumen del rango (Bs, USD…). */
  unidad?: string;
};

export const CHIPS_FILTRO_CANAL: readonly ChipFiltroCanal[] = [
  {
    id: 'fecha',
    etiqueta: 'Fecha',
    campos: [
      { campo: 'fechaDesde', etiqueta: 'Desde', tipo: 'date' },
      { campo: 'fechaHasta', etiqueta: 'Hasta', tipo: 'date' },
    ],
  },
  {
    id: 'proveedor',
    etiqueta: 'Proveedor',
    campos: [{ campo: 'proveedor', etiqueta: 'Proveedor', tipo: 'search', placeholder: 'Nombre' }],
  },
  {
    id: 'rif',
    etiqueta: 'RIF',
    campos: [{ campo: 'rif', etiqueta: 'RIF', tipo: 'search', placeholder: 'J-…' }],
  },
  {
    id: 'montoBs',
    etiqueta: 'Monto Bs',
    unidad: 'Bs',
    campos: [
      { campo: 'montoMinBs', etiqueta: 'Mín. (Bs)', tipo: 'decimal' },
      { campo: 'montoMaxBs', etiqueta: 'Máx. (Bs)', tipo: 'decimal' },
    ],
  },
  {
    id: 'montoUsd',
    etiqueta: 'Monto USD',
    unidad: 'USD',
    campos: [
      { campo: 'montoMinUsd', etiqueta: 'Mín. (USD)', tipo: 'decimal' },
      { campo: 'montoMaxUsd', etiqueta: 'Máx. (USD)', tipo: 'decimal' },
    ],
  },
  {
    id: 'articulo',
    etiqueta: 'Artículo',
    campos: [
      { campo: 'articulo', etiqueta: 'Artículo', tipo: 'search', placeholder: 'Descripción o código' },
    ],
  },
  {
    id: 'cantidad',
    etiqueta: 'Cantidad',
    campos: [
      { campo: 'cantidadMin', etiqueta: 'Mín.', tipo: 'decimal' },
      { campo: 'cantidadMax', etiqueta: 'Máx.', tipo: 'decimal' },
    ],
  },
];

const MAX_RESUMEN = 14;

function valor(filtros: FiltrosFacturaCanal, campo: CampoFiltroCanal): string {
  return (filtros[campo] ?? '').trim();
}

function recortar(s: string, max = MAX_RESUMEN): string {
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

/** `2026-11-24` → `24-11`; cualquier otro formato se deja igual. */
export function fechaCortaFiltro(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  return m ? `${m[3]}-${m[2]}` : iso.trim();
}

export function chipFiltroActivo(chip: ChipFiltroCanal, filtros: FiltrosFacturaCanal): boolean {
  return chip.campos.some((c) => valor(filtros, c.campo) !== '');
}

/**
 * Resumen corto para mostrar dentro del chip cuando tiene valor
 * (p. ej. «≥ 10 USD», «24-11 → 30-11», «Distupeca»). Cadena vacía si no hay valor.
 */
export function resumenChipFiltro(chip: ChipFiltroCanal, filtros: FiltrosFacturaCanal): string {
  if (chip.campos.length === 1) {
    return recortar(valor(filtros, chip.campos[0].campo));
  }
  const [a, b] = chip.campos;
  const esFecha = a.tipo === 'date';
  const fmt = (s: string) => (esFecha ? fechaCortaFiltro(s) : s);
  const desde = fmt(valor(filtros, a.campo));
  const hasta = fmt(valor(filtros, b.campo));
  const unidad = chip.unidad ? ` ${chip.unidad}` : '';
  let texto = '';
  if (desde && hasta) texto = esFecha ? `${desde} → ${hasta}` : `${desde}–${hasta}${unidad}`;
  else if (desde) texto = esFecha ? `desde ${desde}` : `≥ ${desde}${unidad}`;
  else if (hasta) texto = esFecha ? `hasta ${hasta}` : `≤ ${hasta}${unidad}`;
  return recortar(texto, 18);
}

/** Campos que hay que vaciar al pulsar la «x» del chip. */
export function camposDeChip(id: ChipFiltroCanalId): CampoFiltroCanal[] {
  const chip = CHIPS_FILTRO_CANAL.find((c) => c.id === id);
  return chip ? chip.campos.map((c) => c.campo) : [];
}
