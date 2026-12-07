import type { SupabaseClient } from '@supabase/supabase-js';
import type { TelegramMessageExtra } from '@/lib/telegram/botApi';
import { esNumeroDocumentoPlaceholder } from '@/lib/almacen/documentoRecepcionCampo';

export type TipoAvisoErrorCarga = 'general' | 'ilegible' | 'falta_parte';

export const AVISO_FACTURA_NO_CARGADA = '❌ No pude leer la foto, mándala de nuevo';

export const AVISO_FOTO_ILEGIBLE =
  '⚠️ Foto ilegible. Tómala de nuevo completa y reenvíala.\n' +
  'Si es una tira larga, envíala como Archivo o en varias fotos juntas.';

export const AVISO_FALTA_PARTE = '⚠️ Falta una parte. Reenvía la foto del final.';

export function textoAvisoErrorCarga(tipo: TipoAvisoErrorCarga): string {
  if (tipo === 'ilegible') return AVISO_FOTO_ILEGIBLE;
  if (tipo === 'falta_parte') return AVISO_FALTA_PARTE;
  return AVISO_FACTURA_NO_CARGADA;
}

const ILEGIBLE_RE =
  /no devolvió datos|no se pudieron leer datos|formato no válido|foto más nítida|ilegible|sin texto|documento\.|pdf con texto/i;

export function clasificarErrorCargaFactura(err: unknown): TipoAvisoErrorCarga {
  const raw =
    typeof err === 'string'
      ? err
      : err instanceof Error
        ? err.message
        : err && typeof err === 'object' && 'message' in err
          ? String((err as { message?: unknown }).message ?? '')
          : String(err ?? '');
  if (/falta una parte|totales no cuadran|sin total|album incompleto|álbum incompleto/i.test(raw)) {
    return 'falta_parte';
  }
  if (ILEGIBLE_RE.test(raw)) return 'ilegible';
  return 'general';
}

export function esErrorValidacionSinAvisoCargador(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  return /seleccione |propietario|fecha anómal|fecha anomal|fecha de factura no permitida|duplicad|aún no está confirmada|confirmación cancelada/i.test(
    raw,
  );
}

/** Marca interna: el aviso se está enviando (o el proceso se cortó a mitad). */
export const AVISO_RESERVADO = '__reservado__';

const RE_COLUMNA_FALTANTE = /aviso_error_enviado_at|aviso_error_fallo|PGRST204|42703|schema cache/i;

export type DetalleFotoAviso = {
  /** created_at de la fila: cuándo llegó la foto al bot. */
  fechaFoto?: string | null;
  /** Número leído por la IA (se omite si es S/N o vacío). */
  invoiceNumber?: string | null;
  /** true si el documento es una nota de entrega. */
  esNotaEntrega?: boolean;
};

export function escHtmlAviso(s: unknown): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** «4 de noviembre a las 2:20 p. m.» en hora de Caracas. */
export function formatearFechaHoraCaracas(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return null;
  const partes = new Intl.DateTimeFormat('es-VE', {
    timeZone: 'America/Caracas',
    day: 'numeric',
    month: 'long',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).formatToParts(d);
  const v = (t: Intl.DateTimeFormatPartTypes) => partes.find((p) => p.type === t)?.value ?? '';
  const periodo = v('dayPeriod').replace(/\s+/g, ' ').trim();
  return `${v('day')} de ${v('month')} a las ${v('hour')}:${v('minute')}${periodo ? ` ${periodo}` : ''}`;
}

/** Número real del documento o null (S/N, SN, 0, vacío…). */
export function numeroDocumentoAviso(numero: string | null | undefined): string | null {
  const n = String(numero ?? '').trim();
  if (!n) return null;
  if (esNumeroDocumentoPlaceholder(n)) return null;
  return n;
}

/** Chat de Telegram al que se puede escribir: numérico y distinto de «desconocido». */
export function chatTelegramValido(chatId: string | number | null | undefined): string | null {
  const s = String(chatId ?? '').trim();
  if (!s || /^desconocid[oa]$/i.test(s)) return null;
  if (!/^-?\d+$/.test(s)) return null;
  return s;
}

/**
 * Aviso al comprador con contexto: qué foto (fecha/hora Caracas), número si se leyó y la
 * petición de reenviarla respondiendo a ese mensaje.
 */
export function textoAvisoErrorCargaDetallado(
  tipo: TipoAvisoErrorCarga,
  detalle?: DetalleFotoAviso | null,
): string {
  const base = textoAvisoErrorCarga(tipo);
  if (!detalle) return base;
  const lineas: string[] = [];
  const fecha = formatearFechaHoraCaracas(detalle.fechaFoto);
  if (fecha) lineas.push(`📷 Foto recibida el ${escHtmlAviso(fecha)} (hora Caracas).`);
  const numero = numeroDocumentoAviso(detalle.invoiceNumber);
  if (numero) {
    lineas.push(`🧾 ${detalle.esNotaEntrega ? 'Nota de entrega' : 'Factura'} N.º ${escHtmlAviso(numero)}.`);
  }
  if (!lineas.length) return base;
  lineas.push('Responde con la foto de nuevo.');
  return `${base}\n\n${lineas.join('\n')}`;
}

function idMensajeTelegram(valor: unknown): number | null {
  const n = Number(String(valor ?? '').trim());
  return Number.isInteger(n) && n > 0 ? n : null;
}

type FilaAviso = {
  chat_id?: string | null;
  canal?: string | null;
  aviso_error_enviado_at?: string | null;
  aviso_error_fallo?: string | null;
  created_at?: string | null;
  telegram_message_id?: string | null;
  telegram_status_message_id?: number | null;
  extracted?: Record<string, unknown> | null;
};

const SELECT_AVISO =
  'chat_id, canal, aviso_error_enviado_at, aviso_error_fallo, created_at, telegram_message_id, telegram_status_message_id, extracted';
const SELECT_AVISO_BASICO = 'chat_id, canal, aviso_error_enviado_at, created_at, telegram_message_id, extracted';

async function leerFilaAviso(
  supabase: SupabaseClient,
  pendingId: string,
): Promise<FilaAviso | null> {
  const sel = await supabase
    .from('ci_facturas_canal_pendientes')
    .select(SELECT_AVISO)
    .eq('id', pendingId)
    .maybeSingle();
  if (!sel.error) return (sel.data ?? null) as FilaAviso | null;
  if (!RE_COLUMNA_FALTANTE.test(sel.error.message)) {
    console.warn('[avisarErrorCargaFacturaCanal] lookup', sel.error.message);
    return null;
  }
  const basico = await supabase
    .from('ci_facturas_canal_pendientes')
    .select(SELECT_AVISO_BASICO)
    .eq('id', pendingId)
    .maybeSingle();
  return (!basico.error ? (basico.data ?? null) : null) as FilaAviso | null;
}

/**
 * Reclamo atómico para que dos procesos no avisen dos veces. Si existe aviso_error_fallo se
 * usa como reserva («__reservado__») y aviso_error_enviado_at queda solo para envíos que
 * salieron bien. Sin esa columna (migración 414 sin aplicar) se usa el reclamo anterior.
 */
async function reclamarAvisoError(
  supabase: SupabaseClient,
  pendingId: string,
): Promise<{ claimed: boolean; modo: 'fallo' | 'legacy' }> {
  const nuevo = await supabase
    .from('ci_facturas_canal_pendientes')
    .update({ aviso_error_fallo: AVISO_RESERVADO })
    .eq('id', pendingId)
    .is('aviso_error_enviado_at', null)
    .is('aviso_error_fallo', null)
    .select('id')
    .maybeSingle();
  if (!nuevo.error) return { claimed: Boolean(nuevo.data?.id), modo: 'fallo' };
  if (!/aviso_error_fallo/i.test(nuevo.error.message)) {
    if (RE_COLUMNA_FALTANTE.test(nuevo.error.message)) return { claimed: true, modo: 'legacy' };
    console.warn('[avisarErrorCargaFacturaCanal] reclamar', nuevo.error.message);
    return { claimed: true, modo: 'legacy' };
  }
  const viejo = await supabase
    .from('ci_facturas_canal_pendientes')
    .update({ aviso_error_enviado_at: new Date().toISOString() })
    .eq('id', pendingId)
    .is('aviso_error_enviado_at', null)
    .select('id')
    .maybeSingle();
  if (viejo.error) {
    if (!RE_COLUMNA_FALTANTE.test(viejo.error.message)) {
      console.warn('[avisarErrorCargaFacturaCanal] marcar', viejo.error.message);
    }
    return { claimed: true, modo: 'legacy' };
  }
  return { claimed: Boolean(viejo.data?.id), modo: 'legacy' };
}

async function confirmarAvisoEnviado(
  supabase: SupabaseClient,
  pendingId: string,
  modo: 'fallo' | 'legacy',
): Promise<void> {
  if (modo === 'legacy') return; // ya quedó marcado al reclamar
  const { error } = await supabase
    .from('ci_facturas_canal_pendientes')
    .update({ aviso_error_enviado_at: new Date().toISOString(), aviso_error_fallo: null })
    .eq('id', pendingId);
  if (error && !RE_COLUMNA_FALTANTE.test(error.message)) {
    console.warn('[avisarErrorCargaFacturaCanal] confirmar', error.message);
  }
}

async function registrarFalloAviso(
  supabase: SupabaseClient,
  pendingId: string,
  motivo: string,
): Promise<void> {
  const { error } = await supabase
    .from('ci_facturas_canal_pendientes')
    .update({ aviso_error_fallo: motivo.slice(0, 300) })
    .eq('id', pendingId);
  if (error && !RE_COLUMNA_FALTANTE.test(error.message)) {
    console.warn('[avisarErrorCargaFacturaCanal] fallo', error.message);
  }
}

/** «Reprocesar»: permite volver a avisar si la nueva lectura también falla. */
export async function resetearAvisoErrorCargaFactura(
  supabase: SupabaseClient,
  pendingId: string,
): Promise<void> {
  const payload: Record<string, unknown> = {
    aviso_error_enviado_at: null,
    aviso_error_fallo: null,
    updated_at: new Date().toISOString(),
  };
  let { error } = await supabase
    .from('ci_facturas_canal_pendientes')
    .update(payload)
    .eq('id', pendingId);
  if (error && /aviso_error_fallo/i.test(error.message)) {
    delete payload.aviso_error_fallo;
    ({ error } = await supabase
      .from('ci_facturas_canal_pendientes')
      .update(payload)
      .eq('id', pendingId));
  }
  if (error && !RE_COLUMNA_FALTANTE.test(error.message)) {
    console.warn('[avisarErrorCargaFacturaCanal] reset', error.message);
  }
}

export type EnviarAvisoTelegram = (
  chatId: string,
  texto: string,
  extra?: TelegramMessageExtra,
) => Promise<void>;

/**
 * Aviso SOLO al chat que cargó la factura. Nunca lanza: un fallo de Telegram
 * no debe romper el flujo ni tapar el error original. Dedup por pendingId.
 *
 * - Dice de qué foto se trata (fecha/hora Caracas) y el número si se leyó.
 * - Sale como respuesta a la foto original (reply_parameters).
 * - aviso_error_enviado_at se marca solo si el envío salió bien; si falla se guarda el
 *   motivo en aviso_error_fallo y no se reintenta.
 */
export async function avisarErrorCargaFacturaCanal(params: {
  pendingId?: string | null;
  chatId?: string | number | null;
  tipo?: TipoAvisoErrorCarga;
  errorOriginal?: unknown;
  supabase?: SupabaseClient;
  /** El progreso de Telegram ya mostró el aviso; solo se marca para no duplicar. */
  yaMostrado?: boolean;
  /** Solo tests. */
  enviar?: EnviarAvisoTelegram;
}): Promise<void> {
  try {
    const tipo =
      params.tipo ??
      (params.errorOriginal != null
        ? clasificarErrorCargaFactura(params.errorOriginal)
        : 'general');

    let chatId = params.chatId != null ? String(params.chatId).trim() : '';
    let supabase = params.supabase ?? null;

    if (!supabase && params.pendingId) {
      const { telegramSupabaseAdmin } = await import('@/lib/telegram/supabaseAdmin');
      const admin = telegramSupabaseAdmin();
      if (admin.ok) supabase = admin.client;
    }

    const row = supabase && params.pendingId ? await leerFilaAviso(supabase, params.pendingId) : null;

    const detalle: DetalleFotoAviso | null = row
      ? {
          fechaFoto: row.created_at ?? null,
          invoiceNumber:
            row.extracted && typeof row.extracted === 'object'
              ? (row.extracted.invoice_number as string | null | undefined) ?? null
              : null,
          esNotaEntrega:
            String((row.extracted as Record<string, unknown> | null)?.document_kind ?? '') ===
            'nota_entrega_telegram',
        }
      : null;
    const texto = textoAvisoErrorCargaDetallado(tipo, detalle);
    const replyId = idMensajeTelegram(row?.telegram_message_id);

    let modo: 'fallo' | 'legacy' = 'legacy';
    if (supabase && params.pendingId) {
      const canal = String(row?.canal ?? 'telegram').toLowerCase();
      if (canal && canal !== 'telegram') return;
      if (!chatId) chatId = String(row?.chat_id ?? '').trim();
      if (row?.aviso_error_enviado_at || row?.aviso_error_fallo) return;
      const reclamo = await reclamarAvisoError(supabase, params.pendingId);
      if (!reclamo.claimed) return;
      modo = reclamo.modo;
    }

    if (params.yaMostrado) {
      // El comprador ya vio el ❌ en el mensaje de estado «Leyendo factura…»: se completa
      // ese mismo mensaje con la fecha/número (sin mandar otro) y se marca como enviado.
      const statusId = idMensajeTelegram(row?.telegram_status_message_id);
      if (statusId && chatTelegramValido(chatId) && detalle && texto !== textoAvisoErrorCarga(tipo)) {
        try {
          const { editTelegramMessage } = await import('@/lib/telegram/botApi');
          await editTelegramMessage(chatId, statusId, texto, { parse_mode: 'HTML' });
        } catch {
          /* el ❌ ya está visible; el detalle es opcional */
        }
      }
      if (supabase && params.pendingId) await confirmarAvisoEnviado(supabase, params.pendingId, modo);
      return;
    }

    const destino = chatTelegramValido(chatId);
    if (!destino) {
      if (supabase && params.pendingId) {
        await registrarFalloAviso(supabase, params.pendingId, 'sin chat de Telegram válido');
      }
      return;
    }

    const enviar: EnviarAvisoTelegram =
      params.enviar ??
      (async (c, t, extra) => {
        const { sendTelegramMessage } = await import('@/lib/telegram/botApi');
        await sendTelegramMessage(c, t, extra);
      });

    try {
      await enviar(destino, texto, {
        parse_mode: 'HTML',
        contextoLogEspejo: '[Compras · aviso de error al comprador]',
        ...(replyId
          ? { reply_parameters: { message_id: replyId, allow_sending_without_reply: true } }
          : {}),
      });
    } catch (e) {
      const motivo = e instanceof Error ? e.message : String(e ?? 'error de Telegram');
      console.warn('[avisarErrorCargaFacturaCanal] envío', motivo);
      if (supabase && params.pendingId) await registrarFalloAviso(supabase, params.pendingId, motivo);
      return;
    }
    if (supabase && params.pendingId) await confirmarAvisoEnviado(supabase, params.pendingId, modo);
  } catch (e) {
    console.warn(
      '[avisarErrorCargaFacturaCanal]',
      e instanceof Error ? e.message : e,
    );
  }
}

export function avisarErrorCargaFacturaCanalAsync(
  params: Parameters<typeof avisarErrorCargaFacturaCanal>[0],
): void {
  void avisarErrorCargaFacturaCanal(params).catch((e) => {
    console.warn('[avisarErrorCargaFacturaCanal]', e instanceof Error ? e.message : e);
  });
}
