import type { SupabaseClient } from '@supabase/supabase-js';
import type { TelegramMessageExtra } from '@/lib/telegram/botApi';
import {
  chatTelegramValido,
  escHtmlAviso,
  formatearFechaHoraCaracas,
  numeroDocumentoAviso,
} from '@/lib/telegram/avisoErrorCargaFactura';

/**
 * «Rechazar» en la web (lista del canal): si Luis marca «Avisar al comprador», el bot le
 * escribe a quien mandó la foto. Por defecto NO se avisa (duplicados, pruebas…).
 * Un solo aviso por fila (aviso_rechazo_enviado_at / aviso_rechazo_fallo).
 */

export type ResultadoAvisoRechazo = {
  estado: 'enviado' | 'fallo' | 'omitido' | 'ya_avisado';
  motivo?: string;
};

export type EnviarAvisoRechazo = (
  chatId: string,
  texto: string,
  extra?: TelegramMessageExtra,
) => Promise<void>;

const RE_COLUMNA_FALTANTE = /aviso_rechazo_enviado_at|aviso_rechazo_fallo|PGRST204|42703|schema cache/i;

export function textoAvisoRechazoComprador(params: {
  fechaFoto?: string | null;
  invoiceNumber?: string | null;
  esNotaEntrega?: boolean;
  motivo?: string | null;
}): string {
  const fecha = formatearFechaHoraCaracas(params.fechaFoto);
  const numero = numeroDocumentoAviso(params.invoiceNumber);
  const doc = params.esNotaEntrega ? 'nota de entrega' : 'factura';
  const partes: string[] = [
    `🗑 <b>La ${doc} que enviaste${fecha ? ` el ${escHtmlAviso(fecha)} (hora Caracas)` : ''} fue rechazada por administración.</b>`,
  ];
  if (numero) partes.push(`🧾 N.º ${escHtmlAviso(numero)}`);
  const motivo = String(params.motivo ?? '').trim();
  if (motivo) partes.push(`Motivo: ${escHtmlAviso(motivo.slice(0, 300))}`);
  partes.push('', 'Si hace falta, responde con la foto de nuevo.');
  return partes.join('\n');
}

type FilaRechazo = {
  canal?: string | null;
  chat_id?: string | null;
  estado?: string | null;
  created_at?: string | null;
  telegram_message_id?: string | null;
  extracted?: Record<string, unknown> | null;
  aviso_rechazo_enviado_at?: string | null;
};

async function guardarResultado(
  supabase: SupabaseClient,
  pendingId: string,
  payload: Record<string, unknown>,
): Promise<void> {
  const { error } = await supabase
    .from('ci_facturas_canal_pendientes')
    .update(payload)
    .eq('id', pendingId);
  if (error && !RE_COLUMNA_FALTANTE.test(error.message)) {
    console.warn('[avisoRechazoComprador] guardar', error.message);
  }
}

export async function avisarRechazoAlComprador(
  supabase: SupabaseClient,
  pendingId: string,
  opts?: { motivo?: string | null; enviar?: EnviarAvisoRechazo },
): Promise<ResultadoAvisoRechazo> {
  try {
    const sel = await supabase
      .from('ci_facturas_canal_pendientes')
      .select(
        'canal, chat_id, estado, created_at, telegram_message_id, extracted, aviso_rechazo_enviado_at',
      )
      .eq('id', pendingId)
      .maybeSingle();
    let row = (!sel.error ? sel.data : null) as FilaRechazo | null;
    if (sel.error) {
      if (!RE_COLUMNA_FALTANTE.test(sel.error.message)) {
        return { estado: 'fallo', motivo: sel.error.message };
      }
      const basico = await supabase
        .from('ci_facturas_canal_pendientes')
        .select('canal, chat_id, estado, created_at, telegram_message_id, extracted')
        .eq('id', pendingId)
        .maybeSingle();
      row = (!basico.error ? basico.data : null) as FilaRechazo | null;
    }
    if (!row) return { estado: 'omitido', motivo: 'fila no encontrada' };

    const canal = String(row.canal ?? 'telegram').toLowerCase();
    if (canal !== 'telegram') return { estado: 'omitido', motivo: 'no es del canal Telegram' };
    if (row.aviso_rechazo_enviado_at) return { estado: 'ya_avisado' };

    const chatId = chatTelegramValido(row.chat_id);
    if (!chatId) {
      await guardarResultado(supabase, pendingId, {
        aviso_rechazo_fallo: 'sin chat de Telegram válido',
      });
      return { estado: 'omitido', motivo: 'sin chat de Telegram válido' };
    }

    const ex = (row.extracted ?? {}) as Record<string, unknown>;
    const texto = textoAvisoRechazoComprador({
      fechaFoto: row.created_at,
      invoiceNumber: ex.invoice_number as string | null | undefined,
      esNotaEntrega: String(ex.document_kind ?? '') === 'nota_entrega_telegram',
      motivo: opts?.motivo,
    });
    const replyId = Number(String(row.telegram_message_id ?? '').trim());
    const extra: TelegramMessageExtra = {
      parse_mode: 'HTML',
      contextoLogEspejo: '[Compras · rechazo avisado al comprador]',
      ...(Number.isInteger(replyId) && replyId > 0
        ? { reply_parameters: { message_id: replyId, allow_sending_without_reply: true } }
        : {}),
    };

    const enviar: EnviarAvisoRechazo =
      opts?.enviar ??
      (async (c, t, e) => {
        const { sendTelegramMessage } = await import('@/lib/telegram/botApi');
        await sendTelegramMessage(c, t, e);
      });

    try {
      await enviar(chatId, texto, extra);
    } catch (e) {
      const motivo = e instanceof Error ? e.message : String(e ?? 'error de Telegram');
      await guardarResultado(supabase, pendingId, { aviso_rechazo_fallo: motivo.slice(0, 300) });
      return { estado: 'fallo', motivo };
    }
    await guardarResultado(supabase, pendingId, {
      aviso_rechazo_enviado_at: new Date().toISOString(),
      aviso_rechazo_fallo: null,
    });
    return { estado: 'enviado' };
  } catch (e) {
    const motivo = e instanceof Error ? e.message : String(e);
    console.warn('[avisoRechazoComprador]', motivo);
    return { estado: 'fallo', motivo };
  }
}
