import type { SupabaseClient } from '@supabase/supabase-js';
import { answerCallbackQuery, sendTelegramMessage } from '@/lib/telegram/botApi';
import { iniciarFacturaCompradorManualTelegram } from '@/lib/telegram/facturaCompradorManualTelegram';
import { manejarComandoIngresoFacturaTelegram } from '@/lib/telegram/ingresoFacturaTelegram';
import {
  manejarComandoIngresoFacturaManualTelegram,
  manejarComandoIngresoFacturaSinIaTelegram,
  manejarComandoIngresoSinNotaTelegram,
  manejarComandoNotaEntregaIaTelegram,
  manejarComandoNotaEntregaTelegram,
  manejarComandoPrestamoIngresoTelegram,
} from '@/lib/telegram/ingresoManualTelegram';
import { iniciarModoCargaFacturasTelegram } from '@/lib/telegram/mensajesFactura';
import { esChatDepositarioNomina } from '@/lib/telegram/menuDepositarioTelegram';
import {
  MENSAJE_CARGA_FACTURA_NO_DEPOSITARIO,
  esCallbackCargaFacturaComprador,
} from '@/lib/telegram/permisosAlmacenTelegram';
import { enviarPickerProyectosTelegram } from '@/lib/telegram/proyectoPicker';

/**
 * /factura: carga (precarga) de facturas y notas. Igual para todos los roles;
 * lo cargado queda pendiente de ingreso en el almacén de la obra.
 * /ingreso: lo que el depositario ingresa (pendientes) y el ingreso directo con factura.
 */
export const PREFIX_CARGA = 'cg:';

export const MENSAJE_CARGAR_FACTURA_O_NOTA = '🧾 <b>Cargar factura o nota</b>';

export const TECLADO_CARGAR_FACTURA_O_NOTA: {
  inline_keyboard: Array<Array<{ text: string; callback_data: string }>>;
} = {
  inline_keyboard: [
    [{ text: '📷 Factura con foto (IA)', callback_data: `${PREFIX_CARGA}factura_ia` }],
    [{ text: '✍️ Factura manual', callback_data: `${PREFIX_CARGA}factura_manual` }],
    [{ text: '📄 Nota de entrega (foto)', callback_data: `${PREFIX_CARGA}nota` }],
  ],
};

export async function enviarMenuCarga(_supabase: SupabaseClient, chatId: string): Promise<void> {
  await sendTelegramMessage(chatId, MENSAJE_CARGAR_FACTURA_O_NOTA, {
    parse_mode: 'HTML',
    reply_markup: TECLADO_CARGAR_FACTURA_O_NOTA,
  });
}

/** Menú de carga del chofer: solo factura por foto y nota con foto (ver lib/flota/choferTelegram). */
export async function enviarMenuCargaChofer(chatId: string): Promise<void> {
  await sendTelegramMessage(
    chatId,
    '🧾 <b>Cargar factura o nota con foto</b>\n\n' +
      'Envíe la foto. Lo que cargue queda <b>precargado</b> para el ingreso en almacén.',
    {
      parse_mode: 'HTML',
      reply_markup: {
        inline_keyboard: [
          [{ text: '📷 Factura con foto', callback_data: `${PREFIX_CARGA}factura_ia` }],
          [{ text: '📄 Nota de entrega (foto)', callback_data: `${PREFIX_CARGA}nota` }],
        ],
      },
    },
  );
}

export async function enviarMenuIngreso(_supabase: SupabaseClient, chatId: string): Promise<void> {
  await sendTelegramMessage(
    chatId,
    '📥 <b>Ingreso a almacén</b>\n\nElija una opción:',
    {
      parse_mode: 'HTML',
      reply_markup: {
        inline_keyboard: [
          [{ text: '📥 Facturas del comprador', callback_data: `${PREFIX_CARGA}pendientes` }],
          [{ text: '📄 Nota de entrega', callback_data: `${PREFIX_CARGA}nota_ingreso_ia` }],
          [{ text: '🧾 Factura en mano', callback_data: `${PREFIX_CARGA}ingreso_ia` }],
          [{ text: '📝 Sin nota', callback_data: `${PREFIX_CARGA}ingreso_sin_nota` }],
          [{ text: '🔄 Préstamo / transferencia', callback_data: `${PREFIX_CARGA}ingreso_prestamo` }],
          [{ text: '🚛 Camión a granel', callback_data: `${PREFIX_CARGA}camion` }],
        ],
      },
    },
  );
}

export function esCallbackCarga(data: string): boolean {
  return data.startsWith(PREFIX_CARGA);
}

export async function manejarCallbackCarga(
  supabase: SupabaseClient,
  params: { chatId: string; callbackId: string; data: string },
): Promise<boolean> {
  if (!esCallbackCarga(params.data)) return false;
  const accion = params.data.slice(PREFIX_CARGA.length);

  if (esCallbackCargaFacturaComprador(params.data) && (await esChatDepositarioNomina(supabase, params.chatId))) {
    await answerCallbackQuery(params.callbackId, MENSAJE_CARGA_FACTURA_NO_DEPOSITARIO.slice(0, 180), true);
    await sendTelegramMessage(params.chatId, MENSAJE_CARGA_FACTURA_NO_DEPOSITARIO);
    return true;
  }

  await answerCallbackQuery(params.callbackId);

  switch (accion) {
    case 'factura_ia':
      await iniciarModoCargaFacturasTelegram(supabase, params.chatId);
      return true;
    case 'factura_manual':
      await iniciarFacturaCompradorManualTelegram(supabase, params.chatId);
      return true;
    case 'nota':
      await sendTelegramMessage(
        params.chatId,
        '📄 <b>Nota de entrega</b>\n\nElija la obra. Luego envíe la foto de la nota.',
        { parse_mode: 'HTML' },
      );
      await enviarPickerProyectosTelegram(supabase, params.chatId, 'nota_entrega');
      return true;
    case 'pendientes':
      await manejarComandoIngresoFacturaTelegram(supabase, params.chatId);
      return true;
    case 'notas_pendientes':
      await manejarComandoNotaEntregaTelegram(supabase, params.chatId);
      return true;
    case 'ingreso_ia':
      await manejarComandoIngresoFacturaManualTelegram(supabase, params.chatId);
      return true;
    case 'nota_ingreso_ia':
      await manejarComandoNotaEntregaIaTelegram(supabase, params.chatId);
      return true;
    case 'nota_ingreso_manual':
      await manejarComandoNotaEntregaTelegram(supabase, params.chatId);
      return true;
    case 'ingreso_manual':
      await manejarComandoIngresoFacturaSinIaTelegram(supabase, params.chatId);
      return true;
    case 'ingreso_sin_nota':
      await manejarComandoIngresoSinNotaTelegram(supabase, params.chatId);
      return true;
    case 'ingreso_prestamo':
      await manejarComandoPrestamoIngresoTelegram(supabase, params.chatId);
      return true;
    case 'camion': {
      const { manejarComandoCamionGranelTelegram } = await import(
        '@/lib/telegram/camionGranelTelegram'
      );
      await manejarComandoCamionGranelTelegram(supabase, params.chatId);
      return true;
    }
    default:
      return false;
  }
}
