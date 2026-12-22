import type { ResultadoNominaCompleta } from '@/lib/nomina/calcularNominaCompleta';

export const TOKEN_RECIBO_TTL_MS = 21 * 24 * 60 * 60 * 1000;
export const BUCKET_NOMINA_RECIBOS = 'nomina-recibos';

export const ESTADOS_RECIBO = ['generado', 'enviado', 'visto', 'firmado', 'observado'] as const;
export type EstadoReciboPago = (typeof ESTADOS_RECIBO)[number];

export type MetaReciboNominaCompleto = {
  cara: 'legal' | 'patio' | 'adelanto';
  empresa: string;
  empresaRif: string;
  obra: string;
  trabajadorNombre: string;
  trabajadorCedula: string;
  cargoOficio: string;
  nivelTabulador: number | null;
  semanaInicio: string;
  semanaFin: string;
  diasLaborados: number;
  formaPago: string;
  tasaBcvFecha: string | null;
  solicitudTexto?: string;
  firmanteNombre?: string;
  firmaPngDataUrl?: string | null;
};

export function etiquetaFormaPago(raw: string | null | undefined): string {
  const k = String(raw ?? 'transferencia_bs');
  if (k === 'efectivo_bs') return 'Efectivo en bolívares';
  if (k === 'mixto') return 'Mixto';
  return 'Transferencia en bolívares (al BCV del día de pago)';
}

export function buildUrlReciboTrabajador(baseUrl: string, reciboId: string, token: string): string {
  const base = baseUrl.trim().replace(/\/$/, '');
  return `${base}/registro/recibo-pago/${encodeURIComponent(reciboId)}?token=${encodeURIComponent(token)}`;
}

export function mensajeWhatsappRecibo(opts: {
  nombre: string;
  empresa: string;
  obra: string;
  semanaInicio: string;
  semanaFin: string;
  url: string;
}): string {
  const primer = opts.nombre.trim().split(/\s+/)[0] || 'trabajador(a)';
  return [
    `Hola ${primer}. Te escribe RRHH de ${opts.empresa || 'la empresa'} por la obra ${opts.obra || ''}.`,
    `Tu recibo de pago de la semana ${opts.semanaInicio} al ${opts.semanaFin} está listo. Revísalo, confirma tu cédula y fírmalo en este enlace personal (no lo compartas):`,
    opts.url,
    'El enlace caduca en 21 días. Si no estás de acuerdo con algún monto, usa «Observar» en la misma pantalla.',
  ].join('\n\n');
}

export function pathPdfRecibo(periodoId: string, reciboId: string, firmado: boolean): string {
  return `periodos/${periodoId}/${reciboId}${firmado ? '-firmado' : ''}.pdf`;
}

export function pathFirmaRecibo(periodoId: string, reciboId: string): string {
  return `periodos/${periodoId}/${reciboId}-firma.png`;
}

export function esResultadoCompleto(calc: unknown): calc is ResultadoNominaCompleta {
  if (!calc || typeof calc !== 'object') return false;
  const c = calc as Record<string, unknown>;
  return Boolean(c.deducciones) && Boolean(c.recargos) && 'netoUsd' in c;
}
