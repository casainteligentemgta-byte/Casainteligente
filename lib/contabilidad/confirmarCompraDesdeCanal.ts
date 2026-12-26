import type { SupabaseClient } from '@supabase/supabase-js';
/**
 * Confirmación de compras desde canal Telegram / web.
 *
 * Imputación contable: las filas en `contabilidad_compras` usan `proyecto_id` y
 * `entidad_id` (patrono fiscal en `ci_entidades`). No hay `customer_id` en compras;
 * el vínculo al CRM es indirecto vía `ci_proyectos.customer_id` → `customers`
 * (puede ser null en obras tipo talento / patrono DIMAQUINAS).
 */
import {
  liberarConfirmacionCompraCanal,
  reclamarConfirmacionCompraCanal,
} from '@/lib/canal/reservarFacturaCanalTelegram';
import {
  MENSAJE_FACTURA_DUPLICADA,
  esErrorFacturaDuplicada,
} from '@/lib/canal/facturaDuplicada';
import { buscarCompraContablePorFactura } from '@/lib/contabilidad/buscarCompraContablePorFactura';
import { updateContabilidadCompraRow } from '@/lib/contabilidad/updateContabilidadCompraRow';
import { aplicarDefaultsCcoCompraTelegram } from '@/lib/contabilidad/cco/aplicarDefaultsCcoCompraTelegram';
import {
  condicionPagoExtractedConfirmada,
  diasCreditoExtractedValido,
  formaPagoExtractedCompleta,
  monedaExtractedConfirmada,
  normalizarMonedaExtracted,
  payloadCondicionPagoCompra,
  type ExtractedCanalHeader,
} from '@/lib/contabilidad/extractedCanal';
import type { LineaCompraContabilidadInput } from '@/lib/contabilidad/registerCompraDesdeRecepcion';
import { registerCompraDesdeRecepcion } from '@/lib/contabilidad/registerCompraDesdeRecepcion';
import { resolverEntidadIdDesdeProyecto } from '@/lib/contabilidad/resolverEntidadProyecto';
import {
  IMPUTACION_ENTIDAD,
  IMPUTACION_OBRA,
} from '@/lib/contabilidad/imputacionCompra';
import type { ClasificacionGastoEntidad } from '@/lib/contabilidad/clasificacionGastoEntidad';
import {
  montoEnMonedaOriginal,
  payloadCompraBimonetario,
  resolverMontosCompraBimonetario,
  type MontosCompraBimonetario,
} from '@/lib/contabilidad/comprasBimonetario';
import { copiarDocumentoProcurementAInvoice } from '@/lib/almacen/procurementDocumentStorage';
import {
  auditoriaFechaCompra,
  exigeConfirmacionFechaAnomala,
  FechaCompraAnomalaError,
} from '@/lib/contabilidad/auditoriaFechaCompra';
import {
  asegurarMaterialesLineasCompra,
  mensajeLineasSinMaterialSku,
} from '@/lib/almacen/resolverMaterialIdPorSku';
import { encaminarMercanciaFactura } from '@/lib/compras/encaminarMercanciaFactura';
import { mensajeBloqueoConfirmacion } from '@/lib/compras/validarLecturaFactura';
import { esNotaEntregaCanal } from '@/lib/compras/notaEntregaCanal';
import {
  esNumeroFacturaVacio,
  generarNumeroPropioSinNumero,
} from '@/lib/contabilidad/numeroFacturaSinNumero';

export function linkConfirmarCompraTelegram(pendingId: string, baseUrl?: string): string {
  const base = (
    baseUrl ??
    process.env.NEXT_PUBLIC_BASE_URL ??
    process.env.NEXT_PUBLIC_APP_URL ??
    'https://casainteligente.company'
  )
    .trim()
    .replace(/\/$/, '');
  return `${base}/contabilidad/compras/telegram/${pendingId}`;
}

type PendienteRow = {
  id: string;
  estado: string;
  extracted: ExtractedCanalHeader | null;
  proyecto_id: string | null;
  entidad_id: string | null;
  ubicacion_destino_id: string | null;
  document_storage_path: string | null;
  document_file_name: string | null;
  document_mime_type: string | null;
  purchase_invoice_id: string | null;
  chat_id?: string | number | null;
  chat_label?: string | null;
};

function detalleLogCompraBimonetaria(
  facturaNum: string,
  compraId: string,
  montos: MontosCompraBimonetario,
): string {
  const fmt = (n: number) =>
    Number.isFinite(n) ? n.toLocaleString('es-VE', { maximumFractionDigits: 2 }) : '—';
  return (
    `Nº ${facturaNum} · compra ${compraId}\n` +
    `Moneda origen: ${montos.monedaOriginal}\n` +
    `Total Bs: ${fmt(montos.montoVes)}\n` +
    `Total USD: ${fmt(montos.montoUsd)}\n` +
    `Tasa BCV: ${fmt(montos.tasaApplied)} Bs/USD`
  );
}

function auditarCompraConfirmadaCanal(params: {
  row: PendienteRow;
  compraId: string;
  facturaNum: string;
  yaExistia: boolean;
  montos: MontosCompraBimonetario;
  extracted?: ExtractedCanalHeader | null;
}): void {
  if (params.yaExistia) return;
  void import('@/lib/telegram/logBotAuditoria').then(({ notificarEventoSistemaLogAsync }) => {
    void import('@/lib/compras/proveedorMemoria').then(({ textoAnomaliasParaNotificacion }) => {
      const alertas = textoAnomaliasParaNotificacion(params.extracted?.anomalias ?? []);
      notificarEventoSistemaLogAsync({
        chatId: params.row.chat_id != null ? String(params.row.chat_id) : null,
        chatLabel: params.row.chat_label,
        modulo: 'Contabilidad · Compra',
        evento: alertas ? 'Compra confirmada · con alertas' : 'Compra confirmada en cuadro',
        detalle:
          detalleLogCompraBimonetaria(params.facturaNum, params.compraId, params.montos) +
          (alertas ? `\n${alertas}` : ''),
      });
    });
  });
}

function lineasDesdeExtracted(ex: ExtractedCanalHeader): LineaCompraContabilidadInput[] {
  return (ex.items ?? [])
    .filter((it) => String(it.description ?? '').trim())
    .map((it) => {
      const cantidad = Number(it.quantity) > 0 ? Number(it.quantity) : 1;
      const precio = Number(it.unit_price) >= 0 ? Number(it.unit_price) : 0;
      return {
        descripcion: String(it.description ?? '').trim(),
        item_code: String(it.item_code ?? '').trim() || null,
        unidad: String(it.unit ?? 'UND').trim() || 'UND',
        cantidad,
        precio_unitario: precio,
        ...(String(it.material_id ?? '').trim() ? { material_id: String(it.material_id).trim() } : {}),
      };
    });
}

async function retornarDesdeCompraExistente(
  supabase: SupabaseClient,
  params: {
    pendingId: string;
    purchaseInvoiceId: string;
    compraId: string;
    proyectoId: string;
    ubicacionDestinoId: string;
    entidadId: string;
    extracted: ExtractedCanalHeader;
  },
): Promise<{
  compraId: string;
  purchaseInvoiceId: string;
  yaExistia: boolean;
  cuarentena?: { lineasCreadas: number; yaExistia: boolean; notificado?: boolean };
}> {
  await supabase
    .from('ci_facturas_canal_pendientes')
    .update({
      estado: 'confirmado',
      proyecto_id: params.proyectoId,
      ubicacion_destino_id: params.ubicacionDestinoId,
      ...(params.entidadId ? { entidad_id: params.entidadId } : {}),
      purchase_invoice_id: params.purchaseInvoiceId,
      extracted: params.extracted,
      mensaje_error: null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', params.pendingId);

  // Cuarentena + aviso al depositario + retiro para Logística (antes este camino no creaba retiro).
  const mercancia = await encaminarMercanciaFactura(supabase, {
    purchaseInvoiceId: params.purchaseInvoiceId,
    contabilidadCompraId: params.compraId,
    proyectoId: params.proyectoId,
    ubicacionDestinoId: params.ubicacionDestinoId,
    numeroFactura: params.extracted.invoice_number ?? null,
    proveedorNombre: params.extracted.supplier_name ?? null,
  });
  if (mercancia.error) throw new Error(mercancia.error);
  const cuarentena = {
    lineasCreadas: mercancia.lineasCuarentena,
    yaExistia: mercancia.cuarentenaYaExistia,
  };
  const notificado = mercancia.notificado;
  return {
    compraId: params.compraId,
    purchaseInvoiceId: params.purchaseInvoiceId,
    yaExistia: true,
    cuarentena: { ...cuarentena, notificado },
  };
}

export async function confirmarCompraDesdeCanal(
  supabase: SupabaseClient,
  params: {
    pendingId: string;
    proyectoId: string;
    ubicacionDestinoId: string;
    entidadId?: string;
    /** Gasto absorbido por la entidad; no entra en valuación AD. */
    imputacionEntidad?: boolean;
    extractedOverride?: ExtractedCanalHeader;
    lineasOverride?: LineaCompraContabilidadInput[];
    confirmarFechaAnomala?: boolean;
    clasificacionGastoEntidad?: ClasificacionGastoEntidad | null;
    procuraId?: string | null;
  },
): Promise<{
  compraId: string;
  purchaseInvoiceId: string;
  yaExistia: boolean;
  cuarentena?: { lineasCreadas: number; yaExistia: boolean; notificado?: boolean };
}> {
  const { data: pendiente, error: pErr } = await supabase
    .from('ci_facturas_canal_pendientes')
    .select(
      'id,estado,extracted,entidad_id,proyecto_id,ubicacion_destino_id,document_storage_path,document_file_name,document_mime_type,purchase_invoice_id,chat_id,chat_label',
    )
    .eq('id', params.pendingId)
    .single();

  if (pErr || !pendiente) {
    throw new Error(pErr?.message ?? 'Factura de Telegram no encontrada');
  }

  const row = pendiente as PendienteRow;
  if (row.estado === 'confirmado' && row.purchase_invoice_id) {
    const { data: compraExistente } = await supabase
      .from('contabilidad_compras')
      .select('id')
      .eq('purchase_invoice_id', row.purchase_invoice_id)
      .maybeSingle();
    if (compraExistente?.id) {
      return retornarDesdeCompraExistente(supabase, {
        pendingId: params.pendingId,
        purchaseInvoiceId: row.purchase_invoice_id,
        compraId: compraExistente.id,
        proyectoId: params.proyectoId.trim() || row.proyecto_id?.trim() || '',
        ubicacionDestinoId:
          params.ubicacionDestinoId.trim() || row.ubicacion_destino_id?.trim() || '',
        entidadId: params.entidadId?.trim() || row.entidad_id?.trim() || '',
        extracted: params.extractedOverride ?? row.extracted ?? {},
      });
    }
  }

  const reclamo = await reclamarConfirmacionCompraCanal(supabase, params.pendingId);
  if (reclamo.status === 'not_found') {
    throw new Error('Factura de Telegram no encontrada');
  }
  if (reclamo.status === 'already_done') {
    if (reclamo.purchaseInvoiceId) {
      const { data: compraExistente } = await supabase
        .from('contabilidad_compras')
        .select('id')
        .eq('purchase_invoice_id', reclamo.purchaseInvoiceId)
        .maybeSingle();
      if (compraExistente?.id) {
        return retornarDesdeCompraExistente(supabase, {
          pendingId: params.pendingId,
          purchaseInvoiceId: reclamo.purchaseInvoiceId,
          compraId: compraExistente.id,
          proyectoId: params.proyectoId.trim() || row.proyecto_id?.trim() || '',
          ubicacionDestinoId:
            params.ubicacionDestinoId.trim() || row.ubicacion_destino_id?.trim() || '',
          entidadId: params.entidadId?.trim() || row.entidad_id?.trim() || '',
          extracted: params.extractedOverride ?? row.extracted ?? {},
        });
      }
    }
    throw new Error('La compra ya está en contabilidad. Use el botón de ingreso al almacén.');
  }
  if (reclamo.status === 'busy') {
    throw new Error('Otra confirmación está en curso. Espere unos segundos e intente de nuevo.');
  }
  if (reclamo.status === 'invalid') {
    throw new Error(
      reclamo.estado === 'procesando' || reclamo.estado === 'pendiente'
        ? 'La factura aún se está procesando. Espere unos segundos y actualice.'
        : reclamo.estado === 'confirmado'
          ? 'La compra ya está en contabilidad. Use el botón de ingreso al almacén.'
          : `Estado no válido para confirmar: ${reclamo.estado}`,
    );
  }

  const estadoPrevio = reclamo.estadoPrevio;

  try {
    return await confirmarCompraDesdeCanalInterno(supabase, params, row, estadoPrevio);
  } catch (err) {
    await liberarConfirmacionCompraCanal(supabase, params.pendingId, estadoPrevio);
    throw err;
  }
}

async function confirmarCompraDesdeCanalInterno(
  supabase: SupabaseClient,
  params: {
    pendingId: string;
    proyectoId: string;
    ubicacionDestinoId: string;
    entidadId?: string;
    imputacionEntidad?: boolean;
    extractedOverride?: ExtractedCanalHeader;
    lineasOverride?: LineaCompraContabilidadInput[];
    confirmarFechaAnomala?: boolean;
    clasificacionGastoEntidad?: ClasificacionGastoEntidad | null;
    procuraId?: string | null;
  },
  row: PendienteRow,
  _estadoPrevio: string,
): Promise<{
  compraId: string;
  purchaseInvoiceId: string;
  yaExistia: boolean;
  cuarentena?: { lineasCreadas: number; yaExistia: boolean; notificado?: boolean };
}> {
  if (!['extraido', 'error', 'aprobado_sistema'].includes(row.estado) && row.estado !== 'procesando') {
    throw new Error(`Estado no válido para confirmar: ${row.estado}`);
  }

  let extracted = params.extractedOverride ?? row.extracted;
  if (!extracted?.supplier_name?.trim() && !extracted?.invoice_number?.trim()) {
    throw new Error('Sin datos extraídos. Edite la factura o reenvíe la imagen.');
  }
  const bloqueoLectura = mensajeBloqueoConfirmacion(extracted);
  if (bloqueoLectura) {
    throw new Error(bloqueoLectura);
  }
  if (!monedaExtractedConfirmada(extracted.moneda)) {
    throw new Error('Indique si la factura está en bolívares (Bs) o dólares (USD).');
  }
  if (!condicionPagoExtractedConfirmada(extracted.condicion_pago)) {
    throw new Error('Indique si la compra es a contado o a crédito.');
  }
  if (!diasCreditoExtractedValido(extracted)) {
    throw new Error('Indique los días de crédito de la compra.');
  }

  const gastoEntidad = params.imputacionEntidad === true;

  const proyectoIdRaw = params.proyectoId.trim() || row.proyecto_id?.trim() || '';
  let entidadId =
    params.entidadId?.trim() || row.entidad_id?.trim() || '';
  if (!entidadId && proyectoIdRaw) {
    entidadId = (await resolverEntidadIdDesdeProyecto(supabase, proyectoIdRaw)) ?? '';
  }

  if (gastoEntidad) {
    if (!entidadId) {
      throw new Error('Seleccione la entidad que absorbe este gasto.');
    }
  } else if (!proyectoIdRaw) {
    throw new Error('Seleccione el proyecto al que pertenece la compra.');
  }

  const proyectoId = gastoEntidad ? null : proyectoIdRaw;

  const ubicacionDestinoId =
    params.ubicacionDestinoId.trim() || row.ubicacion_destino_id?.trim() || '';
  if (!gastoEntidad && !ubicacionDestinoId) {
    throw new Error('Seleccione el almacén de ingreso del material.');
  }

  const facturaParams = {
    invoice_number: (extracted.invoice_number ?? 'S/N').trim(),
    supplier_rif: extracted.supplier_rif,
    supplier_name: extracted.supplier_name,
  };

  const compraDuplicada = await buscarCompraContablePorFactura(supabase, {
    ...facturaParams,
    proyecto_id: proyectoIdRaw || undefined,
    ignorar_proyecto: true,
  });
  if (compraDuplicada?.id && !gastoEntidad) {
    let purchaseInvoiceId =
      compraDuplicada.purchase_invoice_id?.trim() || row.purchase_invoice_id?.trim() || '';
    if (purchaseInvoiceId) {
      if (!compraDuplicada.purchase_invoice_id?.trim()) {
        await supabase
          .from('contabilidad_compras')
          .update({ purchase_invoice_id: purchaseInvoiceId } as never)
          .eq('id', compraDuplicada.id);
      }
      return retornarDesdeCompraExistente(supabase, {
        pendingId: params.pendingId,
        purchaseInvoiceId,
        compraId: compraDuplicada.id,
        proyectoId: proyectoIdRaw,
        ubicacionDestinoId,
        entidadId,
        extracted,
      });
    }
  }

  // Sin fecha extraída por la IA no se registra con la fecha de hoy: la tasa BCV
  // y el periodo quedarían con un día que no es el de la factura.
  const fechaExtraida = (extracted.date ?? '').slice(0, 10);
  if (!fechaExtraida) {
    throw new Error(
      'La IA no extrajo la fecha de la factura. Edite la factura y registre la fecha antes de confirmar (para que la tasa BCV sea la del día de la factura).',
    );
  }
  const fecha = fechaExtraida;

  // Sin número (nota de entrega, «S/N», «Si»…): número propio único y estable
  // (NE-<fecha>-<id corto>). Con «S/N» chocaba con otra compra «S/N» del mismo proveedor
  // en compras_facturas (UNIQUE numero_factura + proveedor_rif). Queda guardado en la cola
  // para que se vea en la pantalla y un reintento use el mismo número.
  if (esNumeroFacturaVacio(extracted.invoice_number)) {
    extracted = {
      ...extracted,
      invoice_number: generarNumeroPropioSinNumero({
        fecha,
        semilla: params.pendingId,
        tipo: esNotaEntregaCanal(extracted as Record<string, unknown>) ? 'nota_entrega' : 'documento',
      }),
    };
    facturaParams.invoice_number = extracted.invoice_number!;
  }
  const auditFecha = auditoriaFechaCompra(fecha);
  const fechaConfirmada =
    Boolean(params.confirmarFechaAnomala) ||
    Boolean(extracted.fecha_auditoria_confirmada);
  if (exigeConfirmacionFechaAnomala(auditFecha) && !fechaConfirmada) {
    throw new FechaCompraAnomalaError(auditFecha);
  }
  const lineasBase = params.lineasOverride?.length
    ? params.lineasOverride
    : lineasDesdeExtracted(extracted);
  if (lineasBase.length === 0) {
    throw new Error('Agregue al menos una línea con descripción.');
  }

  let lineas = lineasBase;
  let lineasConMaterial = lineasBase;

  if (!gastoEntidad) {
    const resuelto = await asegurarMaterialesLineasCompra(supabase, lineasBase, {
      proyectoId: proyectoIdRaw,
      fecha,
      ubicacionDestinoId,
    });
    lineas = resuelto.lineas;
    lineasConMaterial = lineas.filter((l) => l.material_id?.trim());
    if (!lineasConMaterial.length) {
      const detalle = mensajeLineasSinMaterialSku(resuelto.sinMatch);
      throw new Error(
        detalle ||
          'No se pudo vincular ninguna línea al catálogo. Revise descripciones o códigos SAP en la factura.',
      );
    }
  }

  const sumLineas = lineas.reduce((s, l) => s + l.cantidad * l.precio_unitario, 0);
  const totalManual =
    extracted.total_amount != null && Number(extracted.total_amount) > 0
      ? Number(extracted.total_amount)
      : sumLineas;

  const montos = await resolverMontosCompraBimonetario({
    montoTotal: totalManual,
    moneda: normalizarMonedaExtracted(extracted.moneda),
    fecha,
  });

  let purchaseInvoiceId = row.purchase_invoice_id ?? '';
  let docStoragePath = row.document_storage_path?.trim() || null;
  let docFileName = row.document_file_name?.trim() || null;
  let docMimeType = row.document_mime_type?.trim() || null;

  if (!purchaseInvoiceId) {
    const duplicadaRace = await buscarCompraContablePorFactura(supabase, {
      ...facturaParams,
      ignorar_proyecto: true,
    });
    if (duplicadaRace?.purchase_invoice_id) {
      purchaseInvoiceId = duplicadaRace.purchase_invoice_id;
    }
  }

  if (!purchaseInvoiceId) {
    const invPayload = {
      invoice_number: (extracted.invoice_number ?? 'S/N').trim().slice(0, 80),
      supplier_rif: (extracted.supplier_rif ?? 'S/R').trim().slice(0, 40),
      supplier_name: (extracted.supplier_name ?? 'Proveedor').trim().slice(0, 200),
      date: fecha,
      status: 'REGISTRADA',
      proyecto_id: proyectoId,
      ...(ubicacionDestinoId ? { ubicacion_destino_id: ubicacionDestinoId } : {}),
      ...(entidadId ? { entidad_id: entidadId } : {}),
      ...payloadCompraBimonetario(montos),
      document_storage_path: docStoragePath,
      document_file_name: docFileName,
      document_mime_type: docMimeType,
      ...payloadCondicionPagoCompra(extracted, fecha),
    };

    const { data: inv, error: invErr } = await supabase
      .from('purchase_invoices')
      .insert(invPayload)
      .select('id')
      .single();

    if (esErrorFacturaDuplicada(invErr)) throw new Error(MENSAJE_FACTURA_DUPLICADA);
    if (invErr) throw new Error(`No se pudo crear la factura: ${invErr.message}`);
    purchaseInvoiceId = String((inv as { id: string }).id);
  } else {
    await supabase
      .from('purchase_invoices')
      .update({
        proyecto_id: proyectoId,
        ...(ubicacionDestinoId ? { ubicacion_destino_id: ubicacionDestinoId } : {}),
        ...(entidadId ? { entidad_id: entidadId } : {}),
      })
      .eq('id', purchaseInvoiceId);
  }

  if (docStoragePath && purchaseInvoiceId) {
    const enCarpetaFactura = docStoragePath.startsWith(`${purchaseInvoiceId}/`);
    const enColaCanal = /-pending\//i.test(docStoragePath);
    if (!enCarpetaFactura || enColaCanal) {
      const copiado = await copiarDocumentoProcurementAInvoice(supabase, {
        sourcePath: docStoragePath,
        purchaseInvoiceId,
        fileName: docFileName,
        mimeType: docMimeType,
      });
      if (copiado) {
        docStoragePath = copiado.path;
        docFileName = copiado.fileName;
        docMimeType = copiado.mimeType;
      } else {
        docStoragePath = null;
        docFileName = null;
        docMimeType = null;
      }
      await supabase
        .from('purchase_invoices')
        .update({
          document_storage_path: docStoragePath,
          document_file_name: docFileName,
          document_mime_type: docMimeType,
        })
        .eq('id', purchaseInvoiceId);
    }
  }

  const { compraId, yaExistia } = await registerCompraDesdeRecepcion(supabase, {
    purchase_invoice_id: purchaseInvoiceId,
    proyecto_id: proyectoId,
    invoice_number: (extracted.invoice_number ?? 'S/N').trim(),
    supplier_rif: (extracted.supplier_rif ?? 'S/R').trim(),
    supplier_name: (extracted.supplier_name ?? 'Proveedor').trim(),
    fecha,
    total_amount: montoEnMonedaOriginal(montos),
    moneda: montos.monedaOriginal,
    tasa_bcv_ves_por_usd: montos.tasaApplied,
    total_amount_usd: montos.montoUsd,
    document_storage_path: docStoragePath,
    document_file_name: docFileName,
    lineas,
    origen: 'TELEGRAM',
    ubicacion_destino_id: ubicacionDestinoId || null,
    entidad_id: entidadId || null,
    imputacion: gastoEntidad ? IMPUTACION_ENTIDAD : IMPUTACION_OBRA,
    clasificacion_gasto_entidad: gastoEntidad
      ? params.clasificacionGastoEntidad ?? null
      : null,
    procura_id: params.procuraId?.trim() || null,
  });

  const patchAuditoria = {
    alerta_fecha: auditFecha.nivel === 'ok' ? null : auditFecha.nivel,
    fecha_confirmada_manual:
      auditFecha.nivel === 'critico' ? fechaConfirmada : false,
  };
  const { error: auditErr } = await updateContabilidadCompraRow(supabase, compraId, patchAuditoria);
  if (auditErr && !auditErr.message?.includes('alerta_fecha')) {
    console.warn('[confirmarCompraDesdeCanal] alerta_fecha:', auditErr.message);
  }

  // CCO (obra): tipo/estado/forma de pago + honorarios. Soft-fail si mig. 269 falta.
  if (!gastoEntidad && proyectoId) {
    await aplicarDefaultsCcoCompraTelegram(supabase, {
      compraId,
      proyectoId,
      supplierName: (extracted.supplier_name ?? 'Proveedor').trim(),
      condicionPago: extracted.condicion_pago,
      montoUsd: Number(montos.montoUsd) || 0,
    }).catch((e) => {
      console.warn(
        '[confirmarCompraDesdeCanal] CCO defaults:',
        e instanceof Error ? e.message : e,
      );
    });
  }

  await supabase
    .from('ci_facturas_canal_pendientes')
    .update({
      estado: 'confirmado',
      proyecto_id: proyectoId,
      ubicacion_destino_id: ubicacionDestinoId || null,
      ...(entidadId ? { entidad_id: entidadId } : {}),
      purchase_invoice_id: purchaseInvoiceId,
      extracted,
      mensaje_error: null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', params.pendingId);

  void import('@/lib/compras/proveedorMemoriaDb')
    .then(async ({ refrescarPerfilProveedorTrasConfirmacion, registrarCorreccionesTrasEdicion }) => {
      const original = (extracted.ocr_original ?? row.extracted ?? {}) as Record<string, unknown>;
      await registrarCorreccionesTrasEdicion(supabase, {
        rif: extracted.supplier_rif,
        original,
        corregido: {
          ...(extracted as Record<string, unknown>),
          entidad_id: entidadId,
        },
        origen: 'confirmacion',
      });
      await refrescarPerfilProveedorTrasConfirmacion(supabase, {
        extracted,
        entidadId,
        proyectoId,
        ubicacionDestinoId,
        imputacionEntidad: gastoEntidad,
        clasificacionGastoEntidad: params.clasificacionGastoEntidad,
      });
    })
    .catch((e) => {
      console.warn(
        '[confirmarCompraDesdeCanal] memoria proveedor:',
        e instanceof Error ? e.message : e,
      );
    });

  if (gastoEntidad) {
    auditarCompraConfirmadaCanal({
      row,
      compraId,
      facturaNum: (extracted.invoice_number ?? 'S/N').trim(),
      yaExistia,
      montos,
      extracted,
    });
    return {
      compraId,
      purchaseInvoiceId,
      yaExistia,
      cuarentena: undefined,
    };
  }

  // Cuarentena + aviso al depositario + retiro para Logística.
  const mercancia = await encaminarMercanciaFactura(supabase, {
    purchaseInvoiceId,
    contabilidadCompraId: compraId,
    procuraId: params.procuraId,
    proyectoId,
    ubicacionDestinoId,
    numeroFactura: extracted.invoice_number,
    proveedorNombre: extracted.supplier_name,
    solicitadoPorChatId: row.chat_id,
    lineas: lineasConMaterial.map((l) => ({
      material_id: l.material_id!,
      descripcion: l.descripcion,
      item_code: l.item_code,
      cantidad: l.cantidad,
      precio_unitario: l.precio_unitario,
      unidad: l.unidad,
    })),
  });
  if (mercancia.error) throw new Error(mercancia.error);
  const cuarentena = {
    lineasCreadas: mercancia.lineasCuarentena,
    yaExistia: mercancia.cuarentenaYaExistia,
  };
  const notificado = mercancia.notificado;

  auditarCompraConfirmadaCanal({
    row,
    compraId,
    facturaNum: (extracted.invoice_number ?? 'S/N').trim(),
    yaExistia,
    montos,
    extracted,
  });

  return {
    compraId,
    purchaseInvoiceId,
    yaExistia,
    cuarentena: { ...cuarentena, notificado },
  };
}
