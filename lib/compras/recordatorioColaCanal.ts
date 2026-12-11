import type { SupabaseClient } from '@supabase/supabase-js';
import type { TelegramMessageExtra } from '@/lib/telegram/botApi';
import {
  monedaExtractedConfirmada,
  normalizarMonedaExtracted,
} from '@/lib/contabilidad/extractedCanal';
import {
  chatTelegramValido,
  escHtmlAviso,
  formatearFechaHoraCaracas,
  numeroDocumentoAviso,
} from '@/lib/telegram/avisoErrorCargaFactura';
import { destinatariosAuditoriaCanal } from '@/lib/compras/auditoriaCanalDiaria';
import { formatearMontoEs } from '@/lib/compras/recordatorioCompradores';

/**
 * Recordatorio diario de la cola del canal: documentos `extraido` pendientes de confirmar.
 * Cron `/api/cron/recordatorio-cola-canal` (08:10 Caracas). Escribe a administración
 * (mismos destinatarios que la auditoría diaria).
 */

export const ESTADOS_COLA_PENDIENTE_CONFIRMAR = ['extraido'] as const;
export const DIAS_DESTACAR_SIN_CONFIRMAR = 2;
export const MAX_LINEAS_COLA_RECORDATORIO = 10;

const BASE_URL_DEFECTO = 'https://casainteligente.company';
const SELECT_COLA =
  'id, estado, chat_id, chat_label, purchase_invoice_id, extracted, created_at';

export type ItemColaCanal = {
  id: string;
  etiqueta: string;
  comprador: string | null;
  createdAt: string;
  horas: number;
  monto: number | null;
  moneda: 'VES' | 'USD' | null;
  destacado: boolean;
};

export type ResumenColaCanal = {
  generadoAt: string;
  total: number;
  destacados: ItemColaCanal[];
  recientes: ItemColaCanal[];
  montoBs: number;
  montoUsd: number;
  sinMonto: number;
  items: ItemColaCanal[];
};

export type FilaColaCanal = {
  id?: string | null;
  estado?: string | null;
  chat_id?: string | null;
  chat_label?: string | null;
  purchase_invoice_id?: string | null;
  extracted?: Record<string, unknown> | null;
  created_at?: string | null;
};

function txt(v: unknown): string {
  return String(v ?? '').trim();
}

function numeroONull(v: unknown): number | null {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function horasDesde(iso: string | null | undefined, ahora: Date): number {
  const t = new Date(String(iso ?? '')).getTime();
  if (!Number.isFinite(t)) return 0;
  return Math.max(0, (ahora.getTime() - t) / (60 * 60 * 1000));
}

export function esPendienteColaConfirmar(row: {
  estado?: string | null;
  purchase_invoice_id?: string | null;
}): boolean {
  if (String(row.purchase_invoice_id ?? '').trim()) return false;
  const estado = String(row.estado ?? '').toLowerCase();
  return (ESTADOS_COLA_PENDIENTE_CONFIRMAR as readonly string[]).includes(estado);
}

export function itemDesdeFilaCola(row: FilaColaCanal, ahora: Date): ItemColaCanal | null {
  const id = txt(row.id);
  if (!id || !esPendienteColaConfirmar(row)) return null;
  const ex = (row.extracted ?? {}) as Record<string, unknown>;
  const numero = numeroDocumentoAviso((ex.invoice_number ?? ex.numero) as string | null);
  const proveedor = txt(ex.supplier_name ?? ex.proveedor);
  const esNota = txt(ex.document_kind) === 'nota_entrega_telegram';
  const doc = esNota ? 'Nota' : 'Factura';
  const etiqueta = `${doc} ${numero ?? 'sin número'}${proveedor ? ` · ${proveedor}` : ''}`;
  const comprador = txt(row.chat_label) || (chatTelegramValido(row.chat_id) ? `chat ${txt(row.chat_id)}` : null);
  const createdAt = String(row.created_at ?? '').trim();
  const horas = horasDesde(createdAt, ahora);
  const monto = esNota ? null : numeroONull(ex.total_amount);
  const monedaRaw = typeof ex.moneda === 'string' ? ex.moneda : null;
  const monedaConfirmada = monedaExtractedConfirmada(monedaRaw);
  const moneda = monto == null ? null : monedaConfirmada ? normalizarMonedaExtracted(monedaRaw) : null;
  return {
    id,
    etiqueta,
    comprador,
    createdAt,
    horas,
    monto,
    moneda,
    destacado: horas >= DIAS_DESTACAR_SIN_CONFIRMAR * 24,
  };
}

export function resumirColaCanal(filas: FilaColaCanal[], ahora: Date): ResumenColaCanal {
  const items = filas
    .map((f) => itemDesdeFilaCola(f, ahora))
    .filter((x): x is ItemColaCanal => x != null)
    .sort((a, b) => b.horas - a.horas || a.id.localeCompare(b.id));

  let montoBs = 0;
  let montoUsd = 0;
  let sinMonto = 0;
  for (const it of items) {
    if (it.monto == null) {
      sinMonto += 1;
      continue;
    }
    if (it.moneda === 'USD') montoUsd += it.monto;
    else montoBs += it.monto;
  }

  return {
    generadoAt: ahora.toISOString(),
    total: items.length,
    destacados: items.filter((i) => i.destacado),
    recientes: items.filter((i) => !i.destacado),
    montoBs,
    montoUsd,
    sinMonto,
    items,
  };
}

function textoHoras(horas: number): string {
  if (horas < 1) return 'menos de 1 h';
  if (horas < 48) return `${Math.round(horas)} h`;
  return `${Math.floor(horas / 24)} días`;
}

function lineaMontoAprox(r: ResumenColaCanal): string {
  const partes: string[] = [];
  if (r.montoBs) partes.push(`${formatearMontoEs(r.montoBs)} Bs`);
  if (r.montoUsd) partes.push(`${formatearMontoEs(r.montoUsd)} USD`);
  if (!partes.length) partes.push('sin montos leídos');
  let s = partes.join(' · ');
  if (r.sinMonto) s += ` (${r.sinMonto} sin monto)`;
  return s;
}

function urlFactura(base: string, id: string): string {
  return `${base}/contabilidad/compras/telegram/${id}`;
}

function lineaItem(it: ItemColaCanal, base: string): string {
  const partes = [escHtmlAviso(it.etiqueta)];
  if (it.comprador) partes.push(escHtmlAviso(it.comprador));
  if (it.monto != null) {
    const sufijo = it.moneda === 'USD' ? ' USD' : ' Bs';
    partes.push(`${formatearMontoEs(it.monto)}${sufijo}`);
  }
  return `• ${partes.join(' · ')} — ${textoHoras(it.horas)} <a href="${urlFactura(base, it.id)}">abrir</a>`;
}

/** Null si no hay nada pendiente (el cron no envía). */
export function construirMensajeRecordatorioCola(
  r: ResumenColaCanal,
  baseUrl: string = BASE_URL_DEFECTO,
): string | null {
  if (r.total === 0) return null;
  const base = baseUrl.replace(/\/$/, '');
  const fecha = formatearFechaHoraCaracas(r.generadoAt);
  const n = r.total;
  const titulo =
    n === 1
      ? '1 documento pendiente de confirmar'
      : `${n} documentos pendientes de confirmar`;
  const out: string[] = [
    `📥 <b>Cola del canal · ${escHtmlAviso(titulo)}</b>`,
  ];
  if (fecha) out.push(`<i>${escHtmlAviso(fecha)} (hora Caracas)</i>`);
  out.push(`Monto aproximado: ${escHtmlAviso(lineaMontoAprox(r))}`);

  if (r.destacados.length) {
    out.push(
      '',
      `<b>⚠️ Llevan más de ${DIAS_DESTACAR_SIN_CONFIRMAR} días sin confirmar</b> (${r.destacados.length})`,
    );
    for (const it of r.destacados.slice(0, MAX_LINEAS_COLA_RECORDATORIO)) {
      out.push(lineaItem(it, base));
    }
    if (r.destacados.length > MAX_LINEAS_COLA_RECORDATORIO) {
      out.push(`… y ${r.destacados.length - MAX_LINEAS_COLA_RECORDATORIO} más`);
    }
  }

  if (r.recientes.length && r.destacados.length) {
    out.push('', `<i>${r.recientes.length} con menos de ${DIAS_DESTACAR_SIN_CONFIRMAR} días.</i>`);
  } else if (r.recientes.length && !r.destacados.length) {
    out.push('', `<b>Pendientes recientes</b> (${r.recientes.length})`);
    for (const it of r.recientes.slice(0, MAX_LINEAS_COLA_RECORDATORIO)) {
      out.push(lineaItem(it, base));
    }
    if (r.recientes.length > MAX_LINEAS_COLA_RECORDATORIO) {
      out.push(`… y ${r.recientes.length - MAX_LINEAS_COLA_RECORDATORIO} más`);
    }
  }

  out.push('', `<a href="${base}/contabilidad/compras/canal">Abrir Facturas del canal</a>`);
  return out.join('\n');
}

export async function recopilarColaCanalPendiente(
  supabase: SupabaseClient,
  ahora: Date = new Date(),
): Promise<ResumenColaCanal> {
  const { data, error } = await supabase
    .from('ci_facturas_canal_pendientes')
    .select(SELECT_COLA)
    .in('estado', [...ESTADOS_COLA_PENDIENTE_CONFIRMAR])
    .order('created_at', { ascending: true })
    .limit(2000);
  if (error) {
    if (/does not exist|42P01|schema cache/i.test(error.message)) {
      return resumirColaCanal([], ahora);
    }
    throw new Error(error.message);
  }
  return resumirColaCanal((data ?? []) as FilaColaCanal[], ahora);
}

export type ResultadoRecordatorioColaCanal = {
  enviado: boolean;
  razon: string;
  destinatarios: number;
  enviados: number;
  errores: number;
  resumen: ResumenColaCanal;
};

export async function enviarRecordatorioColaCanal(
  supabase: SupabaseClient,
  opts?: {
    ahora?: Date;
    enviar?: (chatId: string, html: string, extra?: TelegramMessageExtra) => Promise<void>;
    baseUrl?: string;
  },
): Promise<ResultadoRecordatorioColaCanal> {
  const ahora = opts?.ahora ?? new Date();
  const resumen = await recopilarColaCanalPendiente(supabase, ahora);
  const base = {
    resumen,
    destinatarios: 0,
    enviados: 0,
    errores: 0,
  };
  if (resumen.total === 0) {
    return { ...base, enviado: false, razon: 'cola_vacia' };
  }
  const dest = await destinatariosAuditoriaCanal(supabase);
  if (!dest.chatIds.length) {
    return { ...base, enviado: false, razon: 'sin_destino' };
  }
  const texto = construirMensajeRecordatorioCola(
    resumen,
    opts?.baseUrl ?? process.env.NEXT_PUBLIC_BASE_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? BASE_URL_DEFECTO,
  );
  if (!texto) {
    return { ...base, enviado: false, razon: 'cola_vacia' };
  }
  const enviar =
    opts?.enviar ??
    (async (chatId: string, html: string, extra?: TelegramMessageExtra) => {
      const { sendTelegramMessage } = await import('@/lib/telegram/botApi');
      await sendTelegramMessage(chatId, html, extra);
    });

  let enviados = 0;
  let errores = 0;
  for (const chatId of dest.chatIds) {
    try {
      await enviar(chatId, texto, {
        parse_mode: 'HTML',
        contextoLogEspejo: '[Recordatorio diario · cola del canal]',
      });
      enviados += 1;
    } catch (e) {
      errores += 1;
      console.warn('[recordatorioColaCanal] envío', e instanceof Error ? e.message : e);
    }
  }
  return {
    ...base,
    destinatarios: dest.chatIds.length,
    enviados,
    errores,
    enviado: enviados > 0,
    razon: enviados > 0 ? `enviado (${dest.fuente})` : 'fallo_envio',
  };
}
