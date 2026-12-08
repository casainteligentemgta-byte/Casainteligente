import type { SupabaseClient } from '@supabase/supabase-js';
import {
  asegurarAlmacenObra,
  asegurarUbicacionObra,
  etiquetaUbicacionSelector,
  listarUbicacionesInventario,
  listarUbicacionesParaSelector,
  MENSAJE_OBRA_SIN_ALMACEN_TELEGRAM,
  propagarObraIdFlat,
} from '@/lib/almacen/ubicacionesInventario';
import { listarMaterialesObraRecepcion } from '@/lib/almacen/listarMaterialesObraRecepcion';
import { listarProveedoresSugeridosIngreso } from '@/lib/almacen/listarProveedoresSugeridosIngreso';
import { normalizarCodigoUnidad, UNIDADES_MEDIDA_DEFAULT } from '@/lib/almacen/unidadesMedidaDefault';
import {
  claveIdempotenciaRecepcionCampo,
  sanitizarNumeroDocumentoMovimiento,
} from '@/lib/almacen/documentoRecepcionCampo';
import { resolverNumeroDocumentoRecepcionUnico } from '@/lib/almacen/numeroDocumentoInterno';
import {
  aplicarSalidaOrigenPrestamo,
  etiquetaOrigenPrestamo,
  observacionesPrestamoRecepcion,
  persistirMetadatosPrestamoRecepcion,
} from '@/lib/almacen/prestamoRecepcionCampo';
import {
  listarNotasPrecargadasPendientes,
  marcarNotaPrecargadaIngresada,
  obtenerNotaPrecargada,
  separarLineasPrecarga,
} from '@/lib/almacen/notasPrecargadas';
import { assertUbicacionPerteneceAProyecto } from '@/lib/almacen/validarUbicacionProyecto';
import { esChatCargaComprador, esChatComprador, MENSAJE_NO_DISPONIBLE_COMPRADOR } from '@/lib/telegram/compradorRestricciones';
import { MENSAJE_EMERGENCIA_NO_COMPRADOR } from '@/lib/telegram/permisosAlmacenTelegram';
import { prepararPrecargaNotaComprador } from '@/lib/telegram/notaPrecargaTelegram';
import {
  crearMaterialParaLineaCompra,
  actualizarMaterialExistenteCompra,
  resolverMaterialParaLineaCompra,
} from '@/lib/almacen/resolverMaterialParaCompra';
import {
  asegurarCategoriasCompraSugeridas,
  buscarCategoriaPorId,
} from '@/lib/almacen/categoriasMaterialCompra';
import { sincronizarContabilidadDesdeRecepcionCampo } from '@/lib/contabilidad/sincronizarContabilidadDesdeRecepcionCampo';
import {
  buscarCompraDuplicadaParaRecepcion,
  registrarRecepcionEnlazadaACompra,
  tipoRecepcionConAntiduplicado,
} from '@/lib/contabilidad/duplicadoRecepcionNota';
import { actualizarProcuraDesdeRecepcionCampo } from '@/lib/procuras/actualizarProcuraDesdeRecepcion';
import { resolverEntidadIdDesdeProyecto } from '@/lib/contabilidad/resolverEntidadProyecto';
import { extractPurchaseInvoiceFromFile } from '@/lib/almacen/extractPurchaseInvoiceGemini';
import {
  filtrarLineasOcrConCantidad,
  type LineaOcrConCantidad,
} from '@/lib/almacen/filtrarLineasOcrIngreso';
import { PROCUREMENT_DOCUMENTS_BUCKET } from '@/lib/almacen/procurementDocumentStorage';
import {
  baseUrlApp,
  marcarBorradorRecepcionConsumido,
  nuevoTokenRecepcionCampo,
  urlRecepcionCampoBorrador,
  urlRecepcionCampoDesdeMetadata,
  vistaDesdeFlujoTelegram,
} from '@/lib/almacen/recepcionBorradorTelegram';
import type { LineaRecepcionCampoInput } from '@/lib/almacen/recepcionCampoTypes';
import {
  ETIQUETA_FORMA_INGRESO,
  FORMAS_INGRESO_RECEPCION,
  esFormaIngresoRecepcion,
  formaIngresoDefaultDesdeFlujoTelegram,
  type FormaIngresoRecepcion,
} from '@/lib/almacen/formaIngresoRecepcion';
import { answerCallbackQuery, sendTelegramMessage } from '@/lib/telegram/botApi';
import {
  ALERTA_FOTO_OBLIGATORIA,
  MENSAJE_FOTO_OBLIGATORIA,
  etiquetaRequisitoFoto,
  fotoMovimientoObligatoria,
  fotosSuficientes,
} from '@/lib/telegram/fotoObligatoria';
import {
  responderHintCamaraTelegram,
  tecladoSoporteFotosTelegram,
  TEXTO_AYUDA_CAMARA_TELEGRAM,
} from '@/lib/telegram/tecladoSoporteFotoTelegram';
import type { TelegramEstado } from '@/lib/telegram/estados';
import { getTelegramEstado, setTelegramContexto, upsertTelegramEstado } from '@/lib/telegram/estados';
import { resolverUsuarioAuthDesdeTelegram } from '@/lib/telegram/resolverUsuarioAuthTelegram';
import {
  MENSAJE_PEDIR_OBSERVACIONES,
  observacionDesdeTexto,
  tecladoSinObservaciones,
} from '@/lib/telegram/observacionRapida';
import { enviarPickerProyectosTelegram, nombreProyectoTelegram } from '@/lib/telegram/proyectoPicker';
import { exigirObraPermitidaDepositario } from '@/lib/telegram/obrasDepositarioTelegram';
import { EntidadConNombre, SELECT_NOMBRE_ENTIDAD, conNombreEntidad, conNombreFila, nombreEntidad } from '@/lib/entidades/nombreEntidad';
import type { UbicacionInventario } from '@/types/inventario-obra';

export const FLUJO_INGRESO_MANUAL = 'ingreso_manual';
/** Ingreso con datos de factura tecleados (obra → almacén → proveedor → Nº → líneas). */
export const FLUJO_INGRESO_FACTURA_MANUAL = 'ingreso_factura_manual';
/** Ingreso estructurado: obra → almacén → proveedor → nota → materiales → fotos → stock. */
export const FLUJO_NOTA_ENTREGA = 'nota_entrega_ingreso';
export const FLUJO_EMERGENCIA = 'emergencia_ingreso';

export type FlujoRecepcionCampoTelegram =
  | typeof FLUJO_INGRESO_MANUAL
  | typeof FLUJO_INGRESO_FACTURA_MANUAL
  | typeof FLUJO_NOTA_ENTREGA
  | typeof FLUJO_EMERGENCIA;

export type PickerModoRecepcionCampo = 'ingreso_manual' | 'ingreso_factura_manual' | 'nota_entrega' | 'emergencia';

const FLUJOS_RECEPCION_CAMPO = new Set<string>([
  FLUJO_INGRESO_MANUAL,
  FLUJO_INGRESO_FACTURA_MANUAL,
  FLUJO_NOTA_ENTREGA,
  FLUJO_EMERGENCIA,
]);

export type PasoIngresoManual =
  | 'almacen'
  | 'web'
  | 'foto_inicial'
  | 'ocr_factura'
  | 'ocr_resumen'
  | 'naturaleza'
  | 'origen_prestamo'
  | 'proveedor'
  | 'num_doc'
  | 'material'
  | 'material_nuevo'
  | 'material_nuevo_unidad'
  | 'categoria'
  | 'cantidad'
  | 'forma_ingreso'
  | 'foto_linea'
  | 'mas_lineas'
  | 'foto'
  | 'observacion'
  | 'confirmar';

export type LineaIngresoManualDraft = {
  material_id: string;
  material_nombre: string;
  unidad: string;
  cantidad: number;
  forma_ingreso: FormaIngresoRecepcion;
  category_id?: string;
  category_nombre?: string;
  soporte_storage_path?: string;
  soporte_file_name?: string;
  soporte_mime_type?: string;
};

export type MetadataIngresoManual = {
  flujo?: string;
  paso?: PasoIngresoManual;
  entidad_id?: string;
  entidad_nombre?: string;
  ubicacion_id?: string;
  ubicacion_nombre?: string;
  proveedor_nombre?: string;
  proveedor_id?: string;
  num_doc?: string;
  num_doc_usuario?: string;
  documento_interno?: boolean;
  /** Compra/emergencia vs préstamo-transferencia al recibir material. */
  naturaleza?: 'compra' | 'prestamo';
  origen_prestamo_ubicacion_id?: string;
  origen_prestamo_nombre?: string;
  origen_prestamo_texto?: string;
  lineas?: LineaIngresoManualDraft[];
  draft_material_id?: string;
  draft_material_nombre?: string;
  draft_unidad?: string;
  draft_category_id?: string;
  draft_category_nombre?: string;
  draft_cantidad?: number;
  draft_forma_ingreso?: FormaIngresoRecepcion;
  draft_soporte_storage_path?: string;
  draft_soporte_file_name?: string;
  draft_soporte_mime_type?: string;
  /** Nombre tecleado antes de elegir unidad (material nuevo). */
  draft_nombre_nuevo?: string;
  soporte_storage_path?: string;
  soporte_file_name?: string;
  soporte_mime_type?: string;
  fotos_storage_paths?: string[];
  observaciones?: string;
  telegram_user_id?: string;
  telegram_username?: string | null;
  /** Token opcional para sincronizar borrador con la app (sin redirigir al usuario). */
  /** UUID para precargar /almacen/recepcion?borrador=… */
  recepcion_campo_token?: string;
  /** Nota precargada por compras que el depositario está ingresando (ci_notas_precargadas). */
  precarga_id?: string;
  recepcion_campo_registrada_id?: string;
  recepcion_campo_idempotency_key?: string;
  recepcion_campo_confirmando_at?: string;
  /** /ingreso → ingreso automático: OCR de factura tras elegir almacén. */
  ingreso_ocr_auto?: boolean;
  /** Ingreso manual de factura: foto recibida antes de obra y almacén. */
  foto_inicial?: boolean;
  /** Ingreso manual de factura sin IA: sin foto al inicio. */
  sin_ia?: boolean;
  /** Nota de entrega con IA: foto primero (depositario). */
  con_ia?: boolean;
  /** Líneas detectadas por OCR pendientes de revisión (resumen / confirmar). */
  ocr_lineas_pendientes?: OcrLineaPendienteIngreso[];
  ocr_aviso_sin_resolver?: string;
  ocr_resumen_mostrado?: boolean;
  ocr_reemplazando?: boolean;
  ocr_texto_leido?: string;
};

type OcrCantidadOpcion = {
  cantidad: number;
  unidad: string;
  etiqueta: string;
};

type OcrLineaPendienteIngreso = {
  texto_leido: string;
  material_id: string;
  material_nombre: string;
  unidad: string;
  cantidad: number;
  cantidades?: OcrCantidadOpcion[];
};

export const MENSAJE_INGRESO_USAR_BOTONES =
  'Hay un ingreso en curso. Use los botones o /cancelar.';
export const MENSAJE_INGRESO_PASO_VENCIDO = 'Este paso venció, usa /ingreso de nuevo';

const PREFIX = 'im:';
const PAGE_SIZE = 6;
const MIN_PROVEEDOR = 2;

function truncar(s: string, max = 54): string {
  const t = s.trim();
  return t.length <= max ? t : `${t.slice(0, max - 1)}…`;
}

/** Normaliza nombres legacy (`nota_entrega`) al flujo unificado en bot. */
function normalizarFlujoRecepcionCampo(
  flujo: string | undefined,
): FlujoRecepcionCampoTelegram | undefined {
  if (!flujo?.trim()) return undefined;
  if (flujo === 'nota_entrega') return FLUJO_NOTA_ENTREGA;
  if (FLUJOS_RECEPCION_CAMPO.has(flujo)) return flujo as FlujoRecepcionCampoTelegram;
  return undefined;
}

function meta(estado: TelegramEstado): MetadataIngresoManual {
  const raw = (estado.metadata ?? {}) as MetadataIngresoManual;
  const flujoNorm = normalizarFlujoRecepcionCampo(raw.flujo);
  if (flujoNorm && flujoNorm !== raw.flujo) {
    return { ...raw, flujo: flujoNorm };
  }
  return raw;
}

async function aplicarMetadataFlujoRecepcionCampo(
  supabase: SupabaseClient,
  chatId: string,
  params: {
    flujo: FlujoRecepcionCampoTelegram;
    proyectoId: string | null;
    entidad_id?: string | null;
    entidad_nombre?: string | null;
    extra?: Partial<MetadataIngresoManual>;
  },
): Promise<void> {
  const estadoPrev = await getTelegramEstado(supabase, chatId);
  const token = tokenBorradorRecepcion(params.flujo, estadoPrev) ?? undefined;
  const metadata: MetadataIngresoManual = {
    flujo: params.flujo,
    paso: 'almacen',
    lineas: [],
    fotos_storage_paths: [],
    ...(params.entidad_id
      ? { entidad_id: params.entidad_id, entidad_nombre: params.entidad_nombre ?? undefined }
      : {}),
    ...(token ? { recepcion_campo_token: token } : {}),
    ...params.extra,
  };
  await upsertTelegramEstado(supabase, {
    chat_id: chatId,
    contexto: 'entrada_obra',
    proyecto_id: params.proyectoId,
    pending_factura_id: null,
    metadata: metadata as Record<string, unknown>,
  });
}

export function esFlujoIngresoManual(estado: TelegramEstado): boolean {
  const flujo = meta(estado).flujo;
  return Boolean(flujo && FLUJOS_RECEPCION_CAMPO.has(flujo));
}

/** Categoría solo para material nuevo; el catálogo existente puede no tener category_id. */
export function debePedirCategoriaMaterialIngreso(
  flujo: string | undefined,
  esMaterialNuevo: boolean,
): boolean {
  return Boolean(esMaterialNuevo && flujoTelegramCompletoEnBot(flujo));
}

function flujoActivo(estado: TelegramEstado): FlujoRecepcionCampoTelegram | undefined {
  const f = meta(estado).flujo;
  if (f && FLUJOS_RECEPCION_CAMPO.has(f)) return f as FlujoRecepcionCampoTelegram;
  return undefined;
}

function esNotaEntregaIngreso(estado: TelegramEstado): boolean {
  return flujoActivo(estado) === FLUJO_NOTA_ENTREGA;
}

function esEmergenciaIngreso(estado: TelegramEstado): boolean {
  return flujoActivo(estado) === FLUJO_EMERGENCIA;
}

function esIngresoGuiadoObra(estado: TelegramEstado): boolean {
  const f = flujoActivo(estado);
  return f === FLUJO_NOTA_ENTREGA || f === FLUJO_EMERGENCIA;
}

function tipoRpcRecepcion(
  flujo: string | undefined,
  naturaleza?: 'compra' | 'prestamo',
): 'nota_entrega' | 'emergencia' | 'factura_canal' | 'prestamo' {
  if (naturaleza === 'prestamo') return 'prestamo';
  if (flujo === FLUJO_EMERGENCIA) return 'emergencia';
  if (flujo === FLUJO_INGRESO_FACTURA_MANUAL) return 'factura_canal';
  return 'nota_entrega';
}

function pideNaturalezaIngreso(flujo: string | undefined): boolean {
  return flujo === FLUJO_EMERGENCIA;
}

function etiquetaOrigen(flujo: string | undefined, naturaleza?: 'compra' | 'prestamo'): string {
  if (naturaleza === 'prestamo') return 'préstamo / transferencia (Telegram)';
  if (flujo === FLUJO_EMERGENCIA) return 'ingreso emergencia (Telegram)';
  if (flujo === FLUJO_NOTA_ENTREGA) return 'nota de entrega (Telegram)';
  if (flujo === FLUJO_INGRESO_FACTURA_MANUAL) return 'ingreso manual de factura (Telegram)';
  return 'ingreso manual (Telegram)';
}

export function esCallbackIngresoManual(data: string): boolean {
  return data.startsWith(PREFIX);
}

function flujoUsaBorradorWeb(flujo: string | undefined): boolean {
  return (
    flujo === FLUJO_INGRESO_MANUAL ||
    flujo === FLUJO_INGRESO_FACTURA_MANUAL ||
    flujo === FLUJO_NOTA_ENTREGA ||
    flujo === FLUJO_EMERGENCIA
  );
}

/** Flujo guiado completo en Telegram (obra → almacén → proveedor → líneas → fotos → registro). */
function flujoTelegramCompletoEnBot(flujo: string | undefined): boolean {
  return (
    flujo === FLUJO_INGRESO_FACTURA_MANUAL ||
    flujo === FLUJO_NOTA_ENTREGA ||
    flujo === FLUJO_EMERGENCIA
  );
}

function flujoUsaHandoffWebTrasAlmacen(flujo: string | undefined): boolean {
  return normalizarFlujoRecepcionCampo(flujo) === FLUJO_INGRESO_MANUAL;
}

async function resolverEntidadMetadataProyecto(
  supabase: SupabaseClient,
  proyectoId: string,
): Promise<{ entidad_id: string | null; entidad_nombre: string | null }> {
  const entidad_id = await resolverEntidadIdDesdeProyecto(supabase, proyectoId);
  if (!entidad_id) return { entidad_id: null, entidad_nombre: null };

  const { data: ent } = await supabase
    .from('ci_entidades')
    .select('nombre, nombre_abreviado, customer_id, customers!ci_entidades_customer_id_fkey(nombre)')
    .eq('id', entidad_id)
    .maybeSingle();

  const entidad_nombre =
    String(ent?.nombre_abreviado ?? nombreEntidad(ent as EntidadConNombre, '')).trim() || null;
  return { entidad_id, entidad_nombre };
}

function tokenBorradorRecepcion(
  flujo: FlujoRecepcionCampoTelegram,
  estadoPrev?: TelegramEstado,
): string | undefined {
  if (!flujoUsaBorradorWeb(flujo)) return undefined;
  const prev = estadoPrev ? meta(estadoPrev) : undefined;
  if (prev?.flujo === flujo && prev.recepcion_campo_token?.trim()) {
    return prev.recepcion_campo_token.trim();
  }
  return nuevoTokenRecepcionCampo();
}

async function patchMeta(
  supabase: SupabaseClient,
  chatId: string,
  estado: TelegramEstado,
  patch: Partial<MetadataIngresoManual>,
): Promise<void> {
  await setTelegramContexto(supabase, chatId, {
    metadata: { ...meta(estado), ...patch },
  });
}

function escHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function cantidadesOcrDeLinea(item: LineaOcrConCantidad): OcrCantidadOpcion[] {
  if (item.cantidades?.length) {
    return item.cantidades.map((c) => ({
      cantidad: c.cantidad,
      unidad: c.unidad || item.unidad || 'UND',
      etiqueta: c.etiqueta || `${c.cantidad} ${c.unidad || item.unidad || 'UND'}`,
    }));
  }
  return [
    {
      cantidad: item.cantidad,
      unidad: item.unidad || 'UND',
      etiqueta: `${item.cantidad} ${item.unidad || 'UND'}`,
    },
  ];
}

async function mapearItemsOcrAPendientes(
  supabase: SupabaseClient,
  items: Parameters<typeof filtrarLineasOcrConCantidad>[0],
  proyectoId: string,
): Promise<{ lineas: OcrLineaPendienteIngreso[]; sinResolver: number }> {
  const filtradas = filtrarLineasOcrConCantidad(items);
  const lineas: OcrLineaPendienteIngreso[] = [];
  let sinResolver = 0;
  for (const item of filtradas) {
    const cantidades = cantidadesOcrDeLinea(item);
    const principal = cantidades[0];
    const resuelto = await resolverMaterialParaLineaCompra(supabase, {
      description: item.description,
      item_code: item.item_code || undefined,
      proyectoId,
    });
    if (!resuelto?.id) sinResolver += 1;
    lineas.push({
      texto_leido: item.description,
      material_id: resuelto?.id ?? '',
      material_nombre: resuelto?.name || item.description,
      unidad: principal?.unidad || item.unidad || 'UND',
      cantidad: principal?.cantidad ?? item.cantidad,
      cantidades,
    });
  }
  return { lineas, sinResolver };
}

function textoResumenLineasOcr(lineas: OcrLineaPendienteIngreso[]): string {
  const filas = lineas.map((l, i) => {
    const qty =
      (l.cantidades?.length ? l.cantidades : [{ cantidad: l.cantidad, unidad: l.unidad, etiqueta: `${l.cantidad} ${l.unidad}` }])
        .map((c) => c.etiqueta)
        .join(' · ') || `${l.cantidad} ${l.unidad}`;
    const catalogo = l.material_id
      ? escHtml(l.material_nombre)
      : '<i>sin catálogo</i>';
    return `${i + 1}. «${escHtml(l.texto_leido || l.material_nombre)}» → ${catalogo}\n   ${escHtml(qty)}`;
  });
  return (
    `📋 <b>Lo leído</b> (${lineas.length} línea(s) con cantidad):\n\n` +
    filas.join('\n\n') +
    '\n\nConfirme, corrija o descarte cada línea.'
  );
}

function tecladoRevisionLineaOcr(linea: OcrLineaPendienteIngreso): {
  inline_keyboard: Array<Array<{ text: string; callback_data: string }>>;
} {
  const rows: Array<Array<{ text: string; callback_data: string }>> = [];
  const alts = linea.cantidades ?? [];
  if (alts.length > 1) {
    rows.push(
      alts.slice(0, 3).map((c, i) => ({
        text: truncar(c.etiqueta, 28),
        callback_data: `${PREFIX}ocr:q:${i}`,
      })),
    );
  }
  if (linea.material_id) {
    rows.push([{ text: '✅ Confirmar', callback_data: `${PREFIX}ocr:ok` }]);
  }
  rows.push([
    { text: '✏️ Corregir línea', callback_data: `${PREFIX}ocr:fix` },
    { text: '🗑 Descartar línea', callback_data: `${PREFIX}ocr:drop` },
  ]);
  rows.push([{ text: '❓ No es este material', callback_data: `${PREFIX}ocr:mat` }]);
  return { inline_keyboard: rows };
}

function urlRecepcionDesdeMetadata(m: MetadataIngresoManual): string | null {
  const linkMeta = urlRecepcionCampoDesdeMetadata(m as Record<string, unknown>);
  if (linkMeta) return linkMeta;
  const token = m.recepcion_campo_token?.trim();
  const vista = vistaDesdeFlujoTelegram(m.flujo);
  if (!token || !vista) return null;
  return urlRecepcionCampoBorrador(token, vista);
}

/** Tras elegir almacén: obra/ubicación en borrador web; el resto se completa en /almacen/recepcion. */
async function enviarHandoffRecepcionWebTrasAlmacen(
  supabase: SupabaseClient,
  chatId: string,
  estado: TelegramEstado,
  ubicacionId: string,
  ubicacionNombre: string,
): Promise<void> {
  const m = meta(estado);
  const flujo = m.flujo as FlujoRecepcionCampoTelegram | undefined;
  const token =
    m.recepcion_campo_token?.trim() ||
    (flujo ? tokenBorradorRecepcion(flujo, estado) : undefined) ||
    nuevoTokenRecepcionCampo();

  await patchMeta(supabase, chatId, estado, {
    paso: 'web',
    ubicacion_id: ubicacionId,
    ubicacion_nombre: ubicacionNombre,
    recepcion_campo_token: token,
  });

  const vista = vistaDesdeFlujoTelegram(flujo);
  const link = vista
    ? urlRecepcionCampoBorrador(token, vista)
    : `${baseUrlApp()}/almacen/recepcion?borrador=${encodeURIComponent(token)}`;

  const etiquetaFlujo =
    flujo === FLUJO_INGRESO_FACTURA_MANUAL ? 'ingreso de factura'
    : flujo === FLUJO_NOTA_ENTREGA ? 'nota de entrega'
    : flujo === FLUJO_EMERGENCIA ? 'ingreso de emergencia'
    : 'ingreso manual';

  await sendTelegramMessage(
    chatId,
    `✅ Almacén: <b>${escHtml(ubicacionNombre)}</b>\n\n` +
      `🌐 Complete el <b>${etiquetaFlujo}</b> en la app: proveedor, documento, materiales y confirmación.\n` +
      'Obra y almacén ya están precargados desde Telegram.',
    {
      parse_mode: 'HTML',
      reply_markup: {
        inline_keyboard: [[{ text: '🌐 Abrir recepción en la app', url: link }]],
      },
    },
  );
}

export async function manejarComandoRecepcionTelegram(
  supabase: SupabaseClient,
  chatId: string,
): Promise<void> {
  const estado = await getTelegramEstado(supabase, chatId);
  const m = meta(estado);
  const linkActivo = urlRecepcionCampoDesdeMetadata(m as Record<string, unknown>);

  if (linkActivo) {
    await sendTelegramMessage(
      chatId,
      '📦 <b>Recepción en curso</b>\n\n' +
        'Tiene un borrador activo desde Telegram. Abra la pantalla web para completar proveedor, ' +
        'materiales y registrar en <code>ci_recepciones_campo</code>.\n\n' +
        `<a href="${linkActivo}">Abrir /almacen/recepcion</a>`,
      { parse_mode: 'HTML' },
    );
    return;
  }

  if (m.recepcion_campo_registrada_id?.trim()) {
    await sendTelegramMessage(
      chatId,
      '✅ <b>Recepción ya registrada</b>',
      { parse_mode: 'HTML' },
    );
    return;
  }

  const linkBase = `${baseUrlApp()}/almacen/recepcion`;
  await sendTelegramMessage(
    chatId,
    '📦 <b>Recepción en campo</b>\n\n' +
      'Registre ingresos manuales, notas de entrega, emergencias o facturas en tránsito.\n\n' +
      `<a href="${linkBase}">Abrir pantalla de recepción</a>\n\n` +
      'Para iniciar desde Telegram con sincronización web, use:\n' +
      '• <code>/ingreso</code> — menú de ingresos\n' +
      '• <code>/nota</code> — nota de entrega\n' +
      '• <code>/emergencia</code> — sin papeles\n' +
      '• <code>/ingresomanual</code> — ingreso sin nota',
    {
      parse_mode: 'HTML',
      reply_markup: {
        inline_keyboard: [[{ text: '🌐 Abrir recepción web', url: linkBase }]],
      },
    },
  );
}

const PASOS_RECEPCION_WEB =
  '3️⃣ Al elegir almacén, abra la <b>recepción en la app</b> y complete proveedor, documento, materiales y confirmación.\n\n' +
  '<code>/cancelar</code> para abortar.';

const FLUJO_PASOS_ARTICULOS_REGISTRO =
  '5️⃣ <b>Artículos a ingresar</b>: material de la obra o nuevo; elige <b>categoría</b> por línea.\n' +
  '6️⃣ Indica la <b>cantidad</b> de cada artículo.\n' +
  '7️⃣ <b>¿Agregar más artículos?</b>\n' +
  `8️⃣ <b>Soporte fotográfico</b> ${etiquetaRequisitoFoto()}.\n` +
  '9️⃣ <b>Observaciones</b> (opcional) y <b>registrar ingreso</b> (stock + contabilidad provisional).\n\n' +
  '<code>/cancelar</code> para abortar.';

const FLUJO_PASOS_FACTURA_MANUAL =
  '1️⃣ Elige la <b>obra</b>.\n' +
  '2️⃣ Elige el <b>almacén</b> de ingreso.\n' +
  '3️⃣ <b>Elige o escribe</b> el <b>proveedor</b> (lista o nombre nuevo).\n' +
  '4️⃣ Escribe el <b>número de factura</b> (<code>S/N</code> si no hay).\n' +
  FLUJO_PASOS_ARTICULOS_REGISTRO;

const FLUJO_PASOS_FACTURA_AUTO =
  '1️⃣ Elige la <b>obra</b>.\n' +
  '2️⃣ Elige el <b>almacén</b> de ingreso.\n' +
  '3️⃣ <b>Elige o escribe</b> el <b>proveedor</b> (lista o nombre nuevo).\n' +
  '4️⃣ Envíe <b>foto o PDF</b> de la factura (IA) o escriba el <b>número de factura</b> (<code>S/N</code> si no hay).\n' +
  FLUJO_PASOS_ARTICULOS_REGISTRO;

const FLUJO_PASOS_NOTA_ENTREGA =
  '1️⃣ Elige la <b>obra</b>.\n' +
  '2️⃣ Elige el <b>almacén</b> de ingreso.\n' +
  '3️⃣ <b>Elige o escribe</b> el <b>proveedor</b> (lista o nombre nuevo).\n' +
  '4️⃣ Escribe el <b>número de la nota de entrega</b> (<code>S/N</code> si no hay).\n' +
  FLUJO_PASOS_ARTICULOS_REGISTRO;

const FLUJO_PASOS_SIN_NOTA =
  '1️⃣ Elige la <b>obra</b>.\n' +
  '2️⃣ Elige el <b>almacén</b> de ingreso.\n' +
  '3️⃣ ¿Es <b>compra/emergencia</b> o <b>préstamo/transferencia</b>?\n' +
  '4️⃣ Si es compra: proveedor y referencia (<code>S/N</code> si no hay). Si es préstamo: elige el <b>origen</b> (obra/almacén o escribe p. ej. Juan Griego).\n' +
  FLUJO_PASOS_ARTICULOS_REGISTRO;

const FLUJO_PASOS_EMERGENCIA = FLUJO_PASOS_SIN_NOTA;

const MENSAJE_INICIO_FACTURA_MANUAL =
  '🧾 <b>Ingreso manual de factura</b> (<code>/ingreso</code>)\n\n' + FLUJO_PASOS_FACTURA_MANUAL;

const MENSAJE_INICIO_MANUAL =
  '📝 <b>Ingreso sin nota</b> (<code>/ingreso</code>)\n\n' + FLUJO_PASOS_SIN_NOTA;

const MENSAJE_INICIO_NOTA =
  '📄 <b>Ingreso con nota de entrega</b> (<code>/ingreso</code>)\n\n' + FLUJO_PASOS_NOTA_ENTREGA;

const MENSAJE_INICIO_EMERGENCIA =
  '📝 <b>Ingreso sin nota de entrega</b> (<code>/ingreso</code>)\n\n' + FLUJO_PASOS_EMERGENCIA;

const MENSAJE_INICIO_PRESTAMO =
  '🔄 <b>Préstamo / transferencia</b> (<code>/ingreso</code>)\n\n' +
  '1️⃣ Elige la <b>obra destino</b>.\n' +
  '2️⃣ Elige el <b>almacén</b> que recibe.\n' +
  '3️⃣ Elige el <b>origen</b> (otra obra/almacén de la lista, o escribe p. ej. <code>Juan Griego</code>).\n' +
  '4️⃣ Artículos, cantidades, fotos y confirmar.\n\n' +
  '<i>No crea compra ni gasto de la obra.</i>\n\n' +
  '<code>/cancelar</code> para abortar.';

function mensajeInicioFlujo(flujo: FlujoRecepcionCampoTelegram): string {
  if (flujo === FLUJO_INGRESO_FACTURA_MANUAL) return MENSAJE_INICIO_FACTURA_MANUAL;
  if (flujo === FLUJO_NOTA_ENTREGA) return MENSAJE_INICIO_NOTA;
  if (flujo === FLUJO_EMERGENCIA) return MENSAJE_INICIO_EMERGENCIA;
  return MENSAJE_INICIO_MANUAL;
}

async function iniciarFlujoRecepcionCampo(
  supabase: SupabaseClient,
  chatId: string,
  flujo: FlujoRecepcionCampoTelegram,
  pickerModo: PickerModoRecepcionCampo,
  extraMeta?: Partial<MetadataIngresoManual>,
): Promise<void> {
  const fotoPrimero =
    (flujo === FLUJO_INGRESO_FACTURA_MANUAL && !extraMeta?.ingreso_ocr_auto && !extraMeta?.sin_ia) ||
    (flujo === FLUJO_NOTA_ENTREGA && extraMeta?.con_ia === true);
  if (fotoPrimero) {
    await aplicarMetadataFlujoRecepcionCampo(supabase, chatId, {
      flujo,
      proyectoId: null,
      extra: { foto_inicial: true },
    });
    await patchMeta(supabase, chatId, await getTelegramEstado(supabase, chatId), {
      paso: 'foto_inicial',
    });
    await sendTelegramMessage(
      chatId,
      flujo === FLUJO_NOTA_ENTREGA
        ? '📄 <b>Nota de entrega con IA</b>\n\n📷 Envíe <b>primero la foto</b> de la nota. La IA leerá proveedor, número y artículos; después elige obra y almacén.\n\n<code>/cancelar</code> para salir.'
        : '🧾 <b>Ingreso manual de factura</b>\n\n📷 Envíe <b>primero la foto</b> de la factura. La IA leerá proveedor, número y artículos; después elige obra y almacén.\n\n<code>/cancelar</code> para salir.',
      { parse_mode: 'HTML' },
    );
    return;
  }
  await aplicarMetadataFlujoRecepcionCampo(supabase, chatId, {
    flujo,
    proyectoId: null,
    extra: extraMeta,
  });
  const intro =
    extraMeta?.ingreso_ocr_auto && flujo === FLUJO_INGRESO_FACTURA_MANUAL
      ? '🤖 <b>Ingreso automático de factura</b> (<code>/ingreso</code>)\n\n' + FLUJO_PASOS_FACTURA_AUTO
      : mensajeInicioFlujo(flujo);
  await sendTelegramMessage(chatId, intro, { parse_mode: 'HTML' });
  await enviarPickerProyectosTelegram(supabase, chatId, pickerModo);
}

export async function manejarComandoIngresoManualTelegram(
  supabase: SupabaseClient,
  chatId: string,
): Promise<void> {
  await iniciarFlujoRecepcionCampo(supabase, chatId, FLUJO_INGRESO_MANUAL, 'ingreso_manual');
}

/** /ingreso → Ingreso automático de factura (OCR depositario → almacén + contabilidad). */
export async function manejarComandoIngresoFacturaOcrAutomaticoTelegram(
  supabase: SupabaseClient,
  chatId: string,
): Promise<void> {
  await iniciarFlujoRecepcionCampo(
    supabase,
    chatId,
    FLUJO_INGRESO_FACTURA_MANUAL,
    'ingreso_factura_manual',
    { ingreso_ocr_auto: true },
  );
}

/** /ingreso → Ingreso manual de factura: obra, almacén, proveedor, Nº factura, materiales. */
export async function manejarComandoIngresoFacturaManualTelegram(
  supabase: SupabaseClient,
  chatId: string,
): Promise<void> {
  await iniciarFlujoRecepcionCampo(
    supabase,
    chatId,
    FLUJO_INGRESO_FACTURA_MANUAL,
    'ingreso_factura_manual',
  );
}

/** Ingreso sin nota: mismo flujo guiado en Telegram que factura manual (tipo emergencia en stock). */
/** Factura manual sin IA: sin foto; se escriben proveedor, número y materiales. */
export async function manejarComandoIngresoFacturaSinIaTelegram(
  supabase: SupabaseClient,
  chatId: string,
): Promise<void> {
  await iniciarFlujoRecepcionCampo(
    supabase,
    chatId,
    FLUJO_INGRESO_FACTURA_MANUAL,
    'ingreso_factura_manual',
    { sin_ia: true },
  );
}

export async function manejarComandoIngresoSinNotaTelegram(
  supabase: SupabaseClient,
  chatId: string,
): Promise<void> {
  if (await esChatComprador(supabase, chatId)) {
    await sendTelegramMessage(chatId, MENSAJE_NO_DISPONIBLE_COMPRADOR, { parse_mode: 'HTML' });
    return;
  }
  await iniciarFlujoRecepcionCampo(supabase, chatId, FLUJO_EMERGENCIA, 'emergencia');
}

/** Nota de entrega sin factura: mismo flujo estructurado con registro de stock inmediato. */
/** Nota de entrega con IA (depositario): foto primero, luego obra, almacén y líneas. */
export async function manejarComandoNotaEntregaIaTelegram(
  supabase: SupabaseClient,
  chatId: string,
): Promise<void> {
  await iniciarFlujoRecepcionCampo(supabase, chatId, FLUJO_NOTA_ENTREGA, 'nota_entrega', {
    con_ia: true,
  });
}

export async function manejarComandoNotaEntregaTelegram(
  supabase: SupabaseClient,
  chatId: string,
): Promise<void> {
  // Comprador: solo precarga la nota por foto; el ingreso al almacén lo hace el depositario.
  if (await esChatCargaComprador(supabase, chatId)) {
    await sendTelegramMessage(
      chatId,
      '📄 <b>Nota de entrega</b>\n\nElija la obra. Luego envíe la foto de la nota.',
      { parse_mode: 'HTML' },
    );
    await enviarPickerProyectosTelegram(supabase, chatId, 'nota_entrega');
    return;
  }
  await iniciarFlujoRecepcionCampo(supabase, chatId, FLUJO_NOTA_ENTREGA, 'nota_entrega');
}

/** Emergencia sin papeles: mismo flujo guiado, tipo emergencia en recepción de campo. */
export async function manejarComandoEmergenciaTelegram(
  supabase: SupabaseClient,
  chatId: string,
): Promise<void> {
  if (await esChatComprador(supabase, chatId)) {
    await sendTelegramMessage(chatId, MENSAJE_EMERGENCIA_NO_COMPRADOR);
    return;
  }
  await iniciarFlujoRecepcionCampo(supabase, chatId, FLUJO_EMERGENCIA, 'emergencia');
}

/** /ingreso → préstamo o transferencia recibida en almacén (sin compra). */
export async function manejarComandoPrestamoIngresoTelegram(
  supabase: SupabaseClient,
  chatId: string,
): Promise<void> {
  if (await esChatComprador(supabase, chatId)) {
    await sendTelegramMessage(chatId, MENSAJE_NO_DISPONIBLE_COMPRADOR, { parse_mode: 'HTML' });
    return;
  }
  await aplicarMetadataFlujoRecepcionCampo(supabase, chatId, {
    flujo: FLUJO_EMERGENCIA,
    proyectoId: null,
    extra: { naturaleza: 'prestamo' },
  });
  await sendTelegramMessage(chatId, MENSAJE_INICIO_PRESTAMO, { parse_mode: 'HTML' });
  await enviarPickerProyectosTelegram(supabase, chatId, 'emergencia');
}

/** Ingreso manual de factura: primero se recibe la foto; la lectura IA ocurre tras elegir obra y almacén. */
async function recibirFotoInicialIngreso(params: {
  supabase: SupabaseClient;
  chatId: string;
  userId: string;
  username?: string | null;
  buffer: Buffer;
  mimeType: string;
  ext: string;
  fileName?: string;
}): Promise<boolean> {
  const storagePath = `recepciones-campo/telegram-factura-inicial-${params.chatId}/${Date.now()}.${params.ext}`;
  const { error: upErr } = await params.supabase.storage
    .from(PROCUREMENT_DOCUMENTS_BUCKET)
    .upload(storagePath, params.buffer, { contentType: params.mimeType, upsert: false });
  if (upErr) {
    await sendTelegramMessage(params.chatId, '❌ No se pudo guardar la foto.', { parse_mode: 'HTML' });
    return true;
  }
  const estado = await getTelegramEstado(params.supabase, params.chatId);
  await patchMeta(params.supabase, params.chatId, estado, {
    paso: 'almacen',
    foto_inicial: true,
    soporte_storage_path: storagePath,
    soporte_file_name: params.fileName ?? `factura.${params.ext}`,
    soporte_mime_type: params.mimeType,
    fotos_storage_paths: [storagePath],
    telegram_user_id: params.userId,
    telegram_username: params.username ?? null,
  });
  await sendTelegramMessage(
    params.chatId,
    '📷 Foto recibida. Ahora elija la <b>obra</b> de la factura.',
    { parse_mode: 'HTML' },
  );
  const modoObra = meta(estado).flujo === FLUJO_NOTA_ENTREGA ? 'nota_entrega' : 'ingreso_factura_manual';
  await enviarPickerProyectosTelegram(params.supabase, params.chatId, modoObra);
  return true;
}

/** Lee la foto guardada (proveedor, número y artículos) y continúa con lo que falte. */
async function leerFotoInicialIngreso(
  supabase: SupabaseClient,
  chatId: string,
  estado: TelegramEstado,
): Promise<void> {
  const m = meta(estado);
  const storagePath = m.soporte_storage_path;
  const proyectoId = estado.proyecto_id;
  if (!storagePath || !proyectoId) {
    await sendTelegramMessage(
      chatId,
      '⚠️ Falta la foto o la obra. Use <code>/cancelar</code> y vuelva a empezar.',
      { parse_mode: 'HTML' },
    );
    return;
  }

  await sendTelegramMessage(chatId, '🤖 Leyendo la factura…', { parse_mode: 'HTML' });

  let proveedorOcr = '';
  let numDoc: string | undefined;
  const lineasOcr: OcrLineaPendienteIngreso[] = [];
  let avisoSinResolver: string | undefined;
  try {
    const { data: blob, error: dlErr } = await supabase.storage
      .from(PROCUREMENT_DOCUMENTS_BUCKET)
      .download(storagePath);
    if (dlErr || !blob) throw new Error(dlErr?.message ?? 'No se pudo abrir la foto');
    const buffer = Buffer.from(await blob.arrayBuffer());
    const { data: extracted } = await extractPurchaseInvoiceFromFile({
      buffer,
      mimeType: m.soporte_mime_type ?? 'image/jpeg',
      fileName: m.soporte_file_name ?? 'factura.jpg',
    });
    proveedorOcr = String(extracted.supplier_name ?? '').trim();
    const numLeido = String(extracted.invoice_number ?? '').trim();
    numDoc = numLeido && numLeido.toUpperCase() !== 'S/N' ? numLeido : undefined;
    const mapeo = await mapearItemsOcrAPendientes(supabase, extracted.items ?? [], proyectoId);
    lineasOcr.push(...mapeo.lineas);
    avisoSinResolver =
      mapeo.sinResolver > 0
        ? `${mapeo.sinResolver} artículo(s) no se vincularon al catálogo; podrá buscarlos o agregarlos.`
        : undefined;
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Error OCR';
    await sendTelegramMessage(
      chatId,
      `❌ No se pudo leer la factura.\n${escHtml(msg)}\n\nSe continúa con carga manual.`,
      { parse_mode: 'HTML' },
    );
  }

  await patchMeta(supabase, chatId, estado, {
    ...(m.proveedor_nombre?.trim() || !proveedorOcr ? {} : { proveedor_nombre: proveedorOcr }),
    ...(numDoc ? { num_doc: numDoc } : {}),
    ocr_lineas_pendientes: lineasOcr,
    ocr_aviso_sin_resolver: avisoSinResolver,
  });

  const fresco = await getTelegramEstado(supabase, chatId);
  const mf = meta(fresco);
  if (numDoc || lineasOcr.length) {
    await sendTelegramMessage(
      chatId,
      '✅ <b>Factura leída</b>' +
        (numDoc ? `\n📄 Nº <code>${escHtml(numDoc)}</code>` : '') +
        (lineasOcr.length ? `\n📦 ${lineasOcr.length} artículo(s) detectado(s).` : ''),
      { parse_mode: 'HTML' },
    );
  }

  if (!mf.proveedor_nombre?.trim()) {
    await enviarPickerProveedorIngresoManual(
      supabase,
      chatId,
      proyectoId,
      mf.ubicacion_nombre ?? 'Almacén',
    );
    return;
  }
  await continuarTrasProveedorFotoInicial(supabase, chatId, fresco);
}

/** Tras proveedor en el flujo con foto: pide Nº solo si la IA no lo leyó; luego las líneas. */
async function continuarTrasProveedorFotoInicial(
  supabase: SupabaseClient,
  chatId: string,
  estado: TelegramEstado,
): Promise<void> {
  const m = meta(estado);
  if (m.num_doc?.trim()) {
    await iniciarSiguienteLineaOcrPendiente(supabase, chatId, estado);
    return;
  }
  await patchMeta(supabase, chatId, estado, { paso: 'num_doc' });
  await sendTelegramMessage(
    chatId,
    `🏢 Proveedor: <b>${escHtml(m.proveedor_nombre ?? '')}</b>\n\n📄 Escribe el <b>número de factura</b> (<code>S/N</code> si no hay):`,
    { parse_mode: 'HTML' },
  );
}

export async function prepararIngresoManualTrasObra(
  supabase: SupabaseClient,
  chatId: string,
  proyectoId: string,
  flujo: FlujoRecepcionCampoTelegram = FLUJO_INGRESO_MANUAL,
): Promise<void> {
  const nombre = (await nombreProyectoTelegram(supabase, proyectoId)) ?? 'Obra';
  await asegurarUbicacionObra(supabase, proyectoId, nombre);
  try {
    await asegurarAlmacenObra(supabase, proyectoId, nombre);
  } catch (e) {
    console.warn(
      '[telegram] no se pudo asegurar almacén de obra:',
      e instanceof Error ? e.message : String(e),
    );
  }
  const estadoPrev = await getTelegramEstado(supabase, chatId);
  const prevMeta = meta(estadoPrev);
  const { entidad_id, entidad_nombre } = await resolverEntidadMetadataProyecto(supabase, proyectoId);
  const fotoInicial =
    (flujo === FLUJO_INGRESO_FACTURA_MANUAL || flujo === FLUJO_NOTA_ENTREGA) &&
    prevMeta.foto_inicial === true;
  await aplicarMetadataFlujoRecepcionCampo(supabase, chatId, {
    flujo,
    proyectoId,
    entidad_id,
    entidad_nombre,
    extra: fotoInicial
      ? {
          foto_inicial: true,
          soporte_storage_path: prevMeta.soporte_storage_path,
          soporte_file_name: prevMeta.soporte_file_name,
          soporte_mime_type: prevMeta.soporte_mime_type,
          fotos_storage_paths: prevMeta.fotos_storage_paths ?? [],
          telegram_user_id: prevMeta.telegram_user_id,
          telegram_username: prevMeta.telegram_username ?? null,
        }
      : flujo === FLUJO_INGRESO_FACTURA_MANUAL &&
          prevMeta.flujo === FLUJO_INGRESO_FACTURA_MANUAL &&
          prevMeta.ingreso_ocr_auto
        ? { ingreso_ocr_auto: true }
        : undefined,
  });
  // Una sola ubicación de almacén en la obra: se usa sin preguntar, en cualquier flujo.
  const almacenes = await listarUbicacionesParaSelector(supabase, {
    proyectoId,
    soloAlmacenes: true,
  });
  if (almacenes.length === 1) {
    const unico = almacenes[0];
    await sendTelegramMessage(
      chatId,
      `✅ Almacén: <b>${escHtml(String(unico.nombre))}</b> (único de la obra)`,
      { parse_mode: 'HTML' },
    );
    await continuarTrasAlmacenIngreso(
      supabase,
      chatId,
      await getTelegramEstado(supabase, chatId),
      proyectoId,
      unico.id,
      String(unico.nombre),
    );
    return;
  }
  await enviarPickerAlmacenIngresoManual(supabase, chatId, proyectoId, nombre, 0, entidad_nombre);
}

export async function prepararNotaEntregaIngresoTrasObra(
  supabase: SupabaseClient,
  chatId: string,
  proyectoId: string,
): Promise<void> {
  if (await esChatCargaComprador(supabase, chatId)) {
    await prepararPrecargaNotaComprador(supabase, chatId, proyectoId);
    return;
  }

  // Notas que compras ya precargó para esta obra (el depositario elige una o sigue manual).
  const pendientes = await listarNotasPrecargadasPendientes(supabase, proyectoId);
  if (pendientes.length) {
    const rows = pendientes.map((n) => [
      {
        text: `📥 ${n.proveedor_nombre || 'Proveedor'} · #${n.num_doc} (${n.lineas.length})`,
        callback_data: `${PREFIX}np:${n.id}`,
      },
    ]);
    await sendTelegramMessage(
      chatId,
      '📋 <b>Notas precargadas por compras</b> para esta obra:',
      { parse_mode: 'HTML', reply_markup: { inline_keyboard: rows } },
    );
  }

  await prepararIngresoManualTrasObra(supabase, chatId, proyectoId, FLUJO_NOTA_ENTREGA);
}

/** Carga una nota precargada en el flujo del depositario: el stock solo sube al confirmar. */
async function cargarNotaPrecargadaEnFlujo(
  supabase: SupabaseClient,
  chatId: string,
  estado: TelegramEstado,
  notaId: string,
): Promise<void> {
  const nota = await obtenerNotaPrecargada(supabase, notaId);
  if (!nota || nota.estado !== 'pendiente' || nota.proyecto_id !== estado.proyecto_id) {
    await sendTelegramMessage(chatId, '⚠️ Esa nota ya no está pendiente.', { parse_mode: 'HTML' });
    return;
  }

  const { conMaterial, sinMaterial } = separarLineasPrecarga(nota.lineas);
  if (sinMaterial.length) {
    await sendTelegramMessage(
      chatId,
      '⚠️ Esta nota tiene líneas sin material vinculado. Compras debe resolverlas antes del ingreso.',
      { parse_mode: 'HTML' },
    );
    return;
  }
  if (!conMaterial.length) {
    await sendTelegramMessage(
      chatId,
      '⚠️ Ninguna línea de esa nota tiene material vinculado. Regístrela a mano.',
      { parse_mode: 'HTML' },
    );
    return;
  }

  const lineas: LineaIngresoManualDraft[] = conMaterial.map((l) => ({
    material_id: l.material_id as string,
    material_nombre: l.material_nombre ?? l.descripcion,
    unidad: l.unidad,
    cantidad: Number(l.cantidad),
    forma_ingreso: 'con_nota',
  }));

  await patchMeta(supabase, chatId, estado, {
    precarga_id: nota.id,
    proveedor_nombre: nota.proveedor_nombre,
    num_doc: nota.num_doc,
    lineas,
    soporte_storage_path: nota.soporte_storage_path ?? undefined,
    soporte_file_name: nota.soporte_file_name ?? undefined,
    soporte_mime_type: nota.soporte_mime_type ?? undefined,
    fotos_storage_paths: nota.soporte_storage_path ? [nota.soporte_storage_path] : undefined,
  });

  await sendTelegramMessage(
    chatId,
    `📥 Precarga cargada: <b>${escHtml(nota.proveedor_nombre)}</b> · #${escHtml(nota.num_doc)} ` +
      `(${lineas.length} línea(s)).\n\nElija el <b>almacén</b> donde entró la mercancía:`,
    { parse_mode: 'HTML' },
  );
  const nombreObra = (await nombreProyectoTelegram(supabase, nota.proyecto_id)) ?? 'Obra';
  await enviarPickerAlmacenIngresoManual(
    supabase,
    chatId,
    nota.proyecto_id,
    nombreObra,
    0,
    meta(estado).entidad_nombre,
  );
}

export async function prepararEmergenciaIngresoTrasObra(
  supabase: SupabaseClient,
  chatId: string,
  proyectoId: string,
): Promise<void> {
  await prepararIngresoManualTrasObra(supabase, chatId, proyectoId, FLUJO_EMERGENCIA);
}

export async function prepararIngresoFacturaManualTrasObra(
  supabase: SupabaseClient,
  chatId: string,
  proyectoId: string,
): Promise<void> {
  await prepararIngresoManualTrasObra(supabase, chatId, proyectoId, FLUJO_INGRESO_FACTURA_MANUAL);
}

async function enviarPickerAlmacenIngresoManual(
  supabase: SupabaseClient,
  chatId: string,
  proyectoId: string,
  nombreObra: string,
  page = 0,
  entidadNombre?: string | null,
): Promise<void> {
  try {
    await asegurarAlmacenObra(supabase, proyectoId, nombreObra);
  } catch (e) {
    console.warn(
      '[telegram] no se pudo asegurar almacén de obra:',
      e instanceof Error ? e.message : String(e),
    );
  }
  const ubicaciones = await listarUbicacionesParaSelector(supabase, {
    proyectoId,
    soloAlmacenes: true,
  });

  if (!ubicaciones.length) {
    await sendTelegramMessage(chatId, MENSAJE_OBRA_SIN_ALMACEN_TELEGRAM, {
      parse_mode: 'HTML',
    });
    return;
  }

  const totalPages = Math.max(1, Math.ceil(ubicaciones.length / PAGE_SIZE));
  const safePage = Math.min(Math.max(0, page), totalPages - 1);
  const slice = ubicaciones.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);
  const byId = new Map(ubicaciones.map((u) => [u.id, u]));

  const buttons: Array<Array<{ text: string; callback_data: string }>> = slice.map((u) => {
    let nivel = 0;
    let pid = u.ubicacion_padre_id;
    while (pid && nivel < 5) {
      nivel += 1;
      pid = byId.get(pid)?.ubicacion_padre_id;
    }
    return [
      {
        text: truncar(etiquetaUbicacionSelector(u, nivel)),
        callback_data: `${PREFIX}ub:${u.id}`,
      },
    ];
  });

  if (totalPages > 1) {
    const nav: Array<{ text: string; callback_data: string }> = [];
    if (safePage > 0) nav.push({ text: '◀', callback_data: `${PREFIX}ubp:${safePage - 1}` });
    nav.push({ text: `${safePage + 1}/${totalPages}`, callback_data: `${PREFIX}ubp:${safePage}` });
    if (safePage < totalPages - 1) nav.push({ text: '▶', callback_data: `${PREFIX}ubp:${safePage + 1}` });
    buttons.push(nav);
  }

  const entidadLine = entidadNombre?.trim()
    ? `\n🏢 Entidad: <b>${escHtml(entidadNombre.trim())}</b>`
    : '';
  const estado = await getTelegramEstado(supabase, chatId);
  const pasoAlmacen = flujoTelegramCompletoEnBot(flujoActivo(estado)) ? '2️⃣ ' : '';
  const tituloAlmacen = flujoTelegramCompletoEnBot(flujoActivo(estado))
    ? `${pasoAlmacen}<b>Elige el almacén de ingreso</b>`
    : '🏭 <b>Elige el almacén de ingreso</b>';

  await sendTelegramMessage(
    chatId,
    `${tituloAlmacen}\nObra: <b>${escHtml(nombreObra)}</b>${entidadLine}`,
    { parse_mode: 'HTML', reply_markup: { inline_keyboard: buttons } },
  );
}

function promptNumDocTrasProveedor(
  flujo: FlujoRecepcionCampoTelegram | undefined,
  proveedorNombre: string,
  ingresoOcrAuto?: boolean,
): string {
  const prov = escHtml(proveedorNombre);
  if (ingresoOcrAuto && flujo === FLUJO_INGRESO_FACTURA_MANUAL) {
    return (
      `🏢 Proveedor: <b>${prov}</b>\n\n` +
      '4️⃣ Envíe <b>foto o PDF</b> de la factura (IA leerá número y artículos).\n\n' +
      'También puede escribir el <b>número de factura</b> (<code>S/N</code> si no hay) para cargar artículos manualmente.'
    );
  }
  if (flujo === FLUJO_INGRESO_FACTURA_MANUAL) {
    return `🏢 Proveedor: <b>${prov}</b>\n\n4️⃣ 📄 Escribe el <b>número de factura</b> (<code>S/N</code> si no hay):`;
  }
  if (flujo === FLUJO_NOTA_ENTREGA) {
    return `🏢 Proveedor: <b>${prov}</b>\n\n4️⃣ 📄 Escribe el <b>número de la nota de entrega</b> (<code>S/N</code> si no hay):`;
  }
  if (flujo === FLUJO_EMERGENCIA) {
    return `🏢 Proveedor: <b>${prov}</b>\n\n4️⃣ 📄 Escribe una <b>referencia</b> del ingreso (<code>S/N</code> si no hay documento):`;
  }
  return `🏢 Proveedor: <b>${prov}</b>\n\n📄 Escribe el <b>número o referencia</b> (<code>S/N</code> si no hay):`;
}

async function avanzarTrasProveedor(
  supabase: SupabaseClient,
  chatId: string,
  estado: TelegramEstado,
  params: {
    proveedorNombre: string;
    proveedorId?: string | null;
    telegramUserId?: string;
    telegramUsername?: string | null;
  },
): Promise<void> {
  const flujo = flujoActivo(estado);
  const m = meta(estado);
  if (m.foto_inicial && (flujo === FLUJO_INGRESO_FACTURA_MANUAL || flujo === FLUJO_NOTA_ENTREGA)) {
    await patchMeta(supabase, chatId, estado, {
      proveedor_nombre: params.proveedorNombre.trim(),
      proveedor_id: params.proveedorId?.trim() || undefined,
      telegram_user_id: params.telegramUserId,
      telegram_username: params.telegramUsername ?? null,
    });
    await continuarTrasProveedorFotoInicial(supabase, chatId, await getTelegramEstado(supabase, chatId));
    return;
  }
  const pasoSiguiente =
    m.ingreso_ocr_auto && flujo === FLUJO_INGRESO_FACTURA_MANUAL ? 'ocr_factura' : 'num_doc';

  await patchMeta(supabase, chatId, estado, {
    paso: pasoSiguiente,
    proveedor_nombre: params.proveedorNombre.trim(),
    proveedor_id: params.proveedorId?.trim() || undefined,
    telegram_user_id: params.telegramUserId,
    telegram_username: params.telegramUsername ?? null,
  });
  await sendTelegramMessage(
    chatId,
    promptNumDocTrasProveedor(flujo, params.proveedorNombre, m.ingreso_ocr_auto),
    { parse_mode: 'HTML' },
  );
}

async function iniciarSiguienteLineaOcrPendiente(
  supabase: SupabaseClient,
  chatId: string,
  estado: TelegramEstado,
): Promise<void> {
  const m = meta(estado);
  const pendientes = m.ocr_lineas_pendientes ?? [];

  if (!pendientes.length) {
    const lineas = m.lineas ?? [];
    const avisoOcr = m.ocr_aviso_sin_resolver?.trim();
    if (!lineas.length) {
      await patchMeta(supabase, chatId, estado, {
        paso: 'material',
        ocr_aviso_sin_resolver: undefined,
      });
      const msg = avisoOcr
        ? `⚠️ ${avisoOcr}\n\n5️⃣ Elija artículos manualmente:`
        : '5️⃣ Elige artículo del catálogo de la obra o agrega material nuevo:';
      await sendTelegramMessage(chatId, msg, { parse_mode: 'HTML' });
      if (estado.proyecto_id) {
        await enviarPickerMaterialIngresoManual(supabase, chatId, estado.proyecto_id);
      }
      return;
    }
    if (avisoOcr) {
      await sendTelegramMessage(chatId, `⚠️ ${avisoOcr}`, { parse_mode: 'HTML' });
      await patchMeta(supabase, chatId, estado, { ocr_aviso_sin_resolver: undefined });
    }
    await preguntarMasLineas(supabase, chatId, lineas.length);
    return;
  }

  const totalOcr = (m.lineas?.length ?? 0) + pendientes.length;
  const idx = (m.lineas?.length ?? 0) + 1;
  const head = pendientes[0];

  if (!m.ocr_resumen_mostrado) {
    await sendTelegramMessage(chatId, textoResumenLineasOcr(pendientes), { parse_mode: 'HTML' });
  }

  await patchMeta(supabase, chatId, estado, {
    ocr_resumen_mostrado: true,
    paso: 'ocr_resumen',
    draft_material_id: head.material_id || undefined,
    draft_material_nombre: head.material_nombre,
    draft_unidad: head.unidad,
    draft_cantidad: head.cantidad,
    ocr_texto_leido: head.texto_leido,
    ocr_reemplazando: undefined,
  });

  const qtyHint =
    (head.cantidades?.length ? head.cantidades : [{ etiqueta: `${head.cantidad} ${head.unidad}` }])
      .map((c) => c.etiqueta)
      .join(' · ');
  const catalogo = head.material_id
    ? escHtml(head.material_nombre)
    : '<i>sin match en catálogo</i>';

  await sendTelegramMessage(
    chatId,
    `Línea ${idx} de ${totalOcr}:\n` +
      `Leído: «${escHtml(head.texto_leido || head.material_nombre)}»\n` +
      `Catálogo: ${catalogo}\n` +
      `Cantidad: <b>${escHtml(qtyHint)}</b>`,
    { parse_mode: 'HTML', reply_markup: tecladoRevisionLineaOcr(head) },
  );
}

async function continuarTrasNumDocIngreso(
  supabase: SupabaseClient,
  chatId: string,
  estado: TelegramEstado,
  numDoc: string,
): Promise<void> {
  if (meta(estado).foto_inicial) {
    await patchMeta(supabase, chatId, estado, { num_doc: numDoc });
    await iniciarSiguienteLineaOcrPendiente(supabase, chatId, await getTelegramEstado(supabase, chatId));
    return;
  }
  await patchMeta(supabase, chatId, estado, { paso: 'material', num_doc: numDoc });
  const flujoMat = flujoActivo(estado);
  const etiquetaDoc =
    flujoMat === FLUJO_INGRESO_FACTURA_MANUAL
      ? 'Factura'
      : flujoMat === FLUJO_NOTA_ENTREGA
        ? 'Nota'
        : 'Ref.';
  const promptMat = flujoTelegramCompletoEnBot(flujoMat)
    ? `📄 ${etiquetaDoc}: <b>${numDoc}</b>\n\n5️⃣ Elige artículo del catálogo de la obra o agrega material nuevo:`
    : `📄 Ref.: <b>${numDoc}</b>\n\nElige el material del catálogo o crea uno nuevo:`;
  await sendTelegramMessage(chatId, promptMat, { parse_mode: 'HTML' });
  if (estado.proyecto_id) {
    await enviarPickerMaterialIngresoManual(supabase, chatId, estado.proyecto_id);
  }
}

async function enviarPickerProveedorIngresoManual(
  supabase: SupabaseClient,
  chatId: string,
  proyectoId: string,
  ubicacionNombre: string,
  page = 0,
): Promise<void> {
  const estado = await getTelegramEstado(supabase, chatId);
  await patchMeta(supabase, chatId, estado, { paso: 'proveedor' });

  const proveedores = await listarProveedoresSugeridosIngreso(supabase, proyectoId);
  const totalPages = Math.max(1, Math.ceil(proveedores.length / PAGE_SIZE));
  const safePage = Math.min(Math.max(0, page), totalPages - 1);
  const slice = proveedores.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);

  const buttons: Array<Array<{ text: string; callback_data: string }>> = slice.map((p) => [
    {
      text: truncar(`🏢 ${p.nombre}`),
      callback_data: p.empresasId
        ? `${PREFIX}prve:${p.empresasId}`
        : `${PREFIX}prvk:${p.key}`,
    },
  ]);

  if (totalPages > 1) {
    const nav: Array<{ text: string; callback_data: string }> = [];
    if (safePage > 0) nav.push({ text: '◀', callback_data: `${PREFIX}prvp:${safePage - 1}` });
    nav.push({ text: `${safePage + 1}/${totalPages}`, callback_data: `${PREFIX}prvp:${safePage}` });
    if (safePage < totalPages - 1) nav.push({ text: '▶', callback_data: `${PREFIX}prvp:${safePage + 1}` });
    buttons.push(nav);
  }

  buttons.push([{ text: '✏️ Escribir otro proveedor', callback_data: `${PREFIX}prv:otro` }]);

  const listaHint = proveedores.length
    ? 'Elige un proveedor de la lista o escribe otro nombre.'
    : 'No hay proveedores precargados. Escribe el nombre del proveedor.';

  await sendTelegramMessage(
    chatId,
    `✅ Almacén: <b>${escHtml(ubicacionNombre)}</b>\n\n` +
      `3️⃣ <b>Proveedor</b>: ${listaHint}`,
    { parse_mode: 'HTML', reply_markup: { inline_keyboard: buttons } },
  );
}

async function resolverDepositIdDesdeUbicacion(
  supabase: SupabaseClient,
  ubicacionId: string | undefined,
): Promise<string | null> {
  const ubId = ubicacionId?.trim();
  if (!ubId) return null;
  const { data } = await supabase
    .from('inv_ubicaciones')
    .select('deposit_id')
    .eq('id', ubId)
    .maybeSingle();
  return data?.deposit_id ? String(data.deposit_id) : null;
}

async function enviarPickerCategoriaMaterialIngreso(
  supabase: SupabaseClient,
  chatId: string,
  materialNombre: string,
): Promise<void> {
  const estado = await getTelegramEstado(supabase, chatId);
  await patchMeta(supabase, chatId, estado, { paso: 'categoria' });

  const categorias = await asegurarCategoriasCompraSugeridas(supabase);
  if (!categorias.length) {
    await sendTelegramMessage(
      chatId,
      '⚠️ No hay categorías de material configuradas. Créelas en la app web.',
      { parse_mode: 'HTML' },
    );
    return;
  }

  const buttons: Array<Array<{ text: string; callback_data: string }>> = categorias.map((c) => [
    {
      text: truncar(c.name, 40),
      callback_data: `${PREFIX}cat:${c.id}`,
    },
  ]);
  buttons.push([{ text: '⏭ Omitir categoría', callback_data: `${PREFIX}cat:skip` }]);

  await sendTelegramMessage(
    chatId,
    `5️⃣ 📂 <b>Categoría del material nuevo</b>\n«${escHtml(truncar(materialNombre, 40))}»\n\nElige la categoría u omite:`,
    { parse_mode: 'HTML', reply_markup: { inline_keyboard: buttons } },
  );
}

async function promptCantidadMaterialDraft(
  supabase: SupabaseClient,
  chatId: string,
  params: { nombre: string; unidad: string; creado?: boolean },
): Promise<void> {
  const estado = await getTelegramEstado(supabase, chatId);
  await patchMeta(supabase, chatId, estado, { paso: 'cantidad' });

  const m = meta(estado);
  const pasoCantidad = flujoTelegramCompletoEnBot(m.flujo) ? '6️⃣ ' : '';
  const extra = params.creado
    ? '\n\nℹ️ Material nuevo agregado al catálogo de la obra.'
    : '';
  const sugerida = m.draft_cantidad;
  const hintSugerida =
    sugerida && Number(sugerida) > 0
      ? `\n\n🤖 Cantidad detectada: <b>${sugerida}</b> — confirme escribiendo el mismo número o indique otra.`
      : '';

  await sendTelegramMessage(
    chatId,
    `${pasoCantidad}🔢 Indique la <b>cantidad</b> de «${escHtml(params.nombre)}» (${escHtml(params.unidad)}):${extra}${hintSugerida}`,
    { parse_mode: 'HTML' },
  );
}

async function usarMaterialEnDraft(
  supabase: SupabaseClient,
  chatId: string,
  params: {
    materialId?: string;
    nombre: string;
    unidad: string;
    creado?: boolean;
  },
): Promise<void> {
  const estado = await getTelegramEstado(supabase, chatId);
  await patchMeta(supabase, chatId, estado, {
    draft_material_id: params.materialId,
    draft_material_nombre: params.nombre,
    draft_unidad: params.unidad,
    draft_nombre_nuevo: undefined,
    draft_category_id: undefined,
    draft_category_nombre: undefined,
  });

  if (debePedirCategoriaMaterialIngreso(meta(estado).flujo, params.creado === true)) {
    await enviarPickerCategoriaMaterialIngreso(supabase, chatId, params.nombre);
    return;
  }

  await promptCantidadMaterialDraft(supabase, chatId, params);
}

async function aplicarCategoriaMaterialDraft(
  supabase: SupabaseClient,
  chatId: string,
  estado: TelegramEstado,
  categoryId: string,
  categoryNombre: string,
): Promise<void> {
  const m = meta(estado);
  await patchMeta(supabase, chatId, estado, {
    draft_category_id: categoryId,
    draft_category_nombre: categoryNombre,
  });

  const materialId = m.draft_material_id?.trim();
  if (materialId && flujoTelegramCompletoEnBot(m.flujo)) {
    const hoy = new Date().toISOString().slice(0, 10);
    const depositId = await resolverDepositIdDesdeUbicacion(supabase, m.ubicacion_id);
    await actualizarMaterialExistenteCompra(supabase, materialId, {
      unitPrice: 0,
      purchaseDate: hoy,
      proyectoId: estado.proyecto_id ?? undefined,
      depositId,
      categoryId,
      entidadId: m.entidad_id,
    });
  }

  const nombre = m.draft_material_nombre ?? m.draft_nombre_nuevo ?? 'Material';
  const unidad = m.draft_unidad ?? 'UND';
  await promptCantidadMaterialDraft(supabase, chatId, { nombre, unidad });
}

async function asegurarMaterialDraftIdParaCantidad(
  supabase: SupabaseClient,
  chatId: string,
  estado: TelegramEstado,
): Promise<TelegramEstado> {
  const m = meta(estado);
  if (m.draft_material_id?.trim()) return estado;
  if (!m.draft_nombre_nuevo?.trim() || !estado.proyecto_id) return estado;

  const material = await crearOResolverMaterialObra(supabase, {
    proyectoId: estado.proyecto_id,
    nombre: m.draft_nombre_nuevo,
    unidad: m.draft_unidad ?? 'UND',
    ubicacionId: m.ubicacion_id,
    entidadId: m.entidad_id,
    categoryId: m.draft_category_id,
  });

  await patchMeta(supabase, chatId, estado, {
    draft_material_id: material.id,
    draft_material_nombre: material.nombre,
    draft_unidad: material.unidad,
    draft_nombre_nuevo: undefined,
  });
  return getTelegramEstado(supabase, chatId);
}

async function crearOResolverMaterialObra(
  supabase: SupabaseClient,
  params: {
    proyectoId: string;
    nombre: string;
    unidad: string;
    ubicacionId?: string;
    entidadId?: string | null;
    categoryId?: string | null;
  },
): Promise<{ id: string; nombre: string; unidad: string; creado: boolean }> {
  const nombre = params.nombre.trim();
  const unidad = normalizarCodigoUnidad(params.unidad);
  const hoy = new Date().toISOString().slice(0, 10);
  const depositId = await resolverDepositIdDesdeUbicacion(supabase, params.ubicacionId);

  const existente = await resolverMaterialParaLineaCompra(supabase, {
    description: nombre,
    proyectoId: params.proyectoId,
  });
  if (existente) {
    await actualizarMaterialExistenteCompra(supabase, existente.id, {
      unitPrice: 0,
      purchaseDate: hoy,
      proyectoId: params.proyectoId,
      depositId,
      categoryId: params.categoryId ?? existente.category_id,
      entidadId: params.entidadId,
    });
    const { data: row } = await supabase
      .from('global_inventory')
      .select('unit')
      .eq('id', existente.id)
      .maybeSingle();
    return {
      id: existente.id,
      nombre: existente.name,
      unidad: String(row?.unit ?? unidad).trim() || unidad,
      creado: false,
    };
  }

  const id = await crearMaterialParaLineaCompra(supabase, {
    descripcion: nombre,
    unidad,
    precio_unitario: 0,
    fecha: hoy,
    proyectoId: params.proyectoId,
    depositId,
    categoryId: params.categoryId,
    entidadId: params.entidadId,
  });

  return { id, nombre, unidad, creado: true };
}

function botonAgregarMaterialNuevo(): { text: string; callback_data: string } {
  return { text: '➕ Agregar material nuevo', callback_data: `${PREFIX}mat:nuevo` };
}

async function enviarPickerUnidadMaterialNuevo(
  supabase: SupabaseClient,
  chatId: string,
  nombreMaterial: string,
): Promise<void> {
  await patchMeta(
    supabase,
    chatId,
    await getTelegramEstado(supabase, chatId),
    { paso: 'material_nuevo_unidad', draft_nombre_nuevo: nombreMaterial },
  );

  const comunes = UNIDADES_MEDIDA_DEFAULT.slice(0, 8);
  const rows: Array<Array<{ text: string; callback_data: string }>> = [];
  for (let i = 0; i < comunes.length; i += 2) {
    const par = comunes.slice(i, i + 2).map((u) => ({
      text: `${u.code} · ${u.name}`,
      callback_data: `${PREFIX}uni:${u.code}`,
    }));
    rows.push(par);
  }
  rows.push([{ text: '✏️ Otra unidad (escribir)', callback_data: `${PREFIX}uni:custom` }]);

  await sendTelegramMessage(
    chatId,
    `🧱 Material: <b>${nombreMaterial}</b>\n\nElige la <b>unidad de medida</b>:`,
    { parse_mode: 'HTML', reply_markup: { inline_keyboard: rows } },
  );
}

async function enviarPickerMaterialIngresoManual(
  supabase: SupabaseClient,
  chatId: string,
  proyectoId: string,
  page = 0,
): Promise<void> {
  const materiales = await listarMaterialesObraRecepcion(supabase, proyectoId);

  if (!materiales.length) {
    await patchMeta(supabase, chatId, await getTelegramEstado(supabase, chatId), { paso: 'material' });
    await sendTelegramMessage(
      chatId,
      '🧱 <b>Sin materiales en el catálogo</b>\n\n' +
        'Puedes <b>agregar uno nuevo</b> desde aquí (nombre + unidad).',
      { parse_mode: 'HTML', reply_markup: { inline_keyboard: [[botonAgregarMaterialNuevo()]] } },
    );
    return;
  }

  const totalPages = Math.max(1, Math.ceil(materiales.length / PAGE_SIZE));
  const safePage = Math.min(Math.max(0, page), totalPages - 1);
  const slice = materiales.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);

  const buttons: Array<Array<{ text: string; callback_data: string }>> = slice.map((m) => [
    {
      text: truncar(m.sap_code ? `${m.name} (${m.sap_code})` : m.name),
      callback_data: `${PREFIX}mat:${m.id}`,
    },
  ]);

  if (totalPages > 1) {
    const nav: Array<{ text: string; callback_data: string }> = [];
    if (safePage > 0) nav.push({ text: '◀', callback_data: `${PREFIX}matp:${safePage - 1}` });
    nav.push({ text: `${safePage + 1}/${totalPages}`, callback_data: `${PREFIX}matp:${safePage}` });
    if (safePage < totalPages - 1) nav.push({ text: '▶', callback_data: `${PREFIX}matp:${safePage + 1}` });
    buttons.push(nav);
  }

  buttons.push([botonAgregarMaterialNuevo()]);

  await sendTelegramMessage(
    chatId,
    flujoTelegramCompletoEnBot(flujoActivo(await getTelegramEstado(supabase, chatId)))
      ? '5️⃣ 🧱 <b>Elige artículo</b> del catálogo de la obra o agrega uno nuevo:'
      : '🧱 <b>Elige el material</b> de la construcción:',
    { parse_mode: 'HTML', reply_markup: { inline_keyboard: buttons } },
  );
}

async function preguntarFormaIngresoLinea(
  supabase: SupabaseClient,
  chatId: string,
  estado: TelegramEstado,
): Promise<void> {
  const def = formaIngresoDefaultDesdeFlujoTelegram(meta(estado).flujo);
  await patchMeta(supabase, chatId, estado, { paso: 'forma_ingreso', draft_forma_ingreso: def });

  const fila1 = FORMAS_INGRESO_RECEPCION.slice(0, 2).map((f) => ({
    text: `${f === def ? '✓ ' : ''}${ETIQUETA_FORMA_INGRESO[f]}`,
    callback_data: `${PREFIX}forma:${f}`,
  }));
  const fila2 = FORMAS_INGRESO_RECEPCION.slice(2).map((f) => ({
    text: `${f === def ? '✓ ' : ''}${ETIQUETA_FORMA_INGRESO[f]}`,
    callback_data: `${PREFIX}forma:${f}`,
  }));

  await sendTelegramMessage(
    chatId,
    `📋 <b>Forma de ingreso</b> de esta línea\n<i>(auditoría puede pedir factura o conciliar después)</i>`,
    { parse_mode: 'HTML', reply_markup: { inline_keyboard: [fila1, fila2] } },
  );
}

async function preguntarFotoLinea(
  supabase: SupabaseClient,
  chatId: string,
  materialNombre: string,
): Promise<void> {
  const estado = await getTelegramEstado(supabase, chatId);
  await patchMeta(supabase, chatId, estado, { paso: 'foto_linea' });
  await sendTelegramMessage(
    chatId,
    `📷 <b>Foto de soporte</b> — «${truncar(materialNombre, 40)}»\n\n` +
      'Envía una foto de la nota parcial, etiqueta o material recibido.',
    {
      parse_mode: 'HTML',
      reply_markup: {
        inline_keyboard: [
          [
            { text: '⏭ Omitir foto', callback_data: `${PREFIX}fotoln:skip` },
            { text: '✔ Continuar sin más fotos', callback_data: `${PREFIX}fotoln:done` },
          ],
        ],
      },
    },
  );
}

async function preguntarMasLineas(supabase: SupabaseClient, chatId: string, nLineas: number): Promise<void> {
  await patchMeta(
    supabase,
    chatId,
    await getTelegramEstado(supabase, chatId),
    { paso: 'mas_lineas' },
  );
  await sendTelegramMessage(
    chatId,
    `✅ Material agregado (${nLineas} línea(s) en total).\n\n7️⃣ ¿Agregar <b>más artículos</b>?`,
    {
      parse_mode: 'HTML',
      reply_markup: {
        inline_keyboard: [
          [
            { text: '➕ Agregar otro material', callback_data: `${PREFIX}mas:si` },
            { text: '✔ Continuar', callback_data: `${PREFIX}mas:no` },
          ],
        ],
      },
    },
  );
}

/** Fotos del ingreso: las generales (o el soporte único) más las tomadas por línea. */
function contarFotosIngresoManual(m: MetadataIngresoManual): number {
  const generales = m.fotos_storage_paths?.length ?? 0;
  const soporte = m.soporte_storage_path?.trim() ? 1 : 0;
  const deLinea = (m.lineas ?? []).filter((l) => l.soporte_storage_path?.trim()).length;
  return Math.max(generales, soporte) + deLinea;
}

async function preguntarFoto(supabase: SupabaseClient, chatId: string): Promise<void> {
  const estado = await getTelegramEstado(supabase, chatId);
  await patchMeta(supabase, chatId, estado, { paso: 'foto' });
  const f = flujoActivo(estado);
  const requisito = etiquetaRequisitoFoto();
  const tituloFoto =
    flujoTelegramCompletoEnBot(f)
      ? f === FLUJO_NOTA_ENTREGA
        ? `8️⃣ 📷 <b>Fotos de la nota de entrega</b> ${requisito}`
        : f === FLUJO_EMERGENCIA
          ? `8️⃣ 📷 <b>Soporte fotográfico</b> ${requisito.replace(')', ', sin nota)')}`
          : `8️⃣ 📷 <b>Soporte fotográfico</b> ${requisito}`
      : `📷 <b>Soporte fotográfico</b> ${requisito}`;
  await sendTelegramMessage(
    chatId,
    `${tituloFoto}\n\nEnvía una o varias fotos del documento o del material recibido.\n${TEXTO_AYUDA_CAMARA_TELEGRAM}`,
    {
      parse_mode: 'HTML',
      reply_markup: tecladoSoporteFotosTelegram(PREFIX),
    },
  );
}

function resumenLineas(lineas: LineaIngresoManualDraft[]): string {
  return lineas
    .map(
      (l, i) =>
        `${i + 1}. ${l.material_nombre}` +
        (l.category_nombre ? ` [${l.category_nombre}]` : '') +
        ` × ${l.cantidad} ${l.unidad} · ${ETIQUETA_FORMA_INGRESO[l.forma_ingreso]}` +
        (l.soporte_storage_path ? ' 📷' : ''),
    )
    .join('\n');
}

/** Pide la observación con un botón para seguir sin escribir nada. */
async function pedirObservaciones(chatId: string, encabezado = ''): Promise<void> {
  await sendTelegramMessage(chatId, `${encabezado}${MENSAJE_PEDIR_OBSERVACIONES}`, {
    parse_mode: 'HTML',
    reply_markup: tecladoSinObservaciones(`${PREFIX}obs:skip`),
  });
}

async function enviarConfirmacion(
  supabase: SupabaseClient,
  chatId: string,
  estado: TelegramEstado,
): Promise<void> {
  const m = meta(estado);
  const lineas = m.lineas ?? [];
  await patchMeta(supabase, chatId, estado, { paso: 'confirmar' });

  const f = m.flujo;
  const esPrestamo = m.naturaleza === 'prestamo';
  const tituloConfirm = esPrestamo
    ? '📋 <b>Registrar préstamo / transferencia</b>\n'
    : f === FLUJO_EMERGENCIA ? '📋 <b>Registrar ingreso sin nota</b>\n'
    : f === FLUJO_NOTA_ENTREGA ? '📋 <b>Registrar nota de entrega</b>\n'
    : f === FLUJO_INGRESO_FACTURA_MANUAL ? '📋 <b>Registrar ingreso de factura</b>\n'
    : f === FLUJO_INGRESO_MANUAL ? '📋 <b>Confirmar ingreso sin nota</b>\n'
    : '📋 <b>Confirmar ingreso manual</b>\n';
  const etiquetaDoc =
    f === FLUJO_INGRESO_FACTURA_MANUAL ? 'Nº factura'
    : f === FLUJO_NOTA_ENTREGA ? 'Nota de entrega'
    : f === FLUJO_EMERGENCIA ? 'Referencia'
    : f === FLUJO_INGRESO_MANUAL ? 'Referencia'
    : 'Factura/nota';
  const nFotosLinea = lineas.filter((l) => l.soporte_storage_path).length;
  const stockHint = esPrestamo
    ? '\n\n<i>Al confirmar entra el stock en este almacén. <b>No</b> se crea compra ni gasto de la obra.</i>'
    : flujoTelegramCompletoEnBot(f)
      ? '\n\n<i>Al confirmar se registra en <b>almacén</b> (stock) y en <b>contabilidad provisional</b> (conciliación fiscal posterior).</i>'
      : '\n\n<i>Al confirmar se suma el stock en el almacén elegido.</i>';
  const origenPrestamo = etiquetaOrigenPrestamo({
    origenUbicacionNombre: m.origen_prestamo_nombre,
    origenTexto: m.origen_prestamo_texto,
  });
  const texto =
    tituloConfirm +
    '\n' +
    (m.entidad_nombre ? `🏢 Entidad: ${m.entidad_nombre}\n` : '') +
    `🏭 Almacén: ${m.ubicacion_nombre ?? '—'}\n` +
    (esPrestamo
      ? `🔄 Origen: ${origenPrestamo}\n`
      : `🏢 Proveedor: ${m.proveedor_nombre ?? '—'}\n`) +
    (esPrestamo ? '' : `📄 ${etiquetaDoc}: ${m.num_doc ?? 'S/N'}\n`) +
    '\n' +
    resumenLineas(lineas) +
    (m.observaciones?.trim() ? `\n\n📝 ${m.observaciones.trim()}` : '') +
    (nFotosLinea > 0 ? `\n\n📷 ${nFotosLinea} línea(s) con foto de soporte` : '') +
    stockHint;

  const textoBotonConfirmar = flujoTelegramCompletoEnBot(f)
    ? '✅ Registrar ingreso'
    : '✅ Confirmar ingreso';
  const token = m.recepcion_campo_token?.trim();
  const vista = vistaDesdeFlujoTelegram(f);
  const keyboard: Array<Array<{ text: string; callback_data?: string; url?: string }>> = [
    [{ text: textoBotonConfirmar, callback_data: `${PREFIX}conf:ok` }],
  ];
  if (token && vista && !flujoTelegramCompletoEnBot(f)) {
    keyboard.push([
      { text: '🌐 Completar en app', url: urlRecepcionCampoBorrador(token, vista) },
    ]);
  }

  await sendTelegramMessage(chatId, texto, {
    parse_mode: 'HTML',
    reply_markup: { inline_keyboard: keyboard },
  });
}

async function finalizarLineaDraft(
  supabase: SupabaseClient,
  chatId: string,
  estado: TelegramEstado,
): Promise<void> {
  const m = meta(estado);
  if (!m.draft_material_id || !m.draft_cantidad || !m.draft_material_nombre) {
    await sendTelegramMessage(chatId, '❌ Línea incompleta.', { parse_mode: 'HTML' });
    return;
  }

  const linea: LineaIngresoManualDraft = {
    material_id: m.draft_material_id,
    material_nombre: m.draft_material_nombre,
    unidad: m.draft_unidad ?? 'UND',
    cantidad: Number(m.draft_cantidad),
    forma_ingreso: m.draft_forma_ingreso ?? formaIngresoDefaultDesdeFlujoTelegram(m.flujo),
    ...(m.draft_category_id
      ? {
          category_id: m.draft_category_id,
          category_nombre: m.draft_category_nombre,
        }
      : {}),
    ...(m.draft_soporte_storage_path
      ? {
          soporte_storage_path: m.draft_soporte_storage_path,
          soporte_file_name: m.draft_soporte_file_name,
          soporte_mime_type: m.draft_soporte_mime_type,
        }
      : {}),
  };

  const lineas = [...(m.lineas ?? []), linea];
  await patchMeta(supabase, chatId, estado, {
    paso: 'mas_lineas',
    lineas,
    draft_material_id: undefined,
    draft_material_nombre: undefined,
    draft_unidad: undefined,
    draft_cantidad: undefined,
    draft_forma_ingreso: undefined,
    draft_category_id: undefined,
    draft_category_nombre: undefined,
    draft_soporte_storage_path: undefined,
    draft_soporte_file_name: undefined,
    draft_soporte_mime_type: undefined,
  });

  const fresh = await getTelegramEstado(supabase, chatId);
  const pendientesOcr = meta(fresh).ocr_lineas_pendientes ?? [];
  if (pendientesOcr.length > 0) {
    await iniciarSiguienteLineaOcrPendiente(supabase, chatId, fresh);
    return;
  }
  await preguntarMasLineas(supabase, chatId, lineas.length);
}

async function registrarIngresoManual(
  supabase: SupabaseClient,
  params: {
    proyectoId: string;
    ubicacionId: string;
    proveedorNombre: string;
    proveedorId?: string | null;
    numDoc: string;
    lineas: LineaIngresoManualDraft[];
    origenLabel: string;
    tipoRecepcion: 'nota_entrega' | 'emergencia' | 'factura_canal' | 'prestamo';
    observaciones?: string;
    soporteStoragePath?: string;
    soporteFileName?: string;
    soporteMimeType?: string;
    fotosCount?: number;
    telegramUserId?: string;
    procuraId?: string | null;
    idempotencyKey?: string | null;
    precargaId?: string | null;
    usuarioId?: string | null;
    chatId?: string;
  },
): Promise<{ ok: true; recepcionId: string } | { ok: false; error: string }> {
  const lineasRpc: LineaRecepcionCampoInput[] = params.lineas.map((l) => ({
    material_id: l.material_id,
    cantidad: Number(l.cantidad),
    unidad: l.unidad,
    descripcion: l.material_nombre,
    observaciones: `Origen: ${params.origenLabel}`,
    forma_ingreso: l.forma_ingreso,
    soporte_storage_path: l.soporte_storage_path ?? null,
    soporte_file_name: l.soporte_file_name ?? null,
    soporte_mime_type: l.soporte_mime_type ?? null,
  }));

  const ubiOk = await assertUbicacionPerteneceAProyecto(
    supabase,
    params.ubicacionId,
    params.proyectoId,
  );
  if (!ubiOk.ok) {
    return { ok: false, error: ubiOk.error };
  }

  let usuarioId = params.usuarioId?.trim() || null;
  if (!usuarioId && params.chatId) {
    usuarioId = await resolverUsuarioAuthDesdeTelegram(supabase, params.chatId);
  }

  const rpcArgs = {
    p_proyecto_id: params.proyectoId,
    p_ubicacion_id: params.ubicacionId,
    p_proveedor_id: params.proveedorId?.trim() || null,
    p_tipo: params.tipoRecepcion,
    p_num_doc: params.numDoc.trim() || 'S/N',
    p_lineas: lineasRpc,
    p_usuario_id: usuarioId,
    p_procura_id: params.procuraId?.trim() || null,
    p_idempotency_key: params.idempotencyKey?.trim() || null,
    p_precarga_id: params.precargaId?.trim() || null,
    p_proveedor_nombre: params.proveedorNombre.trim() || null,
    p_soporte_storage_path: params.soporteStoragePath?.trim() || null,
    p_soporte_file_name: params.soporteFileName?.trim() || null,
    p_soporte_mime_type: params.soporteMimeType?.trim() || null,
  };

  let { data: recepcionId, error: rpcErr } = await supabase.rpc(
    'ci_registrar_ingreso_manual_campo',
    rpcArgs as never,
  );

  if (
    rpcErr &&
    params.tipoRecepcion === 'prestamo' &&
    /tipo inválido|prestamo/i.test(rpcErr.message ?? '')
  ) {
    const retry = await supabase.rpc('ci_registrar_ingreso_manual_campo', {
      ...rpcArgs,
      p_tipo: 'emergencia',
    } as never);
    recepcionId = retry.data;
    rpcErr = retry.error;
  }

  if (rpcErr) {
    return { ok: false, error: rpcErr.message ?? 'Error al registrar ingreso' };
  }

  const id = String(recepcionId ?? '');
  if (!id) {
    return { ok: false, error: 'No se obtuvo ID de recepción.' };
  }

  const obsParts = [`Origen: ${params.origenLabel}`];
  if (params.fotosCount && params.fotosCount > 1) {
    obsParts.push(`Soporte fotográfico: ${params.fotosCount} archivos`);
  }
  if (params.observaciones?.trim()) obsParts.push(params.observaciones.trim());
  if (params.telegramUserId) obsParts.push(`Telegram user: ${params.telegramUserId}`);

  const patch: Record<string, unknown> = {
    proveedor_nombre: params.proveedorNombre.trim(),
    observaciones: obsParts.join('\n'),
  };
  if (params.soporteStoragePath?.trim()) {
    patch.soporte_storage_path = params.soporteStoragePath.trim();
    patch.soporte_file_name = params.soporteFileName?.trim() || null;
    patch.soporte_mime_type = params.soporteMimeType?.trim() || null;
  }

  await supabase.from('ci_recepciones_campo').update(patch as never).eq('id', id);

  await actualizarProcuraDesdeRecepcionCampo(supabase, {
    recepcionId: id,
    procuraId: params.procuraId?.trim() || null,
  }).catch((e) => {
    console.warn('[ingresoManualTelegram] procura recepción', e);
  });

  return { ok: true, recepcionId: id };
}

/** Tras elegir almacén (manual o automático por ser el único de la obra). */
async function continuarTrasAlmacenIngreso(
  supabase: SupabaseClient,
  chatId: string,
  estado: TelegramEstado,
  proyectoId: string,
  ubicacionId: string,
  ubicacionNombre: string,
): Promise<void> {
  const m = meta(estado);
  const flujoNorm = normalizarFlujoRecepcionCampo(m.flujo);
  if (flujoNorm && flujoNorm !== m.flujo) {
    await patchMeta(supabase, chatId, estado, { flujo: flujoNorm });
  }
  if (m.precarga_id) {
    // Nota precargada: ya trae proveedor, nº y líneas; solo falta el almacén → confirmar.
    await patchMeta(supabase, chatId, estado, {
      ubicacion_id: ubicacionId,
      ubicacion_nombre: ubicacionNombre,
    });
    const fresco = await getTelegramEstado(supabase, chatId);
    await enviarConfirmacion(supabase, chatId, fresco);
    return;
  }
  if (m.foto_inicial && [FLUJO_INGRESO_FACTURA_MANUAL, FLUJO_NOTA_ENTREGA].includes(String(flujoNorm ?? m.flujo))) {
    await patchMeta(supabase, chatId, estado, {
      ubicacion_id: ubicacionId,
      ubicacion_nombre: ubicacionNombre,
    });
    await leerFotoInicialIngreso(supabase, chatId, await getTelegramEstado(supabase, chatId));
    return;
  }
  if (flujoUsaHandoffWebTrasAlmacen(flujoNorm ?? m.flujo)) {
    await enviarHandoffRecepcionWebTrasAlmacen(
      supabase,
      chatId,
      estado,
      ubicacionId,
      ubicacionNombre,
    );
  } else if (m.naturaleza === 'prestamo') {
    await patchMeta(supabase, chatId, estado, {
      paso: 'origen_prestamo',
      ubicacion_id: ubicacionId,
      ubicacion_nombre: ubicacionNombre,
      naturaleza: 'prestamo',
      ...(flujoNorm ? { flujo: flujoNorm } : {}),
    });
    await enviarPickerOrigenPrestamo(supabase, chatId, ubicacionId, 0);
  } else if (pideNaturalezaIngreso(flujoNorm ?? m.flujo)) {
    await patchMeta(supabase, chatId, estado, {
      paso: 'naturaleza',
      ubicacion_id: ubicacionId,
      ubicacion_nombre: ubicacionNombre,
      ...(flujoNorm ? { flujo: flujoNorm } : {}),
    });
    await preguntarNaturalezaIngreso(chatId, ubicacionNombre);
  } else {
    await patchMeta(supabase, chatId, estado, {
      paso: 'proveedor',
      ubicacion_id: ubicacionId,
      ubicacion_nombre: ubicacionNombre,
      ...(flujoNorm ? { flujo: flujoNorm } : {}),
    });
    if (flujoTelegramCompletoEnBot(flujoNorm ?? m.flujo)) {
      await enviarPickerProveedorIngresoManual(
        supabase,
        chatId,
        proyectoId,
        ubicacionNombre,
      );
    } else {
      await sendTelegramMessage(
        chatId,
        `✅ Almacén: <b>${escHtml(ubicacionNombre)}</b>\n\n` +
          '✏️ Escribe el <b>nombre del proveedor</b>:',
        { parse_mode: 'HTML' },
      );
    }
  }
  return;
}

async function preguntarNaturalezaIngreso(chatId: string, ubicacionNombre: string): Promise<void> {
  await sendTelegramMessage(
    chatId,
    `✅ Almacén: <b>${escHtml(ubicacionNombre)}</b>\n\n` +
      '3️⃣ ¿Qué está recibiendo?\n\n' +
      '• <b>Compra / emergencia</b>: hay proveedor (aunque no haya factura). Suma al gasto de la obra cuando se registre la compra.\n' +
      '• <b>Préstamo / transferencia</b>: el material viene de otra obra o almacén. <b>No</b> crea compra ni gasto.',
    {
      parse_mode: 'HTML',
      reply_markup: {
        inline_keyboard: [
          [{ text: '🛒 Compra / emergencia', callback_data: `${PREFIX}nat:compra` }],
          [{ text: '🔄 Préstamo / transferencia', callback_data: `${PREFIX}nat:prestamo` }],
        ],
      },
    },
  );
}

async function listarOrigenesPrestamo(
  supabase: SupabaseClient,
  excluirId?: string,
): Promise<UbicacionInventario[]> {
  const todas = await listarUbicacionesInventario(supabase, { soloActivas: true });
  propagarObraIdFlat(todas);
  return todas
    .filter((u) => u.tipo !== 'cuarentena' && u.tipo !== 'garantias' && u.id !== excluirId)
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

async function enviarPickerOrigenPrestamo(
  supabase: SupabaseClient,
  chatId: string,
  excluirId: string | undefined,
  page: number,
): Promise<void> {
  const ubicaciones = await listarOrigenesPrestamo(supabase, excluirId);
  const totalPages = Math.max(1, Math.ceil(ubicaciones.length / PAGE_SIZE));
  const safePage = Math.min(Math.max(0, page), totalPages - 1);
  const slice = ubicaciones.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);
  const byId = new Map(ubicaciones.map((u) => [u.id, u]));

  const buttons: Array<Array<{ text: string; callback_data: string }>> = slice.map((u) => {
    let nivel = 0;
    let pid = u.ubicacion_padre_id;
    while (pid && nivel < 5) {
      nivel += 1;
      pid = byId.get(pid)?.ubicacion_padre_id;
    }
    return [
      {
        text: truncar(etiquetaUbicacionSelector(u, nivel)),
        callback_data: `${PREFIX}ori:${u.id}`,
      },
    ];
  });
  buttons.unshift([{ text: '✏️ Otro origen (escribir)', callback_data: `${PREFIX}ori:txt` }]);
  if (totalPages > 1) {
    const nav: Array<{ text: string; callback_data: string }> = [];
    if (safePage > 0) nav.push({ text: '◀', callback_data: `${PREFIX}orip:${safePage - 1}` });
    nav.push({ text: `${safePage + 1}/${totalPages}`, callback_data: `${PREFIX}orip:${safePage}` });
    if (safePage < totalPages - 1) nav.push({ text: '▶', callback_data: `${PREFIX}orip:${safePage + 1}` });
    buttons.push(nav);
  }

  await sendTelegramMessage(
    chatId,
    '🔄 <b>Origen del préstamo / transferencia</b>\n\n' +
      'Elija una obra o almacén del sistema, o escriba un origen libre (p. ej. <code>Juan Griego</code>).',
    { parse_mode: 'HTML', reply_markup: { inline_keyboard: buttons } },
  );
}

async function continuarTrasOrigenPrestamo(
  supabase: SupabaseClient,
  chatId: string,
  estado: TelegramEstado,
  origen: { ubicacionId?: string; nombre: string; textoLibre?: boolean },
): Promise<void> {
  const etiqueta = origen.nombre.trim();
  await patchMeta(supabase, chatId, estado, {
    paso: 'material',
    naturaleza: 'prestamo',
    origen_prestamo_ubicacion_id: origen.ubicacionId,
    origen_prestamo_nombre: etiqueta,
    origen_prestamo_texto: origen.textoLibre ? etiqueta : undefined,
    proveedor_nombre: `Préstamo · ${etiqueta}`,
    num_doc: 'S/N',
    num_doc_usuario: 'S/N',
  });
  await sendTelegramMessage(
    chatId,
    `🔄 Origen: <b>${escHtml(etiqueta)}</b>` +
      (origen.textoLibre
        ? '\n<i>La salida en origen queda pendiente (no es un almacén del sistema).</i>'
        : '') +
      '\n\n5️⃣ Elige artículo del catálogo de la obra o agrega material nuevo:',
    { parse_mode: 'HTML' },
  );
  if (estado.proyecto_id) {
    await enviarPickerMaterialIngresoManual(supabase, chatId, estado.proyecto_id);
  }
}

async function confirmarLineaOcrActual(
  supabase: SupabaseClient,
  chatId: string,
  estado: TelegramEstado,
  elegido?: { cantidad: number; unidad: string },
): Promise<void> {
  const m = meta(estado);
  const [head, ...rest] = m.ocr_lineas_pendientes ?? [];
  if (!head) {
    await iniciarSiguienteLineaOcrPendiente(supabase, chatId, estado);
    return;
  }
  const cantidad = elegido?.cantidad ?? head.cantidad;
  const unidad = elegido?.unidad || head.unidad || 'UND';
  if (!head.material_id?.trim()) {
    await sendTelegramMessage(
      chatId,
      'Esta línea no tiene material de catálogo. Use «No es este material» o descarte.',
      { parse_mode: 'HTML' },
    );
    return;
  }
  await patchMeta(supabase, chatId, estado, {
    ocr_lineas_pendientes: rest,
    draft_material_id: head.material_id,
    draft_material_nombre: head.material_nombre,
    draft_unidad: unidad,
    draft_cantidad: cantidad,
    draft_forma_ingreso: formaIngresoDefaultDesdeFlujoTelegram(m.flujo),
    ocr_texto_leido: undefined,
    ocr_reemplazando: undefined,
  });
  await finalizarLineaDraft(supabase, chatId, await getTelegramEstado(supabase, chatId));
}

export async function manejarCallbackIngresoManual(
  supabase: SupabaseClient,
  params: { chatId: string; callbackId: string; data: string },
): Promise<boolean> {
  if (!params.data.startsWith(PREFIX)) return false;

  const estado = await getTelegramEstado(supabase, params.chatId);
  if (!esFlujoIngresoManual(estado)) {
    await answerCallbackQuery(params.callbackId, MENSAJE_INGRESO_PASO_VENCIDO, true);
    return true;
  }

  const proyectoId = estado.proyecto_id;
  if (!proyectoId) {
    await answerCallbackQuery(params.callbackId, 'Elige la obra primero', true);
    return true;
  }

  const m = meta(estado);
  const data = params.data.slice(PREFIX.length);
  const nombreObra = (await nombreProyectoTelegram(supabase, proyectoId)) ?? 'Obra';

  if (data.startsWith('np:')) {
    await answerCallbackQuery(params.callbackId);
    await cargarNotaPrecargadaEnFlujo(supabase, params.chatId, estado, data.slice(3));
    return true;
  }

  if (data.startsWith('ubp:')) {
    const page = Number(data.slice(4));
    await answerCallbackQuery(params.callbackId);
    await enviarPickerAlmacenIngresoManual(
      supabase,
      params.chatId,
      proyectoId,
      nombreObra,
      page,
      m.entidad_nombre,
    );
    return true;
  }

  if (data.startsWith('ub:')) {
    const ubicacionId = data.slice(3);
    if (!(await exigirObraPermitidaDepositario(supabase, params.chatId, proyectoId, params.callbackId))) {
      return true;
    }
    const ubiOk = await assertUbicacionPerteneceAProyecto(supabase, ubicacionId, proyectoId);
    if (!ubiOk.ok) {
      await answerCallbackQuery(params.callbackId, 'Almacén no encontrado', true);
      return true;
    }
    const { data: ubi } = await supabase
      .from('inv_ubicaciones')
      .select('id, nombre')
      .eq('id', ubicacionId)
      .maybeSingle();
    if (!ubi) {
      await answerCallbackQuery(params.callbackId, 'Almacén no encontrado', true);
      return true;
    }
    await answerCallbackQuery(params.callbackId, String(ubi.nombre));
    await continuarTrasAlmacenIngreso(supabase, params.chatId, estado, proyectoId, ubicacionId, String(ubi.nombre));
    return true;
  }

  if (data === 'nat:compra' || data === 'nat:prestamo') {
    await answerCallbackQuery(params.callbackId);
    if (data === 'nat:prestamo') {
      await patchMeta(supabase, params.chatId, estado, {
        paso: 'origen_prestamo',
        naturaleza: 'prestamo',
      });
      await enviarPickerOrigenPrestamo(supabase, params.chatId, m.ubicacion_id, 0);
      return true;
    }
    await patchMeta(supabase, params.chatId, estado, { paso: 'proveedor', naturaleza: 'compra' });
    await enviarPickerProveedorIngresoManual(
      supabase,
      params.chatId,
      proyectoId,
      m.ubicacion_nombre ?? 'Almacén',
    );
    return true;
  }

  if (data.startsWith('orip:')) {
    const page = Number(data.slice(5));
    await answerCallbackQuery(params.callbackId);
    await enviarPickerOrigenPrestamo(supabase, params.chatId, m.ubicacion_id, page);
    return true;
  }

  if (data === 'ori:txt') {
    await answerCallbackQuery(params.callbackId);
    await patchMeta(supabase, params.chatId, estado, { paso: 'origen_prestamo' });
    await sendTelegramMessage(
      params.chatId,
      '✏️ Escribe el <b>origen</b> del préstamo (obra o almacén que no está en la lista, p. ej. <code>Juan Griego</code>):',
      { parse_mode: 'HTML' },
    );
    return true;
  }

  if (data.startsWith('ori:')) {
    const origenId = data.slice(4);
    const { data: ubi } = await supabase
      .from('inv_ubicaciones')
      .select('id, nombre')
      .eq('id', origenId)
      .maybeSingle();
    if (!ubi) {
      await answerCallbackQuery(params.callbackId, 'Origen no encontrado', true);
      return true;
    }
    await answerCallbackQuery(params.callbackId, truncar(String(ubi.nombre), 40));
    await continuarTrasOrigenPrestamo(supabase, params.chatId, estado, {
      ubicacionId: String(ubi.id),
      nombre: String(ubi.nombre),
    });
    return true;
  }

  if (data.startsWith('prvp:')) {
    const page = Number(data.slice(5));
    await answerCallbackQuery(params.callbackId);
    await enviarPickerProveedorIngresoManual(
      supabase,
      params.chatId,
      proyectoId,
      m.ubicacion_nombre ?? 'Almacén',
      page,
    );
    return true;
  }

  if (data === 'prv:otro') {
    await answerCallbackQuery(params.callbackId);
    await patchMeta(supabase, params.chatId, estado, { paso: 'proveedor' });
    await sendTelegramMessage(
      params.chatId,
      '3️⃣ ✏️ Escribe el <b>nombre del proveedor</b>:',
      { parse_mode: 'HTML' },
    );
    return true;
  }

  if (data.startsWith('prve:')) {
    const empId = data.slice(5);
    const { data: emp } = await supabase
      .from('empresas')
      .select('id,nombre')
      .eq('id', empId)
      .maybeSingle();
    if (!emp?.nombre) {
      await answerCallbackQuery(params.callbackId, 'Proveedor no encontrado', true);
      return true;
    }
    await answerCallbackQuery(params.callbackId, truncar(String(emp.nombre), 40));
    await avanzarTrasProveedor(supabase, params.chatId, estado, {
      proveedorNombre: String(emp.nombre).trim(),
      proveedorId: String(emp.id),
      telegramUserId: m.telegram_user_id,
      telegramUsername: m.telegram_username,
    });
    return true;
  }

  if (data.startsWith('prvk:')) {
    const key = data.slice(5);
    const proveedores = await listarProveedoresSugeridosIngreso(supabase, proyectoId);
    const hit = proveedores.find((p) => p.key === key);
    if (!hit) {
      await answerCallbackQuery(params.callbackId, 'Proveedor no encontrado', true);
      return true;
    }
    await answerCallbackQuery(params.callbackId, truncar(hit.nombre, 40));
    await avanzarTrasProveedor(supabase, params.chatId, estado, {
      proveedorNombre: hit.nombre,
      proveedorId: hit.empresasId,
      telegramUserId: m.telegram_user_id,
      telegramUsername: m.telegram_username,
    });
    return true;
  }

  if (data.startsWith('matp:')) {
    const page = Number(data.slice(5));
    await answerCallbackQuery(params.callbackId);
    await enviarPickerMaterialIngresoManual(supabase, params.chatId, proyectoId, page);
    return true;
  }

  if (data === 'mat:nuevo') {
    await answerCallbackQuery(params.callbackId);
    await patchMeta(supabase, params.chatId, estado, { paso: 'material_nuevo' });
    await sendTelegramMessage(
      params.chatId,
      flujoTelegramCompletoEnBot(m.flujo)
        ? '5️⃣ ✏️ Escribe el <b>nombre del material nuevo</b> (mín. 2 caracteres).'
        : '✏️ Escribe el <b>nombre del material</b> (mín. 2 caracteres).',
      { parse_mode: 'HTML' },
    );
    return true;
  }

  if (data === 'cat:skip') {
    await answerCallbackQuery(params.callbackId, 'Sin categoría');
    const nombre = m.draft_material_nombre ?? m.draft_nombre_nuevo ?? 'Material';
    const unidad = m.draft_unidad ?? 'UND';
    await promptCantidadMaterialDraft(supabase, params.chatId, { nombre, unidad });
    return true;
  }

  if (data.startsWith('cat:')) {
    const categoryId = data.slice(4);
    const categorias = await asegurarCategoriasCompraSugeridas(supabase);
    const hitCat = buscarCategoriaPorId(categorias, categoryId);
    if (!hitCat) {
      await answerCallbackQuery(params.callbackId, 'Categoría no válida', true);
      return true;
    }
    await answerCallbackQuery(params.callbackId, truncar(hitCat.name, 40));
    await aplicarCategoriaMaterialDraft(supabase, params.chatId, estado, hitCat.id, hitCat.name);
    return true;
  }

  if (data === 'ocr:ok' || data.startsWith('ocr:q:') || data === 'ocr:fix' || data === 'ocr:drop' || data === 'ocr:mat') {
    if (m.paso !== 'ocr_resumen') {
      await answerCallbackQuery(params.callbackId, MENSAJE_INGRESO_PASO_VENCIDO, true);
      return true;
    }
    const [head, ...rest] = m.ocr_lineas_pendientes ?? [];
    if (!head) {
      await answerCallbackQuery(params.callbackId, MENSAJE_INGRESO_PASO_VENCIDO, true);
      await iniciarSiguienteLineaOcrPendiente(supabase, params.chatId, estado);
      return true;
    }

    if (data === 'ocr:ok') {
      await answerCallbackQuery(params.callbackId, 'Confirmada');
      await confirmarLineaOcrActual(supabase, params.chatId, estado);
      return true;
    }

    if (data.startsWith('ocr:q:')) {
      const idx = Number(data.slice('ocr:q:'.length));
      const alt = head.cantidades?.[idx];
      if (!alt) {
        await answerCallbackQuery(params.callbackId, 'Cantidad no válida', true);
        return true;
      }
      await answerCallbackQuery(params.callbackId, truncar(alt.etiqueta, 40));
      await confirmarLineaOcrActual(supabase, params.chatId, estado, {
        cantidad: alt.cantidad,
        unidad: alt.unidad || head.unidad,
      });
      return true;
    }

    if (data === 'ocr:drop') {
      await answerCallbackQuery(params.callbackId, 'Línea descartada');
      await patchMeta(supabase, params.chatId, estado, { ocr_lineas_pendientes: rest });
      await iniciarSiguienteLineaOcrPendiente(
        supabase,
        params.chatId,
        await getTelegramEstado(supabase, params.chatId),
      );
      return true;
    }

    if (data === 'ocr:fix') {
      await answerCallbackQuery(params.callbackId);
      await patchMeta(supabase, params.chatId, estado, {
        ocr_lineas_pendientes: rest,
        draft_material_id: head.material_id || undefined,
        draft_material_nombre: head.material_nombre,
        draft_unidad: head.unidad,
        draft_cantidad: head.cantidad,
        ocr_texto_leido: head.texto_leido,
      });
      if (!head.material_id) {
        await patchMeta(
          supabase,
          params.chatId,
          await getTelegramEstado(supabase, params.chatId),
          { paso: 'material', ocr_reemplazando: true },
        );
        await sendTelegramMessage(
          params.chatId,
          `❓ Elija el material de catálogo para «${escHtml(head.texto_leido || head.material_nombre)}»:`,
          { parse_mode: 'HTML' },
        );
        await enviarPickerMaterialIngresoManual(supabase, params.chatId, proyectoId);
        return true;
      }
      await promptCantidadMaterialDraft(supabase, params.chatId, {
        nombre: head.material_nombre,
        unidad: head.unidad,
      });
      return true;
    }

    await answerCallbackQuery(params.callbackId);
    await patchMeta(supabase, params.chatId, estado, {
      ocr_lineas_pendientes: rest,
      draft_cantidad: head.cantidad,
      draft_unidad: head.unidad,
      draft_material_id: undefined,
      draft_material_nombre: undefined,
      ocr_texto_leido: head.texto_leido,
      ocr_reemplazando: true,
      paso: 'material',
    });
    await sendTelegramMessage(
      params.chatId,
      `❓ No es «${escHtml(head.material_nombre)}».\nElija el material correcto para «${escHtml(head.texto_leido || head.material_nombre)}»:`,
      { parse_mode: 'HTML' },
    );
    await enviarPickerMaterialIngresoManual(supabase, params.chatId, proyectoId);
    return true;
  }

  if (data.startsWith('uni:')) {
    const codigoUnidad = data.slice(4);
    if (codigoUnidad === 'custom') {
      await answerCallbackQuery(params.callbackId);
      await patchMeta(supabase, params.chatId, estado, { paso: 'material_nuevo_unidad' });
      await sendTelegramMessage(
        params.chatId,
        '✏️ Escribe la unidad (ej. <code>UND</code>, <code>M2</code>, <code>SAC</code>):',
        { parse_mode: 'HTML' },
      );
      return true;
    }

    const nombreNuevo = m.draft_nombre_nuevo?.trim();
    if (!nombreNuevo) {
      await answerCallbackQuery(params.callbackId, 'Escribe el material primero', true);
      return true;
    }

    await answerCallbackQuery(params.callbackId, codigoUnidad);
    if (debePedirCategoriaMaterialIngreso(m.flujo, true)) {
      await patchMeta(supabase, params.chatId, estado, { draft_unidad: codigoUnidad });
      await enviarPickerCategoriaMaterialIngreso(supabase, params.chatId, nombreNuevo);
      return true;
    }
    try {
      const material = await crearOResolverMaterialObra(supabase, {
        proyectoId,
        nombre: nombreNuevo,
        unidad: codigoUnidad,
        ubicacionId: m.ubicacion_id,
        entidadId: m.entidad_id,
      });
      await usarMaterialEnDraft(supabase, params.chatId, {
        materialId: material.id,
        nombre: material.nombre,
        unidad: material.unidad,
        creado: material.creado,
      });
    } catch (err) {
      await sendTelegramMessage(
        params.chatId,
        `❌ ${err instanceof Error ? err.message : 'No se pudo crear el material'}`,
        { parse_mode: 'HTML' },
      );
    }
    return true;
  }

  if (data.startsWith('mat:')) {
    const materialId = data.slice(4);
    const materiales = await listarMaterialesObraRecepcion(supabase, proyectoId);
    const hit = materiales.find((x) => x.id === materialId);
    if (!hit) {
      await answerCallbackQuery(params.callbackId, 'Material no encontrado', true);
      return true;
    }
    await answerCallbackQuery(params.callbackId, truncar(hit.name, 40));
    await usarMaterialEnDraft(supabase, params.chatId, {
      materialId: hit.id,
      nombre: hit.name,
      unidad: hit.unit,
    });
    return true;
  }

  if (data === 'mas:si') {
    await answerCallbackQuery(params.callbackId);
    await patchMeta(supabase, params.chatId, estado, { paso: 'material' });
    await enviarPickerMaterialIngresoManual(supabase, params.chatId, proyectoId);
    return true;
  }

  if (data === 'mas:no') {
    await answerCallbackQuery(params.callbackId);
    const lineas = m.lineas ?? [];
    if (!lineas.length) {
      await sendTelegramMessage(
        params.chatId,
        '⚠️ Agregue al menos un material antes de continuar.',
        { parse_mode: 'HTML' },
      );
      return true;
    }
    if (flujoTelegramCompletoEnBot(m.flujo)) {
      await preguntarFoto(supabase, params.chatId);
    } else {
      await patchMeta(supabase, params.chatId, estado, { paso: 'observacion' });
      await pedirObservaciones(params.chatId);
    }
    return true;
  }

  if (data === 'obs:skip') {
    await answerCallbackQuery(params.callbackId);
    // Botón repetido o de un mensaje viejo: la observación ya se resolvió.
    if (m.paso !== 'observacion') return true;
    await patchMeta(supabase, params.chatId, estado, { paso: 'confirmar', observaciones: '' });
    await enviarConfirmacion(
      supabase,
      params.chatId,
      await getTelegramEstado(supabase, params.chatId),
    );
    return true;
  }

  if (data.startsWith('forma:')) {
    const formaRaw = data.slice(6);
    if (!esFormaIngresoRecepcion(formaRaw)) {
      await answerCallbackQuery(params.callbackId, 'Forma no válida', true);
      return true;
    }
    await answerCallbackQuery(params.callbackId, ETIQUETA_FORMA_INGRESO[formaRaw].slice(0, 40));
    await patchMeta(supabase, params.chatId, estado, { draft_forma_ingreso: formaRaw });
    const nombreMat = m.draft_material_nombre ?? 'Material';
    await preguntarFotoLinea(supabase, params.chatId, nombreMat);
    return true;
  }

  if (data === 'fotoln:skip' || data === 'fotoln:done') {
    await answerCallbackQuery(params.callbackId);
    await finalizarLineaDraft(supabase, params.chatId, await getTelegramEstado(supabase, params.chatId));
    return true;
  }

  if (data === 'foto:camera') {
    await responderHintCamaraTelegram(params.callbackId);
    return true;
  }

  if (data === 'foto:skip' || data === 'foto:done') {
    if (!fotosSuficientes(contarFotosIngresoManual(m))) {
      await answerCallbackQuery(params.callbackId, ALERTA_FOTO_OBLIGATORIA, true);
      return true;
    }
    await answerCallbackQuery(params.callbackId);
    await patchMeta(supabase, params.chatId, estado, { paso: 'observacion' });
    // Si alguna foto llegó con texto, ese texto ya quedó como observación.
    if (m.observaciones?.trim()) {
      await enviarConfirmacion(
        supabase,
        params.chatId,
        await getTelegramEstado(supabase, params.chatId),
      );
      return true;
    }
    await pedirObservaciones(params.chatId, flujoTelegramCompletoEnBot(m.flujo) ? '9️⃣ ' : '');
    return true;
  }

  if (data === 'conf:ok') {
    await answerCallbackQuery(params.callbackId, 'Procesando…');
    const fresh = await getTelegramEstado(supabase, params.chatId);
    const fm = meta(fresh);

    const clave = claveIdempotenciaRecepcionCampo(fm);
    if (clave.alreadyRegisteredId) {
      await sendTelegramMessage(
        params.chatId,
        '✅ Este ingreso ya fue registrado. No repita la operación.\n\n' +
          `ID: <code>${clave.alreadyRegisteredId.slice(0, 8)}…</code>`,
        { parse_mode: 'HTML' },
      );
      return true;
    }

    const lineas = fm.lineas ?? [];
    const esPrestamo = fm.naturaleza === 'prestamo';
    if (!lineas.length || !fm.ubicacion_id || (!fm.proveedor_nombre && !esPrestamo)) {
      await sendTelegramMessage(params.chatId, '❌ Ingreso incompleto.', { parse_mode: 'HTML' });
      return true;
    }
    if (esPrestamo && !fm.origen_prestamo_ubicacion_id && !fm.origen_prestamo_texto?.trim() && !fm.origen_prestamo_nombre?.trim()) {
      await sendTelegramMessage(params.chatId, '❌ Indique el origen del préstamo.', { parse_mode: 'HTML' });
      return true;
    }
    if (!fotosSuficientes(contarFotosIngresoManual(fm))) {
      await patchMeta(supabase, params.chatId, fresh, { paso: 'foto' });
      await sendTelegramMessage(params.chatId, MENSAJE_FOTO_OBLIGATORIA, {
        parse_mode: 'HTML',
        reply_markup: tecladoSoporteFotosTelegram(PREFIX),
      });
      return true;
    }

    const lineasInvalidas = lineas.filter(
      (l) => !l.material_id?.trim() || !Number.isFinite(Number(l.cantidad)) || Number(l.cantidad) <= 0,
    );
    if (lineasInvalidas.length) {
      await sendTelegramMessage(
        params.chatId,
        '❌ Hay líneas sin material o sin cantidad válida. Resuelva cada línea antes de confirmar.',
        { parse_mode: 'HTML' },
      );
      return true;
    }

    await patchMeta(supabase, params.chatId, fresh, {
      recepcion_campo_idempotency_key: clave.key,
      recepcion_campo_confirmando_at: new Date().toISOString(),
    });

    const fotos = fm.fotos_storage_paths ?? [];
    const tipoRecepcion = tipoRpcRecepcion(fm.flujo, fm.naturaleza);
    const origenPrestamoLabel = etiquetaOrigenPrestamo({
      origenUbicacionNombre: fm.origen_prestamo_nombre,
      origenTexto: fm.origen_prestamo_texto,
    });
    const docResuelto = await resolverNumeroDocumentoRecepcionUnico(supabase, {
      tipo: tipoRecepcion,
      numDoc: fm.num_doc ?? 'S/N',
      proyectoId,
    });
    const proveedorNombre =
      fm.proveedor_nombre?.trim() ||
      (esPrestamo ? `Préstamo · ${origenPrestamoLabel}` : 'Proveedor');

    // Antiduplicado: si la misma entrega (nº de documento, proveedor y cantidades) ya ingresó
    // stock por otra vía (p. ej. la factura del comprador por el canal), se enlaza la recepción
    // a esa compra y NO se suma stock ni se crea otra compra.
    const compraDuplicada =
      !esPrestamo && tipoRecepcionConAntiduplicado(tipoRecepcion)
        ? await buscarCompraDuplicadaParaRecepcion(supabase, {
            proyectoId,
            ubicacionId: fm.ubicacion_id,
            numDoc: docResuelto.generado ? '' : docResuelto.numDoc,
            proveedorNombre,
            proveedorId: fm.proveedor_id,
            lineas,
            idempotencyKey: clave.key,
          })
        : null;

    const resultado = compraDuplicada
      ? await registrarRecepcionEnlazadaACompra(supabase, {
          compra: compraDuplicada,
          proyectoId,
          ubicacionId: fm.ubicacion_id,
          proveedorNombre,
          numDoc: docResuelto.numDoc,
          tipoRecepcion,
          soporteStoragePath: fm.soporte_storage_path ?? fotos[0],
          observaciones: fm.observaciones,
          idempotencyKey: clave.key,
          lineas: lineas.map((l) => ({
            material_id: l.material_id,
            cantidad: Number(l.cantidad),
            unidad: l.unidad,
            descripcion: l.material_nombre,
          })),
        })
      : await registrarIngresoManual(supabase, {
          proyectoId,
          ubicacionId: fm.ubicacion_id,
          proveedorNombre,
          proveedorId: fm.proveedor_id,
          numDoc: docResuelto.numDoc,
          lineas,
          origenLabel: etiquetaOrigen(fm.flujo, fm.naturaleza),
          tipoRecepcion,
          observaciones: fm.observaciones,
          soporteStoragePath: fm.soporte_storage_path ?? fotos[0],
          soporteFileName: fm.soporte_file_name,
          soporteMimeType: fm.soporte_mime_type,
          fotosCount: fotos.length || (fm.soporte_storage_path ? 1 : 0),
          telegramUserId: fm.telegram_user_id,
          idempotencyKey: clave.key,
          precargaId: fm.precarga_id,
          chatId: params.chatId,
        });

    if (!resultado.ok) {
      await patchMeta(supabase, params.chatId, await getTelegramEstado(supabase, params.chatId), {
        recepcion_campo_confirmando_at: undefined,
      });
      const rpcMsg = resultado.error;
      const avisoMigracion = /tipo inválido|prestamo/i.test(rpcMsg)
        ? '\n<i>Si aparece «tipo inválido», aplique la migración 410 (préstamo en recepción de campo).</i>'
        : '';
      await sendTelegramMessage(params.chatId, `❌ ${rpcMsg}${avisoMigracion}`, { parse_mode: 'HTML' });
      return true;
    }

    await patchMeta(supabase, params.chatId, await getTelegramEstado(supabase, params.chatId), {
      recepcion_campo_registrada_id: resultado.recepcionId,
      recepcion_campo_idempotency_key: clave.key,
      recepcion_campo_confirmando_at: undefined,
      num_doc: docResuelto.numDoc,
      num_doc_usuario: docResuelto.numDocUsuario ?? undefined,
      documento_interno: docResuelto.generado,
    });

    let avisoContabilidad = '';
    let contaOk = false;
    if (esPrestamo) {
      const salida = await aplicarSalidaOrigenPrestamo(supabase, {
        origenUbicacionId: fm.origen_prestamo_ubicacion_id,
        origenTexto: fm.origen_prestamo_texto || fm.origen_prestamo_nombre,
        destinoNombre: fm.ubicacion_nombre,
        recepcionId: resultado.recepcionId,
        lineas,
      });
      const obsPrestamo = observacionesPrestamoRecepcion({
        origen: origenPrestamoLabel,
        salidaPendiente: salida.pendiente,
        extra: fm.observaciones,
      });
      await persistirMetadatosPrestamoRecepcion(supabase, {
        recepcionId: resultado.recepcionId,
        origenUbicacionId: fm.origen_prestamo_ubicacion_id,
        origenTexto: fm.origen_prestamo_texto || (fm.origen_prestamo_ubicacion_id ? null : origenPrestamoLabel),
        salidaPendiente: salida.pendiente,
        observaciones: obsPrestamo,
        numDoc: docResuelto.numDoc,
        numDocUsuario: docResuelto.numDocUsuario,
        documentoInterno: docResuelto.generado,
      });
      avisoContabilidad = salida.pendiente
        ? `\n\n🔄 Préstamo registrado. <b>No</b> se creó compra ni gasto.\n⚠️ ${salida.motivo}`
        : '\n\n🔄 Préstamo registrado. Entrada en este almacén y salida en el origen. <b>No</b> se creó compra ni gasto.';
    } else if (compraDuplicada) {
      avisoContabilidad =
        '\n\n♻️ Esta entrega ya estaba registrada en la compra ' +
        `<b>${escHtml(compraDuplicada.invoice_number)}</b>. ` +
        'Enlacé su recepción a esa compra: <b>no sumé stock otra vez</b> ni creé otra compra.';
      contaOk = true;
    } else {
      const lineasConta = lineas.map((l) => ({
        material_id: l.material_id,
        material_nombre: l.material_nombre,
        unidad: l.unidad,
        cantidad: Number(l.cantidad),
      }));
      const conta = await sincronizarContabilidadDesdeRecepcionCampo(supabase, {
        recepcionCampoId: resultado.recepcionId,
        proyectoId,
        ubicacionId: fm.ubicacion_id,
        entidadId: fm.entidad_id,
        proveedorNombre,
        numDoc: docResuelto.numDoc,
        tipoRecepcion,
        lineas: lineasConta,
        soporteStoragePath: fm.soporte_storage_path ?? fotos[0],
      });
      contaOk = conta.ok && !conta.sinContabilidad;
      if (!conta.ok) {
        avisoContabilidad =
          `\n\n⚠️ Stock registrado, pero no se reflejó en compras: ${conta.error}` +
          '\n<i>Quedó marcado para reintento. Un administrador puede ejecutar el sync contable.</i>';
      } else if (conta.provisional) {
        avisoContabilidad =
          '\n\n📋 Contabilidad provisional registrada. Concilie con la factura fiscal cuando llegue.';
      } else {
        avisoContabilidad =
          '\n\n📋 Contabilidad provisional registrada (conciliación fiscal posterior).';
      }
    }

    if (fm.precarga_id) {
      try {
        await marcarNotaPrecargadaIngresada(supabase, fm.precarga_id, resultado.recepcionId);
      } catch {
        /* el stock ya quedó registrado; no bloquear */
      }
    }

    const borradorToken = fm.recepcion_campo_token?.trim();
    if (borradorToken) {
      try {
        await marcarBorradorRecepcionConsumido(supabase, borradorToken, resultado.recepcionId);
      } catch {
        /* no bloquear éxito */
      }
    }

    await setTelegramContexto(supabase, params.chatId, {
      contexto: 'menu',
      pending_factura_id: null,
      metadata: {},
    });

    const suffixAlmacenConta = esPrestamo
      ? ''
      : contaOk
        ? ' (almacén + contabilidad)'
        : ' (solo almacén)';
    const tituloExito = compraDuplicada
      ? '♻️ <b>Entrega ya registrada · no se duplicó el stock</b>\n\n'
      : esPrestamo
        ? '✅ <b>Préstamo / transferencia registrado</b>\n\n'
        : fm.flujo === FLUJO_EMERGENCIA
          ? `✅ <b>Ingreso sin nota registrado</b>${suffixAlmacenConta}\n\n`
          : fm.flujo === FLUJO_NOTA_ENTREGA
            ? `✅ <b>Nota de entrega registrada</b>${suffixAlmacenConta}\n\n`
            : fm.flujo === FLUJO_INGRESO_FACTURA_MANUAL
              ? `✅ <b>Factura ingresada</b>${suffixAlmacenConta}\n\n`
              : `✅ <b>Ingreso a almacén registrado</b>${suffixAlmacenConta}\n\n`;
    const detalleExito = esPrestamo
      ? `Origen: ${origenPrestamoLabel} · #${docResuelto.numDoc}`
      : `${proveedorNombre} · #${docResuelto.numDoc}`;
    await sendTelegramMessage(
      params.chatId,
      tituloExito + detalleExito + avisoContabilidad,
      { parse_mode: 'HTML' },
    );
    return true;
  }

  await answerCallbackQuery(params.callbackId, MENSAJE_INGRESO_PASO_VENCIDO, true);
  return true;
}

export async function manejarTextoIngresoManual(
  supabase: SupabaseClient,
  chatId: string,
  texto: string,
  userId?: string,
  username?: string | null,
): Promise<boolean> {
  const estado = await getTelegramEstado(supabase, chatId);
  if (!esFlujoIngresoManual(estado)) return false;

  const m = meta(estado);
  const paso = m.paso;
  const trimmed = texto.trim();

  if (paso === 'foto_inicial') {
    await sendTelegramMessage(chatId, '📷 Primero envíe la <b>foto</b> de la factura.', { parse_mode: 'HTML' });
    return true;
  }

  if (paso === 'web') {
    const link = urlRecepcionDesdeMetadata(m);
    await sendTelegramMessage(
      chatId,
      '🌐 Complete el ingreso en la app web. Obra y almacén ya están precargados.',
      {
        parse_mode: 'HTML',
        ...(link
          ? { reply_markup: { inline_keyboard: [[{ text: '🌐 Abrir recepción', url: link }]] } }
          : {}),
      },
    );
    return true;
  }

  if (paso === 'naturaleza') {
    await sendTelegramMessage(
      chatId,
      'Use los botones: <b>compra/emergencia</b> o <b>préstamo/transferencia</b>.',
      { parse_mode: 'HTML' },
    );
    return true;
  }

  if (paso === 'origen_prestamo') {
    if (trimmed.length < 2) {
      await sendTelegramMessage(
        chatId,
        'Escribe el origen (mín. 2 caracteres), p. ej. <code>Juan Griego</code>, o elija de la lista.',
        { parse_mode: 'HTML' },
      );
      return true;
    }
    await continuarTrasOrigenPrestamo(supabase, chatId, estado, {
      nombre: trimmed,
      textoLibre: true,
    });
    return true;
  }

  if (paso === 'proveedor') {
    if (trimmed.length < MIN_PROVEEDOR) {
      await sendTelegramMessage(
        chatId,
        `✏️ El proveedor es obligatorio (mín. ${MIN_PROVEEDOR} caracteres).`,
        { parse_mode: 'HTML' },
      );
      return true;
    }
    await avanzarTrasProveedor(supabase, chatId, estado, {
      proveedorNombre: trimmed,
      telegramUserId: userId,
      telegramUsername: username ?? null,
    });
    return true;
  }

  if (paso === 'num_doc') {
    const numDoc = sanitizarNumeroDocumentoMovimiento(trimmed) ?? 'S/N';
    await continuarTrasNumDocIngreso(supabase, chatId, estado, numDoc);
    return true;
  }

  if (paso === 'ocr_factura') {
    const numDoc = sanitizarNumeroDocumentoMovimiento(trimmed) ?? 'S/N';
    await continuarTrasNumDocIngreso(supabase, chatId, estado, numDoc);
    return true;
  }

  if (paso === 'material_nuevo') {
    if (trimmed.length < 2) {
      await sendTelegramMessage(
        chatId,
        'Nombre muy corto. Escribe al menos 2 caracteres (ej. <code>Cemento gris</code>).',
        { parse_mode: 'HTML' },
      );
      return true;
    }
    if (!estado.proyecto_id) return true;
    await enviarPickerUnidadMaterialNuevo(supabase, chatId, trimmed);
    return true;
  }

  if (paso === 'material_nuevo_unidad') {
    const unidad = normalizarCodigoUnidad(trimmed);
    const nombreNuevo = meta(estado).draft_nombre_nuevo?.trim();
    if (!nombreNuevo || !estado.proyecto_id) {
      await sendTelegramMessage(chatId, '❌ Reinicia el material. Elige de nuevo «Agregar material nuevo».', {
        parse_mode: 'HTML',
      });
      return true;
    }
    if (debePedirCategoriaMaterialIngreso(meta(estado).flujo, true)) {
      await patchMeta(supabase, chatId, estado, { draft_unidad: unidad });
      await enviarPickerCategoriaMaterialIngreso(supabase, chatId, nombreNuevo);
      return true;
    }
    try {
      const material = await crearOResolverMaterialObra(supabase, {
        proyectoId: estado.proyecto_id,
        nombre: nombreNuevo,
        unidad,
        ubicacionId: meta(estado).ubicacion_id,
        entidadId: meta(estado).entidad_id,
      });
      await usarMaterialEnDraft(supabase, chatId, {
        materialId: material.id,
        nombre: material.nombre,
        unidad: material.unidad,
        creado: material.creado,
      });
    } catch (err) {
      await sendTelegramMessage(
        chatId,
        `❌ ${err instanceof Error ? err.message : 'No se pudo crear el material'}`,
        { parse_mode: 'HTML' },
      );
    }
    return true;
  }

  if (paso === 'categoria') {
    await sendTelegramMessage(
      chatId,
      'Elige la <b>categoría del material</b> con los botones del mensaje anterior, u omita.',
      { parse_mode: 'HTML' },
    );
    return true;
  }

  if (paso === 'ocr_resumen') {
    await sendTelegramMessage(
      chatId,
      'Use los botones para confirmar, corregir o descartar la línea, o /cancelar.',
      { parse_mode: 'HTML' },
    );
    return true;
  }

  if (paso === 'cantidad') {
    const qty = Number(trimmed.replace(',', '.'));
    if (!Number.isFinite(qty) || qty <= 0) {
      await sendTelegramMessage(chatId, 'Cantidad inválida. Escriba un número mayor a cero.', {
        parse_mode: 'HTML',
      });
      return true;
    }
    await patchMeta(supabase, chatId, estado, { draft_cantidad: qty });
    let estadoQty = await getTelegramEstado(supabase, chatId);
    const flujoQty = flujoActivo(estadoQty);
    if (flujoTelegramCompletoEnBot(flujoQty)) {
      estadoQty = await asegurarMaterialDraftIdParaCantidad(supabase, chatId, estadoQty);
      await patchMeta(supabase, chatId, estadoQty, {
        draft_cantidad: qty,
        draft_forma_ingreso: formaIngresoDefaultDesdeFlujoTelegram(flujoQty),
      });
      await finalizarLineaDraft(
        supabase,
        chatId,
        await getTelegramEstado(supabase, chatId),
      );
    } else {
      await preguntarFormaIngresoLinea(supabase, chatId, estadoQty);
    }
    return true;
  }

  if (paso === 'observacion') {
    const obs = observacionDesdeTexto(trimmed);
    await patchMeta(supabase, chatId, estado, {
      paso: 'confirmar',
      observaciones: obs,
      telegram_user_id: userId ?? meta(estado).telegram_user_id,
      telegram_username: username ?? meta(estado).telegram_username,
    });
    await enviarConfirmacion(supabase, chatId, await getTelegramEstado(supabase, chatId));
    return true;
  }

  if (paso === 'foto_linea') {
    await sendTelegramMessage(
      chatId,
      'Envíe la foto de esta línea o pulse <b>Omitir foto</b> en el mensaje anterior.',
      { parse_mode: 'HTML' },
    );
    return true;
  }

  if (paso === 'forma_ingreso') {
    await sendTelegramMessage(chatId, 'Elija la <b>forma de ingreso</b> con los botones de arriba.', {
      parse_mode: 'HTML',
    });
    return true;
  }

  if (paso === 'foto') {
    await sendTelegramMessage(
      chatId,
      fotoMovimientoObligatoria()
        ? MENSAJE_FOTO_OBLIGATORIA
        : 'Envíe la foto o pulse <b>Omitir foto</b> en el mensaje anterior.',
      { parse_mode: 'HTML' },
    );
    return true;
  }

  await sendTelegramMessage(chatId, MENSAJE_INGRESO_USAR_BOTONES, { parse_mode: 'HTML' });
  return true;
}

export async function manejarFotoIngresoManual(params: {
  supabase: SupabaseClient;
  chatId: string;
  userId: string;
  username?: string | null;
  buffer: Buffer;
  mimeType: string;
  ext: string;
  fileName?: string;
  caption?: string;
}): Promise<boolean> {
  const estado = await getTelegramEstado(params.supabase, params.chatId);
  if (!esFlujoIngresoManual(estado)) return false;

  const paso = meta(estado).paso;
  if (paso === 'foto_inicial') return recibirFotoInicialIngreso(params);
  if (paso === 'ocr_factura') {
    if (!estado.proyecto_id) return false;
    try {
      const m0 = meta(estado);
      const storagePath = `recepciones-campo/telegram-ocr-${params.chatId}/${Date.now()}.${params.ext}`;
      const { error: upErr } = await params.supabase.storage
        .from(PROCUREMENT_DOCUMENTS_BUCKET)
        .upload(storagePath, params.buffer, { contentType: params.mimeType, upsert: false });
      if (upErr) throw upErr;

      const { data: extracted } = await extractPurchaseInvoiceFromFile({
        buffer: params.buffer,
        mimeType: params.mimeType,
        fileName: params.fileName ?? `factura.${params.ext}`,
      });

      const proveedorOcr = String(extracted.supplier_name ?? '').trim();
      const numDoc = String(extracted.invoice_number ?? 'S/N').trim() || 'S/N';
      const mapeo = await mapearItemsOcrAPendientes(
        params.supabase,
        extracted.items ?? [],
        estado.proyecto_id,
      );
      const lineasOcr = mapeo.lineas;

      if (!lineasOcr.length) {
        await sendTelegramMessage(
          params.chatId,
          '❌ No leí cantidades en el documento.\n\n' +
            'Si es un formulario preimpreso, escriba el número y cargue solo lo que recibió.',
          { parse_mode: 'HTML' },
        );
        return true;
      }

      const avisoSinResolver =
        mapeo.sinResolver > 0
          ? `${mapeo.sinResolver} artículo(s) no se vincularon al catálogo; podrá buscarlos o agregarlos.`
          : undefined;
      const fotosPrevias = m0.fotos_storage_paths ?? [];

      await patchMeta(params.supabase, params.chatId, estado, {
        num_doc: numDoc,
        ...(m0.proveedor_nombre?.trim()
          ? {}
          : proveedorOcr
            ? { proveedor_nombre: proveedorOcr }
            : {}),
        ocr_lineas_pendientes: lineasOcr,
        ocr_aviso_sin_resolver: avisoSinResolver,
        soporte_storage_path: storagePath,
        soporte_file_name: params.fileName ?? `factura-ocr.${params.ext}`,
        soporte_mime_type: params.mimeType,
        fotos_storage_paths: [...fotosPrevias, storagePath],
        lineas: m0.lineas ?? [],
        telegram_user_id: params.userId,
        telegram_username: params.username ?? null,
      });

      await sendTelegramMessage(
        params.chatId,
        `✅ <b>Factura leída por IA</b>\n\n` +
          `📄 Nº <code>${escHtml(numDoc)}</code>\n` +
          `📦 ${lineasOcr.length} artículo(s) detectado(s).\n\n` +
          'Revise el resumen y confirme cada línea.',
        { parse_mode: 'HTML' },
      );

      await iniciarSiguienteLineaOcrPendiente(
        params.supabase,
        params.chatId,
        await getTelegramEstado(params.supabase, params.chatId),
      );
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Error OCR';
      await sendTelegramMessage(
        params.chatId,
        `❌ No se pudo leer la factura.\n${escHtml(msg)}\n\n` +
          'Escriba el número de factura para continuar manualmente, o reintente con otra foto.',
        { parse_mode: 'HTML' },
      );
    }
    return true;
  }
  if (paso === 'web') {
    const link = urlRecepcionDesdeMetadata(meta(estado));
    await sendTelegramMessage(
      params.chatId,
      '🌐 Suba las fotos y complete el ingreso en la app web.',
      {
        parse_mode: 'HTML',
        ...(link
          ? { reply_markup: { inline_keyboard: [[{ text: '🌐 Abrir recepción', url: link }]] } }
          : {}),
      },
    );
    return true;
  }
  if (paso === 'foto_linea') {
    if (!estado.proyecto_id) return false;

    const storagePath = `recepciones-campo/telegram-${params.chatId}/${Date.now()}.${params.ext}`;
    const { error } = await params.supabase.storage
      .from(PROCUREMENT_DOCUMENTS_BUCKET)
      .upload(storagePath, params.buffer, { contentType: params.mimeType, upsert: false });

    if (error) {
      await sendTelegramMessage(params.chatId, '❌ No se pudo guardar la foto.', { parse_mode: 'HTML' });
      return true;
    }

    await patchMeta(params.supabase, params.chatId, estado, {
      draft_soporte_storage_path: storagePath,
      draft_soporte_file_name: params.fileName ?? `telegram-linea.${params.ext}`,
      draft_soporte_mime_type: params.mimeType,
      telegram_user_id: params.userId,
      telegram_username: params.username ?? null,
    });

    await sendTelegramMessage(params.chatId, '✅ Foto guardada para esta línea.', { parse_mode: 'HTML' });
    await finalizarLineaDraft(
      params.supabase,
      params.chatId,
      await getTelegramEstado(params.supabase, params.chatId),
    );
    return true;
  }

  if (paso !== 'foto' && paso !== 'observacion') {
    await sendTelegramMessage(params.chatId, MENSAJE_INGRESO_USAR_BOTONES, { parse_mode: 'HTML' });
    return true;
  }
  if (!estado.proyecto_id) {
    await sendTelegramMessage(params.chatId, MENSAJE_INGRESO_USAR_BOTONES, { parse_mode: 'HTML' });
    return true;
  }

  const storagePath = `recepciones-campo/telegram-${params.chatId}/${Date.now()}.${params.ext}`;
  const { error } = await params.supabase.storage
    .from(PROCUREMENT_DOCUMENTS_BUCKET)
    .upload(storagePath, params.buffer, { contentType: params.mimeType, upsert: false });

  if (error) {
    await sendTelegramMessage(params.chatId, '❌ No se pudo guardar la foto.', { parse_mode: 'HTML' });
    return true;
  }

  const fotos = [...(meta(estado).fotos_storage_paths ?? []), storagePath];
  await patchMeta(params.supabase, params.chatId, estado, {
    soporte_storage_path: meta(estado).soporte_storage_path ?? storagePath,
    soporte_file_name: params.fileName ?? `telegram-soporte.${params.ext}`,
    soporte_mime_type: params.mimeType,
    fotos_storage_paths: fotos,
    telegram_user_id: params.userId,
    telegram_username: params.username ?? null,
    paso: 'foto',
    observaciones: params.caption?.trim() || meta(estado).observaciones,
  });

  await sendTelegramMessage(
    params.chatId,
    `✅ Foto ${fotos.length} guardada.\n\nPuedes enviar más fotos o pulsar <b>Listo con fotos</b>.`,
    {
      parse_mode: 'HTML',
      reply_markup: tecladoSoporteFotosTelegram(PREFIX),
    },
  );
  return true;
}

export function esComandoIngresoManual(texto: string): boolean {
  const t = texto.trim().toLowerCase().split(/\s+/)[0]?.split('@')[0] ?? '';
  return t === '/ingresomanual' || t === '/sinnota';
}

/** Comandos que inician el flujo nota de entrega → stock (depositario). */
export function esComandoNotaEntregaIngreso(texto: string): boolean {
  const t = texto.trim().toLowerCase().split(/\s+/)[0]?.split('@')[0] ?? '';
  return (
    t === '/nota' ||
    t === '/notaentrega' ||
    t === '/entrada' ||
    t === '/ingresonotas' ||
    t === '/ingresonota'
  );
}

/** Comandos que inician ingreso urgente sin documentos fiscales. */
export function esComandoEmergenciaIngreso(texto: string): boolean {
  const t = texto.trim().toLowerCase().split(/\s+/)[0]?.split('@')[0] ?? '';
  return (
    t === '/emergencia' ||
    t === '/urgente' ||
    t === '/ingresoemergencia' ||
    t === '/emergencias'
  );
}
