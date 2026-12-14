import { NextResponse } from 'next/server';
import { mensajeChatNoAutorizado } from '@/lib/telegram/mensajeChatNoAutorizado';
import {
  esCallbackTorreControl,
  esComandoDetenidos,
  manejarCallbackTorreControl,
  manejarComandoDetenidos,
} from '@/lib/telegram/torreControlTelegram';
import {
  mensajeResultadoVinculo,
  tecladoCompartirNumero,
  vincularChatPorTelefono,
} from '@/lib/telegram/vincularTelefonoNomina';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  getTelegramBotToken,
  sendTelegramMessage,
} from '@/lib/telegram/botApi';
import { isChatAllowedAsync } from '@/lib/telegram/chatWhitelist';
import { procesarComandoTelegram } from '@/lib/telegram/commands';
import {
  etiquetaContexto,
  getTelegramEstado,
  setTelegramContexto,
  type TelegramContexto,
} from '@/lib/telegram/estados';
import { interpretarTextoTelegramGemini } from '@/lib/telegram/geminiIntent';
import {
  limpiarHistorialAgendaTelegram,
  manejarAgendaTelegram,
} from '@/lib/telegram/agendaHandler';
import { manejarTecnicoTelegram } from '@/lib/telegram/tecnicoHandler';
import {
  manejarFacturaTelegram,
  manejarFotoObraTelegram,
  manejarGastoObraTelegram,
} from '@/lib/telegram/mediaHandlers';
import { manejarVozBitacoraTelegram } from '@/lib/telegram/bitacoraVoice';
import {
  esCallbackMemoriaObra,
  manejarCallbackMemoriaObra,
  manejarFotoMemoriaObraTelegram,
} from '@/lib/telegram/memoriaObra';
import {
  esCallbackFacturaOk,
  manejarCallbackFacturaOkTelegram,
} from '@/lib/telegram/mensajesFactura';
import {
  esCallbackMenuFacturasComprador,
  manejarCallbackMenuFacturasCompradorTelegram,
  enviarMenuFacturasCompradorTelegram,
} from '@/lib/telegram/menuFacturasCompradorTelegram';
import {
  esCallbackFacturaOrdenCompraProcura,
  manejarCallbackFacturaOrdenCompraProcura,
} from '@/lib/telegram/facturaOrdenCompraTelegram';
import {
  esCallbackFacturaCompradorManual,
  esFlujoFacturaCompradorManual,
  manejarCallbackFacturaCompradorManual,
  manejarFotoFacturaCompradorManual,
  manejarTextoFacturaCompradorManual,
  recordarPasoFacturaCompradorManual,
} from '@/lib/telegram/facturaCompradorManualTelegram';
import {
  esCallbackCondicionPagoFactura,
  esCallbackDiasCreditoFactura,
  manejarCallbackCondicionPagoFacturaTelegram,
  manejarCallbackDiasCreditoFacturaTelegram,
  manejarTextoDiasCreditoFacturaTelegram,
} from '@/lib/telegram/condicionPagoPicker';
import {
  esCallbackFacturaEntidadDestino,
  manejarCallbackFacturaEntidadDestinoTelegram,
} from '@/lib/telegram/facturaEntidadDestinoPicker';
import {
  esCallbackMonedaFactura,
  manejarCallbackMonedaFacturaTelegram,
} from '@/lib/telegram/monedaFacturaPicker';
import {
  esCallbackFechaFactura,
  manejarCallbackFechaFacturaTelegram,
} from '@/lib/telegram/fechaFacturaPicker';
import {
  enviarPickerAsignarObraTelegram,
  manejarCallbackAsignarObraTelegram,
  type TipoArchivoTelegram,
} from '@/lib/telegram/asignarObraArchivo';
import {
  enviarPickerProyectosTelegram,
  hintElegirProyecto,
  manejarCallbackProyectoTelegram,
  nombreProyectoTelegram,
} from '@/lib/telegram/proyectoPicker';
import { telegramSupabaseAdmin } from '@/lib/telegram/supabaseAdmin';
import {
  eliminarBotEstadoAgua,
  manejarCallbackAguaTelegram,
  manejarComandoAguaTelegram,
  manejarFotoRegistroAguaTelegram,
  manejarTextoLitrosAguaTelegram,
} from '@/lib/telegram/aguaRegistro';
import {
  esCallbackCamionGranel,
  esFlujoCamionGranel,
  manejarCallbackCamionGranel,
  manejarComandoCamionGranelTelegram,
  manejarFotoCamionGranel,
  manejarTextoCamionGranel,
} from '@/lib/telegram/camionGranelTelegram';
import {
  manejarFotoEntradaSalidaTelegram,
  manejarOrigenSalidaTelegram,
  manejarTextoObservacionEntradaSalida,
} from '@/lib/telegram/entradaSalidaRegistro';
import {
  esCallbackIngresoManual,
  esFlujoIngresoManual,
  manejarCallbackIngresoManual,
  manejarComandoIngresoManualTelegram,
  manejarComandoNotaEntregaTelegram,
  manejarComandoEmergenciaTelegram,
  manejarFotoIngresoManual,
  manejarTextoIngresoManual,
  MENSAJE_INGRESO_USAR_BOTONES,
} from '@/lib/telegram/ingresoManualTelegram';
import {
  esCallbackIngresoFactura,
  esComandoIngresoFactura,
  manejarCallbackIngresoFacturaTelegram,
  manejarComandoIngresoFacturaTelegram,
  esFlujoIngresoFactura,
  manejarFotoIngresoFactura,
  manejarTextoIngresoFactura,
} from '@/lib/telegram/ingresoFacturaTelegram';
import {
  esCallbackComprasObra,
  manejarCallbackComprasObraTelegram,
} from '@/lib/telegram/comprasObraTelegram';
import {
  esCallbackComprasPeriodo,
  manejarCallbackComprasPeriodoTelegram,
} from '@/lib/telegram/comprasPeriodoTelegram';
import {
  esCallbackCredito,
  esFlujoCreditoPago,
  manejarCallbackCreditoTelegram,
  manejarComandoCreditoTelegram,
  manejarFotoCreditoTelegram,
  manejarTextoCreditoTelegram,
} from '@/lib/telegram/creditoTelegram';
import {
  esCallbackLiberarCuarentena,
  manejarCallbackLiberarCuarentenaTelegram,
} from '@/lib/telegram/liberarCuarentenaPicker';
import { esComandoAgua, esComandoCamion } from '@/lib/telegram/parseComandoTelegram';
import {
  MENSAJE_AYUDA_TELEGRAM,
  MENSAJE_MENU_TELEGRAM,
  MENSAJE_NO_DISPONIBLE_DEPOSITARIO,
} from '@/lib/telegram/botCommands';
import { COMANDOS_SOLO_NO_COMPRADOR, MENSAJE_EVIDENCIA_OBRA_NO_COMPRADOR, MENSAJE_NO_DISPONIBLE_COMPRADOR, esChatComprador } from '@/lib/telegram/compradorRestricciones';
import { MENSAJE_SOLO_FOTO_CHOFER, callbackPermitidoChofer, esChatChofer } from '@/lib/flota/choferTelegram';
import { esCallbackCorreccion } from '@/lib/telegram/correccionFacturaTelegram';
import { esFlujoNotaPrecarga, manejarFotoNotaPrecarga } from '@/lib/telegram/notaPrecargaTelegram';
import {
  esCallbackResolverLineas,
  manejarCallbackResolverLineas,
  manejarTextoResolverLineas,
} from '@/lib/telegram/resolverLineasPrecargaTelegram';
import {
  esChatDepositarioNomina,
  publicarMenuNativoTrasVinculo,
  rechazarProcuraDepositario,
  textoMenuParaChat,
} from '@/lib/telegram/menuDepositarioTelegram';
import {
  esCallbackProcuraAdmin,
  manejarCallbackProcuraAdminTelegram,
} from '@/lib/telegram/procuraAdminTelegram';
import {
  esCallbackProcuraTelegram,
  manejarCallbackProcuraTelegram,
  manejarComandoProcuraTelegram,
  manejarTextoProcuraTelegram,
} from '@/lib/telegram/procuraTelegram';
import {
  esCallbackAprobacionDepartamentoCompras,
  esEsperandoMotivoRechazoProcura,
  manejarCallbackAprobacionDepartamentoCompras,
  manejarTextoMotivoRechazoProcura,
} from '@/lib/compras/aprobacionDepartamentoTelegram';
import {
  esCallbackViabilidadAdminProcura,
  manejarCallbackViabilidadAdminProcuraTelegram,
} from '@/lib/procuras/viabilidadAdminProcuraTelegram';
import {
  esCallbackProcuraDepartamentoTelegram,
  esFlujoProcuraDepartamentoTelegram,
  manejarCallbackProcuraDepartamentoTelegram,
  manejarComandoProcuraDepartamentoTelegram,
  manejarTextoProcuraDepartamentoTelegram,
} from '@/lib/compras/procuraDepartamentoTelegram';
import { esChatCanalAdminTelegram } from '@/lib/procuras/canalAdminTelegram';
import {
  esCallbackAvanceCampo,
  manejarCallbackAvanceCampo,
  manejarTextoAvanceCampo,
} from '@/lib/telegram/avanceCampo';
import { manejarStartVinculoTelegram } from '@/lib/telegram/telegramVinculo';
import { manejarCallbackObraSugeridaCompra } from '@/lib/telegram/flujoFacturaCompradorTelegram';
import {
  esCallbackNotaEntregaComprador,
  manejarCallbackNotaEntregaComprador,
  manejarTextoNotaEntregaComprador,
} from '@/lib/telegram/notaEntregaCompradorTelegram';
import {
  esCallbackUbicacion,
  esCallbackPropietario,
  manejarCallbackPropietarioTelegram,
  manejarCallbackUbicacionTelegram,
} from '@/lib/telegram/ubicacionPicker';
import {
  esCallbackSalidaCapitulo,
  manejarCallbackSalidaCapituloTelegram,
  manejarTextoNuevoCapituloSalida,
} from '@/lib/telegram/salidaCapituloPicker';
import {
  esCallbackSalidaEgreso,
  esFlujoEgresoV2,
  manejarCallbackSalidaEgreso,
  manejarComandoSalidaEgresoTelegram,
  manejarFotoSalidaEgreso,
  manejarOrigenSalidaEgreso,
  manejarTextoSalidaEgreso,
} from '@/lib/telegram/salidaEgresoFlujo';
import {
  esCallbackSalidaOrigen,
  manejarCallbackSalidaOrigenTelegram,
} from '@/lib/telegram/salidaOrigenPicker';
import {
  esCallbackSalidaObraTelegram,
  manejarCallbackSalidaObraTelegram,
  esFlujoSalidaObraTelegram,
  manejarFotoSalidaAlmacenTelegram,
  manejarTextoSalidaObraTelegram,
} from '@/lib/telegram/salidaObraTelegram';
import {
  esCallbackDepositarioRecepcion,
  manejarCallbackDepositarioRecepcion,
  manejarTextoDepositarioRecepcion,
} from '@/lib/telegram/depositarioRecepcion';
import {
  esCallbackRetiroCompra,
  manejarCallbackRetiroCompra,
  manejarFotoRetiroCompra,
} from '@/lib/telegram/retiroCompraTelegram';
import {
  esCallbackRequerimientoSalida,
  esFlujoRequerimientoSalida,
  manejarCallbackRequerimientoSalida,
  manejarFotoRequerimientoSalida,
  manejarTextoRequerimientoSalida,
} from '@/lib/telegram/requerimientoSalidaTelegram';
import {
  esCallbackTraspasoTelegram,
  esFlujoTraspasoTelegram,
  manejarCallbackTraspasoTelegram,
  manejarFotoTraspasoTelegram,
  manejarTextoTraspasoTelegram,
} from '@/lib/telegram/traspasoFlujoTelegram';
import {
  esCallbackMermaTelegram,
  esFlujoMermaTelegram,
  manejarCallbackMermaTelegram,
  manejarFotoMermaTelegram,
  manejarTextoMermaTelegram,
} from '@/lib/telegram/mermaTelegram';
import {
  compradorNoPuedeMoverAlmacen,
  esCallbackMovimientoAlmacenTelegram,
} from '@/lib/telegram/permisosAlmacenTelegram';
import {
  enviarMenuSalidaTelegram,
  esCallbackMenuIngresoTelegram,
  esCallbackMenuSalidaTelegram,
  manejarCallbackMenuIngresoTelegram,
  manejarCallbackMenuSalidaTelegram,
  manejarComandoIngresoTelegram,
} from '@/lib/telegram/menuIngresoSalidaTelegram';
import {
  esCallbackStockConsultaTelegram,
  manejarCallbackStockConsultaTelegram,
  manejarComandoStockConsultaTelegram,
} from '@/lib/telegram/stockConsultaTelegram';
import {
  esCallbackStockObra,
  manejarCallbackStockObraTelegram,
} from '@/lib/telegram/stockCommand';

const CMD_FACTURAS = /^\/facturas?(@\S+)?\s*$/i;
/** Comandos que un chofer puede usar: cargar facturas y notas, y arrancar el bot. */
const CMD_PERMITIDO_CHOFER = /^\/(facturas?|nota|start|ayuda)(@\S+)?(\s|$)/i;

export type TelegramUpdate = {
  message?: {
    message_id: number;
    date?: number;
    edit_date?: number;
    forward_date?: number;
    forward_origin?: { date?: number };
    text?: string;
    from?: { id: number; username?: string; first_name?: string };
    chat: { id: number; type: string; username?: string; first_name?: string };
    photo?: Array<{ file_id: string; file_size?: number; width?: number; height?: number }>;
    voice?: {
      file_id: string;
      duration?: number;
      mime_type?: string;
    };
    document?: {
      file_id: string;
      mime_type?: string;
      file_name?: string;
    };
    video?: {
      file_id: string;
      mime_type?: string;
      file_name?: string;
    };
    caption?: string;
    media_group_id?: string;
    contact?: { phone_number: string; user_id?: number; first_name?: string };
  };
  callback_query?: {
    id: string;
    data?: string;
    from: { id: number; username?: string; first_name?: string };
    message?: {
      message_id: number;
      chat: { id: number; type: string };
    };
  };
};

function chatLabel(msg: NonNullable<TelegramUpdate['message']>): string {
  return msg.chat.username ?? msg.chat.first_name ?? `chat_${msg.chat.id}`;
}

type ArchivoTelegramEntrada = {
  fileId: string;
  tipo: TipoArchivoTelegram;
};

function resolveArchivoTelegram(
  msg: NonNullable<TelegramUpdate['message']>,
): ArchivoTelegramEntrada | null {
  if (msg.photo?.length) {
    return {
      fileId: msg.photo[msg.photo.length - 1].file_id,
      tipo: 'photo',
    };
  }
  if (msg.video?.file_id) {
    return { fileId: msg.video.file_id, tipo: 'video' };
  }
  if (msg.document?.file_id) {
    return { fileId: msg.document.file_id, tipo: 'document' };
  }
  return null;
}

async function aplicarComando(
  supabase: SupabaseClient,
  chatId: string,
  cmd: ReturnType<typeof procesarComandoTelegram>,
  userId?: string,
): Promise<void> {
  // Agua, stock y /factura sí están disponibles para el depositario (su menú).
  const pideFuncionSoloNoDepositario =
    Boolean(cmd.comandoAgenda) ||
    Boolean(cmd.comandoLimpiarAgenda) ||
    Boolean(cmd.comandoTecnico) ||
    Boolean(cmd.comandoCredito) ||
    cmd.contexto === 'esperando_audio_bitacora';
  if (pideFuncionSoloNoDepositario && (await esChatDepositarioNomina(supabase, chatId))) {
    await sendTelegramMessage(chatId, MENSAJE_NO_DISPONIBLE_DEPOSITARIO, { parse_mode: 'HTML' });
    return;
  }

  const pideMovimientoAlmacen = COMANDOS_SOLO_NO_COMPRADOR.some((k) => Boolean(cmd[k as keyof typeof cmd]));
  if (pideMovimientoAlmacen && (await esChatComprador(supabase, chatId))) {
    await sendTelegramMessage(chatId, MENSAJE_NO_DISPONIBLE_COMPRADOR, { parse_mode: 'HTML' });
    return;
  }

  if (cmd.comandoAgua) {
    await manejarComandoAguaTelegram(supabase, chatId, userId);
    return;
  }

  if (cmd.comandoCamion) {
    await manejarComandoCamionGranelTelegram(supabase, chatId);
    return;
  }

  if (cmd.comandoNotaEntrega) {
    await manejarComandoNotaEntregaTelegram(supabase, chatId);
    return;
  }

  if (cmd.comandoEmergencia) {
    await manejarComandoEmergenciaTelegram(supabase, chatId);
    return;
  }

  if (cmd.comandoIngresoManual) {
    await manejarComandoIngresoManualTelegram(supabase, chatId);
    return;
  }

  if (cmd.comandoMenuIngreso) {
    await manejarComandoIngresoTelegram(supabase, chatId);
    return;
  }

  if (cmd.comandoIngresoFactura) {
    await manejarComandoIngresoFacturaTelegram(supabase, chatId);
    return;
  }

  if (cmd.comandoMenuSalida) {
    await enviarMenuSalidaTelegram(chatId);
    return;
  }

  if (cmd.comandoSalida) {
    await manejarComandoSalidaEgresoTelegram(supabase, chatId);
    return;
  }

  if (cmd.comandoCredito) {
    await manejarComandoCreditoTelegram(supabase, chatId);
    return;
  }

  if (cmd.comandoProcura) {
    if (await esChatDepositarioNomina(supabase, chatId)) {
      await rechazarProcuraDepositario(chatId);
      return;
    }
    const dept = await manejarComandoProcuraDepartamentoTelegram(supabase, chatId, userId ?? chatId);
    if (!dept) {
      await manejarComandoProcuraTelegram(supabase, chatId);
    }
    return;
  }

  if (cmd.comandoFormato) {
    const { manejarComandoFormatoTelegram } = await import('@/lib/telegram/formatoFijoHandler');
    await manejarComandoFormatoTelegram(chatId);
    return;
  }

  if (cmd.comandoStockConsulta) {
    await manejarComandoStockConsultaTelegram(supabase, chatId);
    return;
  }

  if (cmd.comandoLimpiarAgenda) {
    await limpiarHistorialAgendaTelegram(chatId);
    return;
  }

  if (cmd.comandoTecnico) {
    await manejarTecnicoTelegram(chatId, cmd.tecnicoPregunta ?? '');
    return;
  }

  if (userId && (cmd.resetProyecto || cmd.contexto === 'factura')) {
    await eliminarBotEstadoAgua(supabase, userId).catch(() => undefined);
  }

  if (cmd.contexto || cmd.resetProyecto) {
    await setTelegramContexto(supabase, chatId, {
      ...(cmd.contexto ? { contexto: cmd.contexto } : {}),
      ...(cmd.resetProyecto
        ? { proyecto_id: null, pending_factura_id: null, metadata: {} }
        : {}),
      ...(cmd.proyectoId !== undefined ? { proyecto_id: cmd.proyectoId } : {}),
    });
  }

  if (cmd.mensaje) {
    // /start, /menu e /inicio publican MENSAJE_MENU_TELEGRAM; aquí se sustituye
    // el texto y el menú nativo si el chat es depositario o comprador.
    const esMenu = cmd.mensaje === MENSAJE_MENU_TELEGRAM;
    const esAyuda = cmd.mensaje === MENSAJE_AYUDA_TELEGRAM;
    const texto =
      esMenu || esAyuda
        ? await textoMenuParaChat(supabase, chatId, cmd.mensaje, esMenu)
        : cmd.mensaje;
    await sendTelegramMessage(chatId, texto, { parse_mode: 'HTML' });
  }

  if (cmd.mostrarPickerProyecto) {
    const est = await getTelegramEstado(supabase, chatId);
    const needsPicker =
      cmd.mostrarPickerProyecto === 'obra' ||
      cmd.mostrarPickerProyecto === 'memoria_obra' ||
      !est.proyecto_id;
    if (needsPicker) {
      await enviarPickerProyectosTelegram(supabase, chatId, cmd.mostrarPickerProyecto);
    } else if (cmd.mostrarPickerProyecto !== 'obra') {
      const nombre = await nombreProyectoTelegram(supabase, est.proyecto_id);
      if (nombre) {
        await sendTelegramMessage(
          chatId,
          `📌 Obra activa: <b>${nombre}</b>. Continúa con el comprobante o la nota de voz.`,
          { parse_mode: 'HTML' },
        );
      }
    }
  }
}

async function avisoErrorTelegram(chatId: string, err: unknown): Promise<void> {
  const detalle =
    err instanceof Error ? err.message.slice(0, 300) : 'Error interno del servidor';
  try {
    await sendTelegramMessage(
      chatId,
      `❌ <b>Error del bot</b>\n<code>${detalle.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</code>`,
      { parse_mode: 'HTML' },
    );
  } catch {
    /* sin token o red */
  }
}

/** /facturas (alias /factura): menú foto o carga manual. */
async function manejarComandoFacturasDirecto(
  supabase: SupabaseClient,
  chatId: string,
): Promise<{
  ok: boolean;
  warn?: string;
}> {
  try {
    const { enviarMenuCarga, enviarMenuCargaChofer } = await import('@/lib/telegram/menuCargaTelegram');
    if (await esChatChofer(supabase, chatId)) {
      await setTelegramContexto(supabase, chatId, {
        contexto: 'factura',
        metadata: {},
        reemplazarMetadata: true,
      });
      await enviarMenuCargaChofer(chatId);
    } else if (await esChatDepositarioNomina(supabase, chatId)) {
      await manejarComandoIngresoFacturaTelegram(supabase, chatId);
    } else {
      await setTelegramContexto(supabase, chatId, {
        contexto: 'factura',
        metadata: {},
        reemplazarMetadata: true,
      });
      await enviarMenuCarga(supabase, chatId);
    }
  } catch (err) {
    console.error('[telegram /facturas menu]', err);
    return { ok: true, warn: 'menu' };
  }
  return { ok: true };
}

export async function handleTelegramCallbackQuery(
  update: TelegramUpdate,
): Promise<NextResponse> {
  const cq = update.callback_query;
  if (!cq?.data || !cq.message?.chat?.id) {
    return NextResponse.json({ ok: true, skipped: 'no_callback' });
  }

  const chatId = String(cq.message.chat.id);
  const userId = String(cq.from.id);
  const esAdminProcura = esCallbackProcuraAdmin(cq.data);
  const enCanalAdmin = esChatCanalAdminTelegram(chatId);

  let chatPermitido = await isChatAllowedAsync(chatId);
  if (!chatPermitido && esAdminProcura && enCanalAdmin) {
    chatPermitido = await isChatAllowedAsync(userId);
  }
  if (!chatPermitido) {
    return NextResponse.json({ ok: true, denied: true });
  }

  const admin = telegramSupabaseAdmin();
  if (!admin.ok) {
    return NextResponse.json({ ok: true, error: 'supabase_admin' });
  }

  try {

    // Chofer: solo factura por foto y nota con foto; nada del menú de ingreso.
    if (await esChatChofer(admin.client, chatId)) {
      if (esCallbackMenuIngresoTelegram(cq.data) || !callbackPermitidoChofer(cq.data)) {
        await sendTelegramMessage(chatId, MENSAJE_SOLO_FOTO_CHOFER, { parse_mode: 'HTML' });
        return NextResponse.json({ ok: true, denied: 'chofer' });
      }
    }

    if (
      esCallbackMovimientoAlmacenTelegram(cq.data) &&
      (await compradorNoPuedeMoverAlmacen(admin.client, chatId))
    ) {
      await sendTelegramMessage(chatId, MENSAJE_NO_DISPONIBLE_COMPRADOR, { parse_mode: 'HTML' });
      return NextResponse.json({ ok: true, denied: 'comprador' });
    }

    if (esCallbackMermaTelegram(cq.data)) {
      const handledMerma = await manejarCallbackMermaTelegram(admin.client, {
        chatId,
        callbackId: cq.id,
        data: cq.data,
      });
      if (handledMerma) {
        return NextResponse.json({ ok: true, callback: 'merma' });
      }
    }

    if (esCallbackMenuIngresoTelegram(cq.data)) {
      const handled = await manejarCallbackMenuIngresoTelegram(admin.client, {
        chatId,
        callbackId: cq.id,
        data: cq.data,
      });
      if (handled) {
        return NextResponse.json({ ok: true, callback: 'menu_ingreso' });
      }
    }

    if (esCallbackMenuSalidaTelegram(cq.data)) {
      const handled = await manejarCallbackMenuSalidaTelegram(admin.client, {
        chatId,
        callbackId: cq.id,
        data: cq.data,
      });
      if (handled) {
        return NextResponse.json({ ok: true, callback: 'menu_salida' });
      }
    }

    if (esCallbackStockConsultaTelegram(cq.data)) {
      const handledStock = await manejarCallbackStockConsultaTelegram(admin.client, {
        chatId,
        callbackId: cq.id,
        data: cq.data,
      });
      if (handledStock) {
        return NextResponse.json({ ok: true, callback: 'stock_consulta' });
      }
    }

    if (esCallbackStockObra(cq.data)) {
      const handledStockObra = await manejarCallbackStockObraTelegram(admin.client, {
        chatId,
        callbackId: cq.id,
        data: cq.data,
      });
      if (handledStockObra) {
        return NextResponse.json({ ok: true, callback: 'stock_obra' });
      }
    }

    if (esCallbackTraspasoTelegram(cq.data)) {
      const handledTraspaso = await manejarCallbackTraspasoTelegram(admin.client, {
        chatId,
        callbackId: cq.id,
        data: cq.data,
      });
      if (handledTraspaso) {
        return NextResponse.json({ ok: true, callback: 'traspaso' });
      }
    }

    if (esCallbackSalidaObraTelegram(cq.data)) {
      const handledSalidaObra = await manejarCallbackSalidaObraTelegram(admin.client, {
        chatId,
        callbackId: cq.id,
        data: cq.data,
      });
      if (handledSalidaObra) {
        return NextResponse.json({ ok: true, callback: 'salida_obra_despacho' });
      }
    }

    if (esCallbackSalidaEgreso(cq.data)) {
      const handledEgreso = await manejarCallbackSalidaEgreso(admin.client, {
        chatId,
        callbackId: cq.id,
        data: cq.data,
      });
      if (handledEgreso) {
        return NextResponse.json({ ok: true, callback: 'salida_egreso' });
      }
    }

    if (esCallbackSalidaCapitulo(cq.data)) {
      const handledSalidaCap = await manejarCallbackSalidaCapituloTelegram(admin.client, {
        chatId,
        callbackId: cq.id,
        data: cq.data,
      });
      if (handledSalidaCap) {
        return NextResponse.json({ ok: true, callback: 'salida_capitulo' });
      }
    }

    if (esCallbackSalidaOrigen(cq.data)) {
      const handledSalidaOrigen = await manejarCallbackSalidaOrigenTelegram(admin.client, {
        chatId,
        callbackId: cq.id,
        data: cq.data,
        onOrigenSeleccionado: async (supabase, p) => {
          const estadoOrigen = await getTelegramEstado(supabase, p.chatId);
          if (esFlujoEgresoV2(estadoOrigen)) {
            const { data: ubi } = await supabase
              .from('inv_ubicaciones')
              .select('nombre')
              .eq('id', p.origenUbicacionId)
              .maybeSingle();
            await manejarOrigenSalidaEgreso(
              supabase,
              p.chatId,
              p.origenUbicacionId,
              String(ubi?.nombre ?? 'Almacén'),
            );
            return;
          }
          await manejarOrigenSalidaTelegram({
            supabase,
            chatId: p.chatId,
            origenUbicacionId: p.origenUbicacionId,
          });
        },
      });
      if (handledSalidaOrigen) {
        return NextResponse.json({ ok: true, callback: 'salida_origen' });
      }
    }

    if (esCallbackIngresoManual(cq.data)) {
      const handledIngresoManual = await manejarCallbackIngresoManual(admin.client, {
        chatId,
        callbackId: cq.id,
        data: cq.data,
      });
      if (handledIngresoManual) {
        return NextResponse.json({ ok: true, callback: 'ingreso_manual' });
      }
    }

    if (esCallbackResolverLineas(cq.data)) {
      const handledResolver = await manejarCallbackResolverLineas(admin.client, {
        chatId,
        callbackId: cq.id,
        data: cq.data,
      });
      if (handledResolver) {
        return NextResponse.json({ ok: true, callback: 'resolver_lineas' });
      }
    }

    if (esCallbackMenuFacturasComprador(cq.data)) {
      const handledFacturasMenu = await manejarCallbackMenuFacturasCompradorTelegram(admin.client, {
        chatId,
        callbackId: cq.id,
        data: cq.data,
      });
      if (handledFacturasMenu) {
        return NextResponse.json({ ok: true, callback: 'menu_facturas' });
      }
    }

    if (esCallbackRequerimientoSalida(cq.data)) {
      const handledRequerimiento = await manejarCallbackRequerimientoSalida(admin.client, {
        chatId,
        callbackId: cq.id,
        data: cq.data,
        nombre: cq.from?.first_name ?? cq.from?.username ?? null,
      });
      if (handledRequerimiento) {
        return NextResponse.json({ ok: true, callback: 'requerimiento_salida' });
      }
    }

    if (esCallbackRetiroCompra(cq.data)) {
      const handledRetiro = await manejarCallbackRetiroCompra(admin.client, {
        chatId,
        callbackId: cq.id,
        data: cq.data,
        nombre: cq.from?.first_name ?? cq.from?.username ?? null,
      });
      if (handledRetiro) {
        return NextResponse.json({ ok: true, callback: 'retiro_compra' });
      }
    }

    if (esCallbackTorreControl(cq.data)) {
      await manejarCallbackTorreControl(admin.client, { chatId, callbackId: cq.id, data: cq.data });
      return NextResponse.json({ ok: true, callback: 'torre_control' });
    }

    if (esCallbackFacturaOrdenCompraProcura(cq.data)) {
      const handledOcFactura = await manejarCallbackFacturaOrdenCompraProcura(admin.client, {
        chatId,
        callbackId: cq.id,
        data: cq.data,
      });
      if (handledOcFactura) {
        return NextResponse.json({ ok: true, callback: 'oc_factura' });
      }
    }

    if (esCallbackFacturaCompradorManual(cq.data)) {
      const handledFcm = await manejarCallbackFacturaCompradorManual(admin.client, {
        chatId,
        callbackId: cq.id,
        data: cq.data,
        chatLabel: cq.from?.username
          ? `@${cq.from.username}`
          : [cq.from?.first_name].filter(Boolean).join(' ') || chatId,
      });
      if (handledFcm) {
        return NextResponse.json({ ok: true, callback: 'factura_comprador_manual' });
      }
    }

    if (esCallbackFacturaOk(cq.data)) {
      await manejarCallbackFacturaOkTelegram({ callbackId: cq.id });
      return NextResponse.json({ ok: true, callback: 'factura_ok' });
    }

    if (esCallbackFechaFactura(cq.data)) {
      const handledFecha = await manejarCallbackFechaFacturaTelegram(admin.client, {
        chatId,
        callbackId: cq.id,
        data: cq.data,
      });
      if (handledFecha) {
        return NextResponse.json({ ok: true, callback: 'factura_fecha' });
      }
    }

    if (esCallbackMonedaFactura(cq.data)) {
      const handledMoneda = await manejarCallbackMonedaFacturaTelegram(admin.client, {
        chatId,
        callbackId: cq.id,
        data: cq.data,
      });
      if (handledMoneda) {
        return NextResponse.json({ ok: true, callback: 'factura_moneda' });
      }
    }

    if (esCallbackCondicionPagoFactura(cq.data)) {
      const handledPago = await manejarCallbackCondicionPagoFacturaTelegram(admin.client, {
        chatId,
        callbackId: cq.id,
        data: cq.data,
      });
      if (handledPago) {
        return NextResponse.json({ ok: true, callback: 'factura_condicion_pago' });
      }
    }

    if (esCallbackDiasCreditoFactura(cq.data)) {
      const handledDias = await manejarCallbackDiasCreditoFacturaTelegram(admin.client, {
        chatId,
        callbackId: cq.id,
        data: cq.data,
      });
      if (handledDias) {
        return NextResponse.json({ ok: true, callback: 'factura_dias_credito' });
      }
    }

    if (esCallbackFacturaEntidadDestino(cq.data)) {
      const handledFacturaEntidad = await manejarCallbackFacturaEntidadDestinoTelegram(
        admin.client,
        {
          chatId,
          callbackId: cq.id,
          data: cq.data,
        },
      );
      if (handledFacturaEntidad) {
        return NextResponse.json({ ok: true, callback: 'factura_entidad_destino' });
      }
    }

    if (esCallbackPropietario(cq.data)) {
      const handledProp = await manejarCallbackPropietarioTelegram(admin.client, {
        chatId,
        callbackId: cq.id,
        data: cq.data,
      });
      if (handledProp) {
        return NextResponse.json({ ok: true, callback: 'propietario_obra' });
      }
    }
    if (cq.data?.startsWith('cg:')) {
      const { manejarCallbackCarga } = await import('@/lib/telegram/menuCargaTelegram');
      const handledCarga = await manejarCallbackCarga(admin.client, {
        chatId,
        callbackId: cq.id,
        data: cq.data,
      });
      if (handledCarga) {
        return NextResponse.json({ ok: true, callback: 'menu_carga' });
      }
    }
    if (esCallbackCorreccion(cq.data)) {
      const { manejarCallbackCorreccion } = await import('@/lib/telegram/correccionFacturaTelegram');
      const handledCorreccion = await manejarCallbackCorreccion(admin.client, {
        chatId,
        callbackId: cq.id,
        data: cq.data,
      });
      if (handledCorreccion) {
        return NextResponse.json({ ok: true, callback: 'correccion_factura' });
      }
    }
    if (cq.data?.startsWith('fd:')) {
      const handledFd = await manejarCallbackObraSugeridaCompra(admin.client, {
        chatId,
        callbackId: cq.id,
        data: cq.data,
      });
      if (handledFd) {
        return NextResponse.json({ ok: true, callback: 'obra_sugerida_compra' });
      }
    }
    if (esCallbackNotaEntregaComprador(cq.data)) {
      const handledNe = await manejarCallbackNotaEntregaComprador(admin.client, {
        chatId,
        callbackId: cq.id,
        data: cq.data,
      });
      if (handledNe) {
        return NextResponse.json({ ok: true, callback: 'nota_entrega_comprador' });
      }
    }
    if (esCallbackUbicacion(cq.data)) {
      const handledUb = await manejarCallbackUbicacionTelegram(admin.client, {
        chatId,
        callbackId: cq.id,
        data: cq.data,
      });
      if (handledUb) {
        return NextResponse.json({ ok: true, callback: 'ubicacion_compra' });
      }
    }

    if (esCallbackDepositarioRecepcion(cq.data)) {
      const handledRecepcion = await manejarCallbackDepositarioRecepcion(admin.client, {
        chatId,
        callbackId: cq.id,
        data: cq.data,
        telegramUserId: userId,
      });
      if (handledRecepcion) {
        return NextResponse.json({ ok: true, callback: 'depositario_recepcion' });
      }
    }

    if (esCallbackIngresoFactura(cq.data)) {
      const handledIngresoFactura = await manejarCallbackIngresoFacturaTelegram(admin.client, {
        chatId,
        callbackId: cq.id,
        data: cq.data,
      });
      if (handledIngresoFactura) {
        return NextResponse.json({ ok: true, callback: 'ingreso_factura' });
      }
    }

    if (esCallbackComprasObra(cq.data)) {
      const handledComprasObra = await manejarCallbackComprasObraTelegram(admin.client, {
        chatId,
        callbackId: cq.id,
        data: cq.data,
      });
      if (handledComprasObra) {
        return NextResponse.json({ ok: true, callback: 'compras_obra' });
      }
    }

    if (esCallbackCredito(cq.data)) {
      const handledCredito = await manejarCallbackCreditoTelegram(admin.client, {
        chatId,
        callbackId: cq.id,
        data: cq.data,
        fromName: cq.from.first_name || cq.from.username,
      });
      if (handledCredito) {
        return NextResponse.json({ ok: true, callback: 'credito' });
      }
    }

    if (esCallbackComprasPeriodo(cq.data)) {
      const handledComprasPeriodo = await manejarCallbackComprasPeriodoTelegram(admin.client, {
        chatId,
        callbackId: cq.id,
        data: cq.data,
      });
      if (handledComprasPeriodo) {
        return NextResponse.json({ ok: true, callback: 'compras_periodo' });
      }
    }

    if (esCallbackLiberarCuarentena(cq.data)) {
      const handledLiberar = await manejarCallbackLiberarCuarentenaTelegram(admin.client, {
        chatId,
        callbackId: cq.id,
        data: cq.data,
      });
      if (handledLiberar) {
        return NextResponse.json({ ok: true, callback: 'liberar_cuarentena' });
      }
    }

    if (esCallbackAvanceCampo(cq.data)) {
      const handledAvance = await manejarCallbackAvanceCampo(admin.client, {
        chatId,
        callbackId: cq.id,
        data: cq.data,
        telegramUserId: userId,
      });
      if (handledAvance) {
        return NextResponse.json({ ok: true, callback: 'avance_campo' });
      }
    }

    if (esCallbackMemoriaObra(cq.data)) {
      const handledMemoria = await manejarCallbackMemoriaObra(admin.client, {
        chatId,
        callbackId: cq.id,
        data: cq.data,
      });
      if (handledMemoria) {
        return NextResponse.json({ ok: true, callback: 'memoria_obra' });
      }
    }

    const handledAgua = await manejarCallbackAguaTelegram(admin.client, {
      chatId,
      userId,
      callbackId: cq.id,
      data: cq.data,
    });
    if (handledAgua) {
      return NextResponse.json({ ok: true, callback: 'agua' });
    }

    if (esCallbackCamionGranel(cq.data)) {
      const handledCamion = await manejarCallbackCamionGranel(admin.client, {
        chatId,
        callbackId: cq.id,
        data: cq.data,
      });
      if (handledCamion) {
        return NextResponse.json({ ok: true, callback: 'camion_granel' });
      }
    }

    const handledAsignar = await manejarCallbackAsignarObraTelegram(admin.client, {
      chatId,
      callbackId: cq.id,
      data: cq.data,
      messageId: cq.message?.message_id,
    });
    if (handledAsignar) {
      return NextResponse.json({ ok: true, callback: 'asignar_obra' });
    }

    if (esCallbackViabilidadAdminProcura(cq.data)) {
      const handledViab = await manejarCallbackViabilidadAdminProcuraTelegram(admin.client, {
        chatId,
        callbackId: cq.id,
        data: cq.data,
        userId,
      });
      if (handledViab) {
        return NextResponse.json({ ok: true, callback: 'compras_viabilidad_admin' });
      }
    }

    if (esCallbackAprobacionDepartamentoCompras(cq.data)) {
      const handledCmp = await manejarCallbackAprobacionDepartamentoCompras(admin.client, {
        chatId,
        callbackId: cq.id,
        data: cq.data,
        userId,
        messageId: cq.message?.message_id,
      });
      if (handledCmp) {
        return NextResponse.json({ ok: true, callback: 'compras_aprobacion' });
      }
    }

    if (esCallbackProcuraAdmin(cq.data)) {
      const handledAdminProcura = await manejarCallbackProcuraAdminTelegram(admin.client, {
        chatId,
        callbackId: cq.id,
        data: cq.data,
        userId,
        messageId: cq.message?.message_id,
      });
      if (handledAdminProcura) {
        return NextResponse.json({ ok: true, callback: 'procura_admin' });
      }
    }

    if (esCallbackProcuraDepartamentoTelegram(cq.data)) {
      const handledDept = await manejarCallbackProcuraDepartamentoTelegram(admin.client, {
        chatId,
        callbackId: cq.id,
        data: cq.data,
        userId,
      });
      if (handledDept) {
        return NextResponse.json({ ok: true, callback: 'procura_departamento' });
      }
    }

    if (esCallbackProcuraTelegram(cq.data)) {
      const handledProcura = await manejarCallbackProcuraTelegram(admin.client, {
        chatId,
        callbackId: cq.id,
        data: cq.data,
      });
      if (handledProcura) {
        return NextResponse.json({ ok: true, callback: 'procura' });
      }
    }

    const handled = await manejarCallbackProyectoTelegram(admin.client, {
      chatId,
      callbackId: cq.id,
      data: cq.data,
    });
    return NextResponse.json({ ok: true, callback: handled ? 'proyecto' : 'unknown' });
  } catch (err) {
    console.error('[telegram callback]', err);
    await avisoErrorTelegram(chatId, err);
    return NextResponse.json({ ok: true, error: 'callback_failed' });
  }
}

async function manejarContactoVinculoNomina(
  chatId: string,
  fromId: number | null,
  contacto: { phone_number: string; user_id?: number; first_name?: string },
): Promise<NextResponse | null> {
  const admin = telegramSupabaseAdmin();
  if (!admin.ok) return null;
  const r = await vincularChatPorTelefono(admin.client, { chatId, fromId, contacto });
  await sendTelegramMessage(chatId, mensajeResultadoVinculo(r), {
    parse_mode: 'HTML',
    reply_markup: { remove_keyboard: true },
  });
  if (r.estado === 'vinculado' || r.estado === 'ya_vinculado') {
    try {
      await publicarMenuNativoTrasVinculo(admin.client, chatId, r);
    } catch (e) {
      console.warn('[telegram] menú nativo tras vínculo', e);
    }
  }
  if (r.estado === 'vinculado') {
    // Aviso a administración: alguien se vinculó solo.
    try {
      const { listarAdministradoresSistemaTelegram } = await import('@/lib/compras/usuariosSistemaTelegram');
      const texto =
        `🔗 <b>${r.nombre.replace(/[<>&]/g, '')}</b> vinculó su Telegram compartiendo su número:\n` +
        r.asignaciones.map((a) => `• ${a.rol} · ${a.obra}`.replace(/[<>&]/g, '')).join('\n');
      for (const a of await listarAdministradoresSistemaTelegram(admin.client)) {
        if (a.chatId === chatId) continue;
        await sendTelegramMessage(a.chatId, texto, { parse_mode: 'HTML' }).catch(() => undefined);
      }
    } catch (e) {
      console.warn('[telegram] aviso vínculo nómina', e);
    }
  }
  return NextResponse.json({ ok: true, contacto: r.estado });
}

export async function handleTelegramWebhookPost(reqOrUpdate: Request | TelegramUpdate) {
  let chatIdParaError: string | null = null;

  try {
    if (!getTelegramBotToken()) {
      console.error('[telegram] TELEGRAM_BOT_TOKEN no configurado en el servidor');
      return NextResponse.json({ ok: true, error: 'TELEGRAM_BOT_TOKEN' });
    }

    const update =
      reqOrUpdate instanceof Request
        ? ((await reqOrUpdate.json()) as TelegramUpdate)
        : reqOrUpdate;
    const msg = update.message;
    if (!msg) {
      return NextResponse.json({ ok: true, skipped: 'no_message' });
    }

    const chatId = String(msg.chat.id);
    chatIdParaError = chatId;

    // Autovínculo: comparte su número y, si está en la nómina de una obra, queda registrado.
    if (msg.contact && msg.chat.type === 'private') {
      const r = await manejarContactoVinculoNomina(chatId, msg.from?.id ?? null, msg.contact);
      if (r) return r;
    }

    if (!(await isChatAllowedAsync(chatId))) {
      await sendTelegramMessage(
        chatId,
        mensajeChatNoAutorizado(chatId, { conBotonCompartir: msg.chat.type === 'private' }),
        {
          parse_mode: 'HTML',
          ...(msg.chat.type === 'private' ? { reply_markup: tecladoCompartirNumero() } : {}),
        },
      );
      return NextResponse.json({ ok: true, denied: true });
    }

    const label = chatLabel(msg);
    const texto = msg.text?.trim() ?? '';

    const userId = String(msg.from?.id ?? msg.chat.id);

    const admin = telegramSupabaseAdmin();
    if (!admin.ok) {
      await sendTelegramMessage(
        chatId,
        '⚠️ Servidor sin credenciales Supabase (service role). Contacte al administrador.',
        { parse_mode: 'HTML' },
      );
      return NextResponse.json({ ok: true, error: 'supabase_admin' });
    }

    const supabase = admin.client;

    if (texto.startsWith('/') && !CMD_PERMITIDO_CHOFER.test(texto) && (await esChatChofer(supabase, chatId))) {
      await sendTelegramMessage(chatId, MENSAJE_SOLO_FOTO_CHOFER, { parse_mode: 'HTML' });
      return NextResponse.json({ ok: true, denied: 'chofer' });
    }

    if (texto && esComandoDetenidos(texto)) {
      await eliminarBotEstadoAgua(supabase, userId).catch(() => undefined);
      await manejarComandoDetenidos(supabase, chatId);
      return NextResponse.json({ ok: true, command: 'detenidos' });
    }

    if (texto && CMD_FACTURAS.test(texto)) {
      await eliminarBotEstadoAgua(supabase, userId).catch(() => undefined);
      const r = await manejarComandoFacturasDirecto(supabase, chatId);
      return NextResponse.json({ ok: true, command: 'facturas', warn: r.warn });
    }

    if (texto?.toLowerCase().startsWith('/start')) {
      const vinculado = await manejarStartVinculoTelegram(
        supabase,
        chatId,
        texto,
        msg.from?.username,
      );
      if (vinculado) {
        return NextResponse.json({ ok: true, vinculo: true });
      }
    }

    const estadoPrevio = await getTelegramEstado(supabase, chatId);
    if (texto && !texto.startsWith('/')) {
      const avanceTexto = await manejarTextoAvanceCampo(
        supabase,
        chatId,
        texto,
        estadoPrevio,
        userId,
      );
      if (avanceTexto) {
        return NextResponse.json({ ok: true, avance_campo: true });
      }
    }

    if (texto && esComandoAgua(texto)) {
      try {
        await manejarComandoAguaTelegram(supabase, chatId, userId);
      } catch (err) {
        console.error('[telegram /agua]', err);
        await avisoErrorTelegram(chatId, err);
      }
      return NextResponse.json({ ok: true, command: 'agua' });
    }

    if (texto && esComandoCamion(texto)) {
      try {
        await manejarComandoCamionGranelTelegram(supabase, chatId);
      } catch (err) {
        console.error('[telegram /camion]', err);
        await avisoErrorTelegram(chatId, err);
      }
      return NextResponse.json({ ok: true, command: 'camion' });
    }

    if (texto && !texto.startsWith('/')) {
      const { esMensajeFormatoFijo } = await import('@/lib/telegram/formatoFijoMovimiento');
      if (esMensajeFormatoFijo(texto)) {
        const { manejarTextoFormatoFijo } = await import('@/lib/telegram/formatoFijoHandler');
        const formato = await manejarTextoFormatoFijo(supabase, {
          chatId,
          texto,
          messageId: msg.message_id,
          message: msg,
          userId,
          username: msg.from?.username ?? null,
        });
        if (formato.handled) {
          return NextResponse.json({
            ok: true,
            formato_fijo: true,
            duplicate: formato.duplicate,
            pendiente: formato.pendiente,
            registrado: formato.registrado,
          });
        }
      }

      // Va primero: comparte el contexto «salida_obra» con flujos antiguos que leen cualquier texto.
      const textoRequerimiento = await manejarTextoRequerimientoSalida(supabase, chatId, texto);
      if (textoRequerimiento) {
        return NextResponse.json({ ok: true, requerimiento_salida_texto: true });
      }

      const recepcionFisica = await manejarTextoDepositarioRecepcion(supabase, chatId, texto);
      if (recepcionFisica.handled) {
        return NextResponse.json({ ok: true, depositario_recepcion: true });
      }

      const textoIngresoFactura = await manejarTextoIngresoFactura(supabase, chatId, texto);
      if (textoIngresoFactura) {
        return NextResponse.json({ ok: true, ingreso_factura_texto: true });
      }

      const textoFacturaManual = await manejarTextoFacturaCompradorManual(
        supabase,
        chatId,
        texto,
        label,
      );
      if (textoFacturaManual) {
        return NextResponse.json({ ok: true, factura_comprador_manual_texto: true });
      }

      if (!texto.startsWith('/')) {
        const textoCredito = await manejarTextoCreditoTelegram(supabase, chatId, texto);
        if (textoCredito) {
          return NextResponse.json({ ok: true, credito_texto: true });
        }
      }

      const textoDiasCredito = await manejarTextoDiasCreditoFacturaTelegram(
        supabase,
        chatId,
        texto,
      );
      if (textoDiasCredito) {
        return NextResponse.json({ ok: true, factura_dias_credito_texto: true });
      }

      const { manejarTextoCorreccionFactura } = await import('@/lib/telegram/correccionFacturaTelegram');
      if (await manejarTextoCorreccionFactura(supabase, chatId, texto)) {
        return NextResponse.json({ ok: true, factura_correccion_texto: true });
      }

      const textoNotaEntrega = await manejarTextoNotaEntregaComprador(supabase, chatId, texto);
      if (textoNotaEntrega) {
        return NextResponse.json({ ok: true, nota_entrega_comprador_texto: true });
      }

      const { manejarTextoDatoFaltanteFactura } = await import('@/lib/telegram/faltantesFacturaTelegram');
      const { avanzarFlujoFacturaCompradorTelegram } = await import('@/lib/telegram/flujoFacturaCompradorTelegram');
      const textoDatoFaltante = await manejarTextoDatoFaltanteFactura(
        supabase,
        chatId,
        texto,
        avanzarFlujoFacturaCompradorTelegram,
      );
      if (textoDatoFaltante) {
        return NextResponse.json({ ok: true, factura_dato_faltante_texto: true });
      }

      const estadoMotivoRechazo = await getTelegramEstado(supabase, chatId);
      if (esEsperandoMotivoRechazoProcura(estadoMotivoRechazo)) {
        const textoRechazo = await manejarTextoMotivoRechazoProcura(supabase, chatId, texto);
        if (textoRechazo) {
          return NextResponse.json({ ok: true, procura_motivo_rechazo: true });
        }
      }

      const estadoPre = await getTelegramEstado(supabase, chatId);
      if (esFlujoProcuraDepartamentoTelegram(estadoPre)) {
        const textoDept = await manejarTextoProcuraDepartamentoTelegram(
          supabase,
          chatId,
          userId ?? chatId,
          texto,
        );
        if (textoDept) {
          return NextResponse.json({ ok: true, procura_departamento_texto: true });
        }
      }

      const textoProcura = await manejarTextoProcuraTelegram(supabase, chatId, texto);
      if (textoProcura) {
        return NextResponse.json({ ok: true, procura_texto: true });
      }

      const textoResolverLineas = await manejarTextoResolverLineas(supabase, chatId, texto);
      if (textoResolverLineas) {
        return NextResponse.json({ ok: true, resolver_lineas_texto: true });
      }

      const textoIngresoManual = await manejarTextoIngresoManual(
        supabase,
        chatId,
        texto,
        userId,
        msg.from?.username ?? null,
      );
      if (textoIngresoManual) {
        return NextResponse.json({ ok: true, ingreso_manual_texto: true });
      }

      const nuevoCapSalida = await manejarTextoNuevoCapituloSalida({
        supabase,
        chatId,
        texto,
      });
      if (nuevoCapSalida) {
        return NextResponse.json({ ok: true, salida_capitulo_nuevo: true });
      }

      const textoSalidaObra = await manejarTextoSalidaObraTelegram(
        supabase,
        chatId,
        texto,
        userId,
        msg.from?.username ?? null,
      );
      if (textoSalidaObra) {
        return NextResponse.json({ ok: true, salida_obra_texto: true });
      }

      const textoSalidaEgreso = await manejarTextoSalidaEgreso(
        supabase,
        chatId,
        texto,
        userId,
        msg.from?.username ?? null,
      );
      if (textoSalidaEgreso) {
        return NextResponse.json({ ok: true, salida_egreso_texto: true });
      }

      const textoTraspaso = await manejarTextoTraspasoTelegram(supabase, chatId, texto);
      if (textoTraspaso) {
        return NextResponse.json({ ok: true, traspaso_texto: true });
      }

      const textoMerma = await manejarTextoMermaTelegram(supabase, chatId, texto);
      if (textoMerma) {
        return NextResponse.json({ ok: true, merma_texto: true });
      }

      const obsEntradaSalida = await manejarTextoObservacionEntradaSalida({
        supabase,
        chatId,
        texto,
      });
      if (obsEntradaSalida.handled) {
        return NextResponse.json({
          ok: true,
          entrada_salida: obsEntradaSalida.motivo ?? true,
        });
      }

      const litrosAgua = await manejarTextoLitrosAguaTelegram({
        supabase,
        chatId,
        userId,
        texto,
      });
      if (litrosAgua.handled) {
        return NextResponse.json({ ok: true, agua_litros: litrosAgua.motivo ?? true });
      }

      const textoCamion = await manejarTextoCamionGranel(supabase, chatId, texto);
      if (textoCamion) {
        return NextResponse.json({ ok: true, camion_granel_texto: true });
      }
    }

    if (texto) {
      const cmd = procesarComandoTelegram(texto);
      if (cmd.handled) {
        try {
          await aplicarComando(supabase, chatId, cmd, userId);
        } catch (err) {
          console.error('[telegram comando]', err);
          await avisoErrorTelegram(chatId, err);
        }
        return NextResponse.json({ ok: true, command: true });
      }

      if (texto.startsWith('/')) {
        await sendTelegramMessage(
          chatId,
          '❌ Comando no reconocido.\n<code>/ingreso</code> · <code>/salida</code> · <code>/agua</code> · <code>/camion</code>\n<code>/ayuda</code>',
          { parse_mode: 'HTML' },
        );
        return NextResponse.json({ ok: true, unknown_command: true });
      }

      const estado = await getTelegramEstado(supabase, chatId);

      if (estado.contexto === 'agenda') {
        await manejarAgendaTelegram(chatId, texto);
        return NextResponse.json({ ok: true, agenda: true });
      }

      const intent = await interpretarTextoTelegramGemini(texto, estado.contexto);
      if (intent?.contexto) {
        await setTelegramContexto(supabase, chatId, {
          contexto: intent.contexto,
          ...(intent.proyecto_id !== undefined ? { proyecto_id: intent.proyecto_id } : {}),
        });
        if (intent.contexto === 'agenda') {
          await manejarAgendaTelegram(chatId, texto);
          return NextResponse.json({ ok: true, agenda: true, gemini_intent: 'agenda' });
        }
        const reply =
          intent.reply ??
          `Modo <b>${etiquetaContexto(intent.contexto)}</b> activado (Gemini).`;
        await sendTelegramMessage(chatId, reply, { parse_mode: 'HTML' });
        return NextResponse.json({ ok: true, gemini_intent: intent.contexto });
      }
    }

    if (msg.voice?.file_id) {
      const estado = await getTelegramEstado(supabase, chatId);
      if (estado.contexto === 'esperando_audio_bitacora') {
        await manejarVozBitacoraTelegram({
          supabase,
          chatId,
          estado,
          fileId: msg.voice.file_id,
          durationSec: msg.voice.duration,
        });
        return NextResponse.json({ ok: true, bitacora_voz: true });
      }
      await sendTelegramMessage(
        chatId,
        '🎙️ Para registrar una bitácora por voz, usa <code>/bitacora</code> ' +
          `y elige la obra en la lista. ${hintElegirProyecto()}`,
        { parse_mode: 'HTML' },
      );
      return NextResponse.json({ ok: true, hint: 'voice_wrong_context' });
    }

    if (msg.photo?.length) {
      const estadoFoto = await getTelegramEstado(supabase, chatId);
      if (esFlujoCreditoPago(estadoFoto)) {
        const fileIdCredito = msg.photo[msg.photo.length - 1]?.file_id;
        if (fileIdCredito) {
          await manejarFotoCreditoTelegram({
            supabase,
            chatId,
            fileId: fileIdCredito,
          });
          return NextResponse.json({ ok: true, credito_foto: true });
        }
      }
      // La carga manual del comprador comparte el contexto «factura» pero su foto es el
      // soporte de lo que ya escribió: no debe ir a la lectura automática.
      if (estadoFoto.contexto === 'factura' && !esFlujoFacturaCompradorManual(estadoFoto)) {
        const fileIdFactura = msg.photo[msg.photo.length - 1]?.file_id;
        if (fileIdFactura) {
          const factura = await manejarFacturaTelegram({
            supabase,
            chatId,
            chatLabel: label,
            fileId: fileIdFactura,
            telegramMessageId: String(msg.message_id),
            mediaGroupId: msg.media_group_id ?? null,
          });
          return NextResponse.json({
            ok: true,
            contexto: 'factura',
            duplicate: factura.duplicate,
            pendingId: factura.pendingId,
          });
        }
      }

      // Foto de mercancía retirada: solo con el chat en el menú, para no tomar la de otro registro.
      const fotoRetiro = await (async () => {
        if (estadoFoto.contexto !== 'menu') return false;
        const fileId = msg.photo?.[msg.photo.length - 1]?.file_id;
        if (!fileId) return false;
        try {
          const { retiroEsperandoFoto } = await import('@/lib/compras/retiroCompra');
          if (!(await retiroEsperandoFoto(supabase, chatId))) return false;
          const { downloadTelegramFile, mimeFromTelegramPath } = await import('@/lib/telegram/botApi');
          const { buffer, filePath } = await downloadTelegramFile(fileId);
          const ext = filePath.split('.').pop() ?? 'jpg';
          return await manejarFotoRetiroCompra({
            supabase,
            chatId,
            buffer,
            mimeType: mimeFromTelegramPath(filePath),
            ext,
          });
        } catch (err) {
          console.error('[telegram retiro compra foto]', err);
          await sendTelegramMessage(chatId, '❌ No se pudo guardar la foto.', { parse_mode: 'HTML' });
          return true;
        }
      })();
      if (fotoRetiro) {
        return NextResponse.json({ ok: true, retiro_compra_foto: true });
      }

      // Foto del material al despachar un requerimiento: misma regla, solo con el chat en el menú.
      const fotoRequerimiento = await (async () => {
        if (estadoFoto.contexto !== 'menu') return false;
        const fileId = msg.photo?.[msg.photo.length - 1]?.file_id;
        if (!fileId) return false;
        try {
          const { requerimientoEsperandoFoto } = await import('@/lib/almacen/requerimientoSalida');
          if (!(await requerimientoEsperandoFoto(supabase, chatId))) return false;
          const { downloadTelegramFile, mimeFromTelegramPath } = await import('@/lib/telegram/botApi');
          const { buffer, filePath } = await downloadTelegramFile(fileId);
          const ext = filePath.split('.').pop() ?? 'jpg';
          return await manejarFotoRequerimientoSalida({
            supabase,
            chatId,
            buffer,
            mimeType: mimeFromTelegramPath(filePath),
            ext,
          });
        } catch (err) {
          console.error('[telegram requerimiento salida foto]', err);
          await sendTelegramMessage(chatId, '❌ No se pudo guardar la foto.', { parse_mode: 'HTML' });
          return true;
        }
      })();
      if (fotoRequerimiento) {
        return NextResponse.json({ ok: true, requerimiento_salida_foto: true });
      }

      // Foto del material que sale del almacén por una solicitud (procura): misma regla.
      const fotoDespachoProcura = await (async () => {
        if (estadoFoto.contexto !== 'menu') return false;
        const fileId = msg.photo?.[msg.photo.length - 1]?.file_id;
        if (!fileId) return false;
        try {
          const { manejarFotoDespachoProcura, procuraEsperandoFotoDespacho } = await import(
            '@/lib/telegram/despachoProcuraTelegram'
          );
          if (!(await procuraEsperandoFotoDespacho(supabase, chatId))) return false;
          const { downloadTelegramFile, mimeFromTelegramPath } = await import('@/lib/telegram/botApi');
          const { buffer, filePath } = await downloadTelegramFile(fileId);
          const ext = filePath.split('.').pop() ?? 'jpg';
          return await manejarFotoDespachoProcura({
            supabase,
            chatId,
            buffer,
            mimeType: mimeFromTelegramPath(filePath),
            ext,
          });
        } catch (err) {
          console.error('[telegram despacho procura foto]', err);
          await sendTelegramMessage(chatId, '❌ No se pudo guardar la foto.', { parse_mode: 'HTML' });
          return true;
        }
      })();
      if (fotoDespachoProcura) {
        return NextResponse.json({ ok: true, procura_despacho_foto: true });
      }

      // Quien pide material no envía foto: la toma el almacén al despachar.
      if (esFlujoRequerimientoSalida(estadoFoto)) {
        await sendTelegramMessage(
          chatId,
          'Este pedido no lleva foto: la toma el almacén al entregar. Siga con los botones o use <code>/cancelar</code>.',
          { parse_mode: 'HTML' },
        );
        return NextResponse.json({ ok: true, requerimiento_salida_foto_ignorada: true });
      }

      const fotoNotaPrecarga = await (async () => {
        const photos = msg.photo;
        if (!photos?.length) return false;
        const estadoNp = await getTelegramEstado(supabase, chatId);
        if (!esFlujoNotaPrecarga(estadoNp)) return false;
        try {
          await manejarFotoNotaPrecarga({ supabase, chatId, chatLabel: label, photo: photos });
        } catch (err) {
          console.error('[telegram nota precargada foto]', err);
          await sendTelegramMessage(chatId, '❌ No se pudo procesar la nota. Intente de nuevo.', {
            parse_mode: 'HTML',
          });
        }
        return true;
      })();
      if (fotoNotaPrecarga) {
        return NextResponse.json({ ok: true, nota_precargada_foto: true });
      }

      const fotoFacturaManual = await (async () => {
        const photos = msg.photo;
        if (!photos?.length) return false;
        const estadoFcm = await getTelegramEstado(supabase, chatId);
        if (!esFlujoFacturaCompradorManual(estadoFcm)) return false;
        const paso = (estadoFcm.metadata as { paso?: string })?.paso;
        if (paso !== 'foto') {
          // Foto en cualquier paso: primero se lee la factura, como en /facturas; la carga manual se reinicia.
          await setTelegramContexto(supabase, chatId, {
            contexto: 'factura',
            metadata: {},
            reemplazarMetadata: true,
          });
          await sendTelegramMessage(
            chatId,
            '📷 Leo la foto primero. Se reinició la carga manual; luego complete lo que falte.',
            { parse_mode: 'HTML' },
          );
          return false;
        }
        const fileId = photos[photos.length - 1]?.file_id;
        if (!fileId) return false;
        try {
          const { downloadTelegramFile, mimeFromTelegramPath } = await import('@/lib/telegram/botApi');
          const { buffer, filePath } = await downloadTelegramFile(fileId);
          const ext = filePath.split('.').pop() ?? 'jpg';
          await manejarFotoFacturaCompradorManual({
            supabase,
            chatId,
            buffer,
            mimeType: mimeFromTelegramPath(filePath),
            ext,
            chatLabel: label,
          });
          return true;
        } catch (err) {
          console.error('[telegram factura comprador manual foto]', err);
          await sendTelegramMessage(chatId, '❌ No se pudo guardar la foto.', { parse_mode: 'HTML' });
          return true;
        }
      })();
      if (fotoFacturaManual) {
        return NextResponse.json({ ok: true, factura_comprador_manual_foto: true });
      }

      const fotoIngresoManual = await (async () => {
        const photos = msg.photo;
        if (!photos?.length) return false;
        const estadoIngreso = await getTelegramEstado(supabase, chatId);
        if (!esFlujoIngresoManual(estadoIngreso)) return false;
        const fileId = photos[photos.length - 1]?.file_id;
        if (!fileId) return false;
        try {
          const { downloadTelegramFile, mimeFromTelegramPath } = await import('@/lib/telegram/botApi');
          const { buffer, filePath } = await downloadTelegramFile(fileId);
          const ext = filePath.split('.').pop() ?? 'jpg';
          await manejarFotoIngresoManual({
            supabase,
            chatId,
            userId,
            username: msg.from?.username ?? null,
            buffer,
            mimeType: mimeFromTelegramPath(filePath),
            ext,
            caption: msg.caption,
          });
          return true;
        } catch (err) {
          console.error('[telegram ingreso manual foto]', err);
          await sendTelegramMessage(chatId, '❌ No se pudo guardar la foto.', { parse_mode: 'HTML' });
          return true;
        }
      })();
      if (fotoIngresoManual) {
        return NextResponse.json({ ok: true, ingreso_manual_foto: true });
      }

      const fotoIngresoFactura = await (async () => {
        const photos = msg.photo;
        if (!photos?.length) return false;
        const estadoFactura = await getTelegramEstado(supabase, chatId);
        if (!esFlujoIngresoFactura(estadoFactura)) return false;
        if ((estadoFactura.metadata as { paso?: string })?.paso !== 'foto') return false;
        const fileId = photos[photos.length - 1]?.file_id;
        if (!fileId) return false;
        try {
          const { downloadTelegramFile, mimeFromTelegramPath } = await import('@/lib/telegram/botApi');
          const { buffer, filePath } = await downloadTelegramFile(fileId);
          const ext = filePath.split('.').pop() ?? 'jpg';
          await manejarFotoIngresoFactura({
            supabase,
            chatId,
            userId,
            buffer,
            mimeType: mimeFromTelegramPath(filePath),
            ext,
          });
          return true;
        } catch (err) {
          console.error('[telegram ingreso factura foto]', err);
          await sendTelegramMessage(chatId, '❌ No se pudo guardar la foto.', { parse_mode: 'HTML' });
          return true;
        }
      })();
      if (fotoIngresoFactura) {
        return NextResponse.json({ ok: true, ingreso_factura_foto: true });
      }

      const fotoSalidaAlmacen = await (async () => {
        const photos = msg.photo;
        if (!photos?.length) return false;
        const estadoSa = await getTelegramEstado(supabase, chatId);
        if (!esFlujoSalidaObraTelegram(estadoSa)) return false;
        // El despacho acepta la foto en cualquier paso, una vez elegida la obra.
        if (!estadoSa.proyecto_id) return false;
        const fileId = photos[photos.length - 1]?.file_id;
        if (!fileId) return false;
        try {
          const { downloadTelegramFile, mimeFromTelegramPath } = await import('@/lib/telegram/botApi');
          const { buffer, filePath } = await downloadTelegramFile(fileId);
          const ext = filePath.split('.').pop() ?? 'jpg';
          return await manejarFotoSalidaAlmacenTelegram({
            supabase,
            chatId,
            userId,
            username: msg.from?.username ?? null,
            buffer,
            mimeType: mimeFromTelegramPath(filePath),
            ext,
          });
        } catch (err) {
          console.error('[telegram salida almacen foto]', err);
          await sendTelegramMessage(chatId, '❌ No se pudo guardar la foto.', { parse_mode: 'HTML' });
          return true;
        }
      })();
      if (fotoSalidaAlmacen) {
        return NextResponse.json({ ok: true, salida_almacen_foto: true });
      }

      const fotoSalidaEgreso = await (async () => {
        const photos = msg.photo;
        if (!photos?.length) return false;
        const estadoEgreso = await getTelegramEstado(supabase, chatId);
        if (!esFlujoEgresoV2(estadoEgreso)) return false;
        // La salida a obrero acepta la foto en cualquier paso, una vez elegida la obra.
        if (!estadoEgreso.proyecto_id) return false;
        const fileId = photos[photos.length - 1]?.file_id;
        if (!fileId) return false;
        try {
          const { downloadTelegramFile, mimeFromTelegramPath } = await import('@/lib/telegram/botApi');
          const { buffer, filePath } = await downloadTelegramFile(fileId);
          const ext = filePath.split('.').pop() ?? 'jpg';
          await manejarFotoSalidaEgreso({
            supabase,
            chatId,
            userId,
            username: msg.from?.username ?? null,
            buffer,
            mimeType: mimeFromTelegramPath(filePath),
            ext,
            caption: msg.caption,
          });
          return true;
        } catch (err) {
          console.error('[telegram salida egreso foto]', err);
          await sendTelegramMessage(chatId, '❌ No se pudo guardar la foto.', { parse_mode: 'HTML' });
          return true;
        }
      })();
      if (fotoSalidaEgreso) {
        return NextResponse.json({ ok: true, salida_egreso_foto: true });
      }

      const fotoTraspaso = await (async () => {
        const photos = msg.photo;
        if (!photos?.length) return false;
        const estadoTraspaso = await getTelegramEstado(supabase, chatId);
        if (!esFlujoTraspasoTelegram(estadoTraspaso)) return false;
        // El traspaso acepta la foto en cualquier paso: la guarda y sigue donde estaba.
        const fileId = photos[photos.length - 1]?.file_id;
        if (!fileId) return false;
        try {
          const { downloadTelegramFile, mimeFromTelegramPath } = await import('@/lib/telegram/botApi');
          const { buffer, filePath } = await downloadTelegramFile(fileId);
          const ext = filePath.split('.').pop() ?? 'jpg';
          await manejarFotoTraspasoTelegram({
            supabase,
            chatId,
            buffer,
            mimeType: mimeFromTelegramPath(filePath),
            ext,
          });
          return true;
        } catch (err) {
          console.error('[telegram traspaso foto]', err);
          await sendTelegramMessage(chatId, '❌ No se pudo guardar la foto.', { parse_mode: 'HTML' });
          return true;
        }
      })();
      if (fotoTraspaso) {
        return NextResponse.json({ ok: true, traspaso_foto: true });
      }

      const fotoMerma = await (async () => {
        const photos = msg.photo;
        if (!photos?.length) return false;
        const estadoMerma = await getTelegramEstado(supabase, chatId);
        if (!esFlujoMermaTelegram(estadoMerma)) return false;
        const fileId = photos[photos.length - 1]?.file_id;
        if (!fileId) return false;
        try {
          const { downloadTelegramFile, mimeFromTelegramPath } = await import('@/lib/telegram/botApi');
          const { buffer, filePath } = await downloadTelegramFile(fileId);
          const ext = filePath.split('.').pop() ?? 'jpg';
          await manejarFotoMermaTelegram({
            supabase,
            chatId,
            buffer,
            mimeType: mimeFromTelegramPath(filePath),
            ext,
          });
          return true;
        } catch (err) {
          console.error('[telegram merma foto]', err);
          await sendTelegramMessage(chatId, '❌ No se pudo guardar la foto.', { parse_mode: 'HTML' });
          return true;
        }
      })();
      if (fotoMerma) {
        return NextResponse.json({ ok: true, merma_foto: true });
      }

      const fotoEntradaSalida = await manejarFotoEntradaSalidaTelegram({
        supabase,
        chatId,
        userId,
        username: msg.from?.username ?? null,
        photo: msg.photo,
        caption: msg.caption,
      });
      if (fotoEntradaSalida.handled) {
        return NextResponse.json({
          ok: true,
          entrada_salida: fotoEntradaSalida.motivo ?? true,
        });
      }

      const fotoAgua = await manejarFotoRegistroAguaTelegram({
        supabase,
        chatId,
        userId,
        photo: msg.photo,
      });
      if (fotoAgua.handled) {
        return NextResponse.json({ ok: true, agua: fotoAgua.motivo ?? true });
      }

      const fotoCamion = await (async () => {
        const photos = msg.photo;
        if (!photos?.length) return false;
        const estadoCamion = await getTelegramEstado(supabase, chatId);
        if (!esFlujoCamionGranel(estadoCamion)) return false;
        const fileId = photos[photos.length - 1]?.file_id;
        if (!fileId) return false;
        try {
          const { downloadTelegramFile, mimeFromTelegramPath } = await import('@/lib/telegram/botApi');
          const { buffer, filePath } = await downloadTelegramFile(fileId);
          const ext = filePath.split('.').pop() ?? 'jpg';
          return manejarFotoCamionGranel({
            supabase,
            chatId,
            buffer,
            mimeType: mimeFromTelegramPath(filePath),
            ext,
          });
        } catch (err) {
          console.error('[telegram /camion foto]', err);
          await sendTelegramMessage(chatId, '❌ No se pudo guardar la foto.', { parse_mode: 'HTML' });
          return true;
        }
      })();
      if (fotoCamion) {
        return NextResponse.json({ ok: true, camion_granel_foto: true });
      }
    }

    const archivo = resolveArchivoTelegram(msg);
    if (!archivo) {
      const estado = await getTelegramEstado(supabase, chatId);
      await sendTelegramMessage(
        chatId,
        `📌 Estás en: <b>${etiquetaContexto(estado.contexto)}</b>\n` +
          (estado.contexto === 'esperando_audio_bitacora'
            ? 'Envía una <b>nota de voz</b> con el reporte de campo.'
            : 'Envía foto/video/documento, nota de voz (/bitacora) o usa /ayuda.'),
        { parse_mode: 'HTML' },
      );
      return NextResponse.json({ ok: true, hint: 'no_media' });
    }

    // PDF o archivo en el ingreso manual del depositario: se lee igual que una foto.
    if (msg.document) {
      const estadoCreditoDoc = await getTelegramEstado(supabase, chatId);
      if (esFlujoCreditoPago(estadoCreditoDoc) && msg.document.file_id) {
        await manejarFotoCreditoTelegram({
          supabase,
          chatId,
          fileId: msg.document.file_id,
          mimeType: msg.document.mime_type ?? undefined,
          fileName: msg.document.file_name ?? undefined,
        });
        return NextResponse.json({ ok: true, credito_documento: true });
      }
      const estadoIngresoDoc = estadoCreditoDoc;
      if (esFlujoIngresoManual(estadoIngresoDoc)) {
        try {
          const { downloadTelegramFile, mimeFromTelegramPath } = await import('@/lib/telegram/botApi');
          const { buffer, filePath } = await downloadTelegramFile(archivo.fileId);
          await manejarFotoIngresoManual({
            supabase,
            chatId,
            userId,
            username: msg.from?.username ?? null,
            buffer,
            mimeType: msg.document.mime_type ?? mimeFromTelegramPath(filePath),
            ext: filePath.split('.').pop() ?? 'pdf',
            fileName: msg.document.file_name,
            caption: msg.caption,
          });
          return NextResponse.json({ ok: true, ingreso_manual_documento: true });
        } catch (err) {
          console.error('[telegram ingreso manual documento]', err);
          await sendTelegramMessage(chatId, '❌ No se pudo leer el documento.', { parse_mode: 'HTML' });
          return NextResponse.json({ ok: true, ingreso_manual_documento: 'error' });
        }
      }
    }

    const estado = await getTelegramEstado(supabase, chatId);
    const caption = msg.caption?.trim();

    switch (estado.contexto) {
      case 'factura': {
        if (
          esFlujoFacturaCompradorManual(estado) &&
          (estado.metadata as { paso?: string })?.paso === 'foto'
        ) {
          // PDF u otro archivo como soporte de la carga manual del comprador (paso foto).
          const { downloadTelegramFile, mimeFromTelegramPath } = await import('@/lib/telegram/botApi');
          const { buffer, filePath } = await downloadTelegramFile(archivo.fileId);
          await manejarFotoFacturaCompradorManual({
            supabase,
            chatId,
            buffer,
            mimeType: msg.document?.mime_type ?? mimeFromTelegramPath(filePath),
            ext: filePath.split('.').pop() ?? 'jpg',
            fileName: msg.document?.file_name,
            chatLabel: label,
          });
          return NextResponse.json({ ok: true, factura_comprador_manual_archivo: true });
        }
        if (esFlujoFacturaCompradorManual(estado)) {
          // Documento antes de tiempo: primero se lee, como en /facturas; la carga manual se reinicia.
          await setTelegramContexto(supabase, chatId, {
            contexto: 'factura',
            metadata: {},
            reemplazarMetadata: true,
          });
          await sendTelegramMessage(
            chatId,
            '📄 Leo el documento primero. Se reinició la carga manual; luego complete lo que falte.',
            { parse_mode: 'HTML' },
          );
        }
        const factura = await manejarFacturaTelegram({
          supabase,
          chatId,
          chatLabel: label,
          fileId: archivo.fileId,
          telegramMessageId: String(msg.message_id),
          mediaGroupId: msg.media_group_id ?? null,
          mimeTypeHint: msg.document?.mime_type ?? null,
          fileNameHint: msg.document?.file_name ?? null,
        });
        return NextResponse.json({
          ok: true,
          contexto: 'factura',
          duplicate: factura.duplicate,
          pendingId: factura.pendingId,
        });
      }
      case 'obra':
        if (esFlujoIngresoManual(estado)) {
          await sendTelegramMessage(chatId, MENSAJE_INGRESO_USAR_BOTONES, { parse_mode: 'HTML' });
          break;
        }
        if (await esChatComprador(supabase, chatId)) {
          await sendTelegramMessage(chatId, MENSAJE_EVIDENCIA_OBRA_NO_COMPRADOR, { parse_mode: 'HTML' });
          break;
        }
        if (estado.proyecto_id) {
          await manejarFotoObraTelegram({
            supabase,
            chatId,
            estado,
            fileId: archivo.fileId,
            caption,
          });
        } else {
          await enviarPickerAsignarObraTelegram({
            supabase,
            chatId,
            fileId: archivo.fileId,
            tipo: archivo.tipo,
            caption,
            destino: 'obra',
          });
        }
        break;
      case 'gasto_obra':
        if (estado.proyecto_id) {
          await manejarGastoObraTelegram({
            supabase,
            chatId,
            estado,
            fileId: archivo.fileId,
            caption,
          });
        } else {
          await enviarPickerAsignarObraTelegram({
            supabase,
            chatId,
            fileId: archivo.fileId,
            tipo: archivo.tipo,
            caption,
            destino: 'gasto_obra',
          });
        }
        break;
      case 'memoria_obra_foto':
        if (archivo.tipo === 'photo') {
          await manejarFotoMemoriaObraTelegram({
            supabase,
            chatId,
            estado,
            fileId: archivo.fileId,
            caption,
          });
        } else {
          await sendTelegramMessage(
            chatId,
            '⚠️ En memoria descriptiva solo se aceptan <b>fotos</b> del avance físico.',
            { parse_mode: 'HTML' },
          );
        }
        break;
      case 'memoria_obra':
        await sendTelegramMessage(
          chatId,
          '📋 Elige primero la <b>partida</b> en los botones anteriores, o usa /menu para reiniciar.',
          { parse_mode: 'HTML' },
        );
        break;
      default:
        if (esFlujoIngresoManual(estado)) {
          await sendTelegramMessage(chatId, MENSAJE_INGRESO_USAR_BOTONES, { parse_mode: 'HTML' });
          break;
        }
        await enviarPickerAsignarObraTelegram({
          supabase,
          chatId,
          fileId: archivo.fileId,
          tipo: archivo.tipo,
          caption,
          destino: 'obra',
        });
    }

    return NextResponse.json({ ok: true, contexto: estado.contexto });
  } catch (err: unknown) {
    console.error('[telegram webhook]', err);
    if (chatIdParaError) {
      await avisoErrorTelegram(chatIdParaError, err);
    }
    return NextResponse.json({
      ok: true,
      error: err instanceof Error ? err.message : 'Error webhook',
    });
  }
}
