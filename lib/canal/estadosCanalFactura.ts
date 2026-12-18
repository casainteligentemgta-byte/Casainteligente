/**
 * Estados de `ci_facturas_canal_pendientes` y bandejas de la UI del canal.
 * Puro: sin I/O.
 */

export const ESTADOS_CANAL_FACTURA = [
  'recibido',
  'pendiente',
  'procesando',
  'extraido',
  'aprobado_sistema',
  'confirmado',
  'rechazado',
  'duplicado',
  'error',
  'error_ocr',
] as const;

export type EstadoCanalFactura = (typeof ESTADOS_CANAL_FACTURA)[number];

export type BandejaCanalFactura = 'activos' | 'errores' | 'duplicados' | 'todos';

export const PREFIJO_MENSAJE_DUPLICADO = 'Duplicado:';

export function estadoCanalDe(row: { estado?: string | null }): string {
  return String(row.estado ?? '').trim().toLowerCase();
}

/** Cierre automático o humano de una foto/documento repetido. */
export function esEstadoDuplicadoCanal(row: {
  estado?: string | null;
  mensaje_error?: string | null;
}): boolean {
  const estado = estadoCanalDe(row);
  if (estado === 'duplicado') return true;
  if (estado !== 'rechazado') return false;
  const msg = String(row.mensaje_error ?? '');
  return msg.startsWith(PREFIJO_MENSAJE_DUPLICADO) || /duplicad/i.test(msg);
}

/** Fallos reales de lectura/OCR. Un duplicado no entra aquí. */
export function esEstadoErrorRealCanal(row: { estado?: string | null }): boolean {
  const estado = estadoCanalDe(row);
  return estado === 'error' || estado === 'error_ocr';
}

export function filaEnBandejaCanal(
  row: { estado?: string | null; mensaje_error?: string | null },
  bandeja: BandejaCanalFactura | '' | null | undefined,
): boolean {
  const b = (bandeja || 'activos') as BandejaCanalFactura;
  if (b === 'todos') return true;
  if (b === 'duplicados') return esEstadoDuplicadoCanal(row);
  if (b === 'errores') return esEstadoErrorRealCanal(row) && !esEstadoDuplicadoCanal(row);
  // activos: cola de trabajo, sin duplicados ni rechazos
  const estado = estadoCanalDe(row);
  if (esEstadoDuplicadoCanal(row)) return false;
  if (estado === 'rechazado') return false;
  return true;
}

export function etiquetaEstadoCanal(estado: string | null | undefined): string {
  switch (estadoCanalDe({ estado })) {
    case 'duplicado':
      return 'Duplicado';
    case 'error_ocr':
      return 'Error OCR';
    case 'error':
      return 'Error';
    case 'procesando':
      return 'Procesando';
    case 'pendiente':
      return 'Pendiente';
    case 'recibido':
      return 'Recibido';
    case 'extraido':
      return 'Extraído';
    case 'confirmado':
      return 'Confirmado';
    case 'rechazado':
      return 'Rechazado';
    case 'aprobado_sistema':
      return 'Aprobado';
    default:
      return String(estado ?? '').trim() || '—';
  }
}

export function claseEstadoCanal(estado: string | null | undefined): string {
  const e = estadoCanalDe({ estado });
  if (e === 'duplicado') return 'text-zinc-400';
  if (e === 'error' || e === 'error_ocr') return 'text-red-300';
  if (e === 'procesando' || e === 'pendiente' || e === 'recibido') return 'text-amber-300';
  if (e === 'confirmado' || e === 'aprobado_sistema') return 'text-emerald-300';
  if (e === 'rechazado') return 'text-zinc-500';
  return 'text-violet-300';
}
