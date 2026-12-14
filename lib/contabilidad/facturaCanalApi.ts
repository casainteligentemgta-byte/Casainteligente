import type { ExtractedCanalHeader } from '@/lib/contabilidad/extractedCanal';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** URL firmada del documento: GET → `{ url, mimeType, fileName }`. */
export function rutaDocumentoPendienteCanal(id: string): string {
  return `/api/facturas-canal/pendientes/${encodeURIComponent(id)}/document`;
}

/**
 * Endpoint de documento para una fila del cuadro: pendientes de canal usan
 * `/api/facturas-canal/.../document`; el resto, `/api/contabilidad/compras/[id]/document`.
 */
export function documentApiPathDesdeCompra(c: {
  id: string;
  pendiente_canal_id?: string | null;
  purchase_invoice_id?: string | null;
}): string | undefined {
  const pendienteId = c.pendiente_canal_id?.trim();
  if (!pendienteId) return undefined;
  if (c.id.startsWith('canal-') || !c.purchase_invoice_id) {
    return rutaDocumentoPendienteCanal(pendienteId);
  }
  return undefined;
}

/** Normaliza id de cola canal (`uuid` o `canal-uuid`). */
export function resolveIdPendienteCanal(raw: string | undefined | null): string {
  let id = String(raw ?? '').trim();
  if (id.startsWith('canal-')) id = id.slice('canal-'.length);
  if (!id || id === 'undefined' || id === 'null') {
    throw new Error('ID de factura no válido. Recarga la página e inténtalo de nuevo.');
  }
  if (!UUID_RE.test(id)) {
    throw new Error('ID de factura no válido.');
  }
  return id;
}

export type PendienteCanal = {
  id: string;
  canal: string;
  chat_id?: string;
  chat_label: string | null;
  estado: string;
  proyecto_id?: string | null;
  entidad_id?: string | null;
  ubicacion_destino_id?: string | null;
  purchase_invoice_id?: string | null;
  document_file_name: string | null;
  document_storage_path?: string | null;
  document_parts?: Array<{
    orden?: number;
    storage_path?: string;
    mime_type?: string;
    file_name?: string;
  }> | null;
  extracted: ExtractedCanalHeader | null;
  mensaje_error: string | null;
  requiere_revision?: boolean | null;
  created_at: string;
};

export type ModoListaCanal = 'default' | 'lista_compras' | 'panel_canal';

export async function listarPendientesCanal(
  modo: ModoListaCanal = 'default',
): Promise<PendienteCanal[]> {
  const q =
    modo === 'lista_compras'
      ? '?para=lista_compras'
      : modo === 'panel_canal'
        ? '?para=panel_canal'
        : '';
  const res = await fetch(`/api/facturas-canal/pendientes${q}`, { cache: 'no-store' });
  const data = (await res.json()) as { pendientes?: PendienteCanal[]; error?: string };
  if (!res.ok) throw new Error(data.error || 'Error al cargar facturas del canal');
  return data.pendientes ?? [];
}

export async function actualizarPendienteCanal(
  rawId: string,
  patch: {
    extracted?: ExtractedCanalHeader;
    estado?: string;
    mensaje_error?: string | null;
    proyecto_id?: string;
    ubicacion_destino_id?: string;
    /** Override autorizado: permite confirmar aunque queden alertas de lectura. */
    marcar_revisado?: boolean;
    /** Versión que tenía quien edita; si cambió, el servidor responde conflicto. */
    expected_updated_at?: string | null;
  },
): Promise<PendienteCanal> {
  const id = resolveIdPendienteCanal(rawId);
  const res = await fetch(`/api/facturas-canal/pendientes/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  const data = (await res.json()) as { pendiente?: PendienteCanal; error?: string };
  if (!res.ok) throw new Error(data.error || 'No se pudo guardar');
  if (!data.pendiente) throw new Error('Respuesta incompleta del servidor');
  return data.pendiente;
}

export type AvisoRechazoResultado = {
  estado: 'enviado' | 'fallo' | 'omitido' | 'ya_avisado';
  motivo?: string;
};

/** «Rechazar» desde la lista del canal, con aviso opcional al comprador por Telegram. */
export async function rechazarPendienteCanal(
  rawId: string,
  opts?: { avisarComprador?: boolean; motivo?: string | null },
): Promise<{ pendiente: PendienteCanal; avisoRechazo?: AvisoRechazoResultado }> {
  const id = resolveIdPendienteCanal(rawId);
  const res = await fetch(`/api/facturas-canal/pendientes/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      estado: 'rechazado',
      avisar_comprador: opts?.avisarComprador === true,
      motivo_rechazo: opts?.motivo?.trim() || null,
    }),
  });
  const data = (await res.json()) as {
    pendiente?: PendienteCanal;
    error?: string;
    aviso_rechazo?: AvisoRechazoResultado;
  };
  if (!res.ok) throw new Error(data.error || 'No se pudo rechazar');
  if (!data.pendiente) throw new Error('Respuesta incompleta del servidor');
  return { pendiente: data.pendiente, avisoRechazo: data.aviso_rechazo };
}

export type RechazarDuplicadoCanalResult = {
  pendiente: PendienteCanal;
  yaExistia: boolean;
  avisoRechazo?: AvisoRechazoResultado;
};

/** URL del rechazo de duplicado (sin crear compra ni tocar inventario). */
export function rutaRechazarDuplicadoPendienteCanal(id: string): string {
  return `/api/facturas-canal/pendientes/${encodeURIComponent(id)}/rechazar-duplicado`;
}

/**
 * «Rechazar duplicado» desde la cola o el detalle. Idempotente si ya estaba rechazada.
 * No crea compras ni mueve stock; deja el motivo en `mensaje_error`.
 */
export async function rechazarDuplicadoPendienteCanal(
  rawId: string,
  opts?: { avisarComprador?: boolean; motivo?: string | null },
): Promise<RechazarDuplicadoCanalResult> {
  const id = resolveIdPendienteCanal(rawId);
  const res = await fetch(rutaRechazarDuplicadoPendienteCanal(id), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      avisar_comprador: opts?.avisarComprador === true,
      motivo: opts?.motivo?.trim() || null,
    }),
  });
  const data = (await res.json()) as {
    pendiente?: PendienteCanal;
    yaExistia?: boolean;
    error?: string;
    aviso_rechazo?: AvisoRechazoResultado;
  };
  if (!res.ok) throw new Error(data.error || 'No se pudo rechazar el duplicado');
  if (!data.pendiente) throw new Error('Respuesta incompleta del servidor');
  return {
    pendiente: data.pendiente,
    yaExistia: Boolean(data.yaExistia),
    avisoRechazo: data.aviso_rechazo,
  };
}

export async function marcarPendienteCanalRevisado(rawId: string): Promise<PendienteCanal> {
  return actualizarPendienteCanal(rawId, { marcar_revisado: true });
}

export type EliminarPendienteCanalResult = {
  materialPermaneceEnStock?: boolean;
};

export async function confirmarCompraCanal(
  rawId: string,
  body: {
    proyecto_id: string;
    ubicacion_destino_id: string;
    entidad_id?: string;
    imputacion_entidad?: boolean;
    clasificacion_gasto_entidad?: string | null;
    extracted?: ExtractedCanalHeader;
    /** Confirmación explícita de propietario (se pide al usuario si no coincide). */
    confirmar_propietario?: boolean;
    /** Fast-track: liberar cuarentena al confirmar (omitir en flujo normal). */
    ingreso_almacen_automatico?: boolean;
  },
): Promise<{
  compraId: string;
  purchaseInvoiceId: string;
  yaExistia: boolean;
  cuarentena?: {
    lineasCreadas: number;
    yaExistia: boolean;
    notificado?: boolean;
  } | null;
  ingresoAlmacen?: {
    success: boolean;
    compraFacturaId?: string;
    yaExistia?: boolean;
    viaCuarentena?: boolean;
    aprobadas?: number;
    error?: string;
  } | null;
}> {
  const id = resolveIdPendienteCanal(rawId);
  const res = await fetch(
    `/api/facturas-canal/pendientes/${encodeURIComponent(id)}/confirmar-compra`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
  );
  const data = (await res.json()) as {
    compraId?: string;
    purchaseInvoiceId?: string;
    yaExistia?: boolean;
    cuarentena?: {
      lineasCreadas: number;
      yaExistia: boolean;
      notificado?: boolean;
    } | null;
    ingresoAlmacen?: {
      success: boolean;
      compraFacturaId?: string;
      yaExistia?: boolean;
      viaCuarentena?: boolean;
      aprobadas?: number;
      error?: string;
    } | null;
    error?: string;
    codigo?: string;
  };
  if (res.status === 409 && data.codigo === 'propietario_no_coincide') {
    const ok = typeof window !== 'undefined' && window.confirm(`${data.error ?? ''}\n\n¿Confirmar de todas formas?`);
    if (!ok) throw new Error('Confirmación cancelada: la factura no es del propietario de la obra elegida');
    return confirmarCompraCanal(rawId, { ...body, confirmar_propietario: true });
  }
  if (!res.ok) throw new Error(data.error || 'No se pudo registrar la compra');
  if (!data.compraId) throw new Error('Respuesta incompleta del servidor');
  return {
    compraId: data.compraId,
    purchaseInvoiceId: data.purchaseInvoiceId ?? '',
    yaExistia: Boolean(data.yaExistia),
    cuarentena: data.cuarentena ?? null,
    ingresoAlmacen: data.ingresoAlmacen ?? null,
  };
}

export async function ingresoAlmacenCanal(
  rawId: string,
): Promise<{ compraFacturaId: string; yaExistia: boolean }> {
  const id = resolveIdPendienteCanal(rawId);
  const res = await fetch(
    `/api/facturas-canal/pendientes/${encodeURIComponent(id)}/ingreso-almacen`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    },
  );
  const data = (await res.json()) as {
    compraFacturaId?: string;
    yaExistia?: boolean;
    error?: string;
  };
  if (!res.ok) throw new Error(data.error || 'No se pudo registrar ingreso a almacén');
  if (!data.compraFacturaId) throw new Error('Respuesta incompleta del servidor');
  return {
    compraFacturaId: data.compraFacturaId,
    yaExistia: Boolean(data.yaExistia),
  };
}

export async function reprocesarPendienteCanal(
  rawId: string,
): Promise<{ estado: string; mensaje_error: string | null }> {
  const id = resolveIdPendienteCanal(rawId);
  const res = await fetch(
    `/api/facturas-canal/pendientes/${encodeURIComponent(id)}/reprocess`,
    { method: 'POST' },
  );
  const data = (await res.json()) as {
    error?: string;
    pending?: { estado?: string; mensaje_error?: string | null };
  };
  if (!res.ok) throw new Error(data.error || 'No se pudo reprocesar la factura');
  return {
    estado: data.pending?.estado ?? '',
    mensaje_error: data.pending?.mensaje_error ?? null,
  };
}

export async function eliminarPendienteCanal(
  rawId: string,
  options?: { eliminarComprasVinculadas?: boolean },
): Promise<EliminarPendienteCanalResult> {
  const id = resolveIdPendienteCanal(rawId);
  const qs = options?.eliminarComprasVinculadas ? '?completo=1' : '';
  const res = await fetch(
    `/api/facturas-canal/pendientes/${encodeURIComponent(id)}${qs}`,
    { method: 'DELETE' },
  );
  const data = (await res.json()) as {
    error?: string;
    materialPermaneceEnStock?: boolean;
  };
  if (!res.ok) throw new Error(data.error || 'No se pudo eliminar');
  return { materialPermaneceEnStock: data.materialPermaneceEnStock };
}
