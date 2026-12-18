import type { SupabaseClient } from '@supabase/supabase-js';
import { registrarCambiosFactura } from '@/lib/contabilidad/historialCambiosFactura';
import type { ResultadoAvisoRechazo } from '@/lib/canal/avisoRechazoComprador';

/**
 * Rechazo humano de un duplicado en la cola del canal (`ci_facturas_canal_pendientes`).
 *
 * No crea compras ni toca inventario: solo marca la fila como `rechazado` con motivo
 * persistido en `mensaje_error`. Idempotente si ya estaba rechazada.
 */

export const PREFIJO_RECHAZO_DUPLICADO = 'Duplicado:';

export const MOTIVO_RECHAZO_DUPLICADO_DEFECTO =
  'documento ya cargado. No se registró compra ni se tocó inventario.';

export const ESTADOS_RECHAZABLES_COMO_DUPLICADO = [
  'recibido',
  'pendiente',
  'procesando',
  'extraido',
  'error',
  'error_ocr',
] as const;

const ESTADOS_VINCULADOS_COMPRA = ['confirmado', 'aprobado_sistema'] as const;

export class RechazoDuplicadoError extends Error {
  readonly codigo: 'no_encontrado' | 'ya_confirmado' | 'estado_no_permitido';
  readonly httpStatus: 404 | 409;

  constructor(
    codigo: 'no_encontrado' | 'ya_confirmado' | 'estado_no_permitido',
    message: string,
  ) {
    super(message);
    this.name = 'RechazoDuplicadoError';
    this.codigo = codigo;
    this.httpStatus = codigo === 'no_encontrado' ? 404 : 409;
  }
}

export type FilaRechazoDuplicado = {
  id: string;
  estado: string;
  purchase_invoice_id?: string | null;
  mensaje_error?: string | null;
  extracted?: Record<string, unknown> | null;
  chat_id?: string | null;
  chat_label?: string | null;
  created_at?: string;
  updated_at?: string | null;
};

export type ResultadoRechazoDuplicado = {
  pendiente: FilaRechazoDuplicado;
  yaExistia: boolean;
  avisoRechazo?: ResultadoAvisoRechazo;
};

const SELECT_FILA =
  'id, canal, chat_id, chat_label, estado, proyecto_id, ubicacion_destino_id, purchase_invoice_id, document_file_name, document_storage_path, extracted, mensaje_error, requiere_revision, created_at, updated_at';

export function construirMensajeRechazoDuplicado(motivo?: string | null): string {
  const extra = String(motivo ?? '').trim();
  if (!extra) return `${PREFIJO_RECHAZO_DUPLICADO} ${MOTIVO_RECHAZO_DUPLICADO_DEFECTO}`;
  const sinPrefijo = extra.replace(/^duplicado:\s*/i, '').trim();
  if (!sinPrefijo) return `${PREFIJO_RECHAZO_DUPLICADO} ${MOTIVO_RECHAZO_DUPLICADO_DEFECTO}`;
  return `${PREFIJO_RECHAZO_DUPLICADO} ${sinPrefijo.slice(0, 280)}`;
}

export function esRechazoDuplicado(row: {
  estado?: string | null;
  mensaje_error?: string | null;
}): boolean {
  const estado = String(row.estado ?? '').toLowerCase();
  if (estado === 'duplicado') return true;
  if (estado !== 'rechazado') return false;
  const msg = String(row.mensaje_error ?? '');
  return msg.startsWith(PREFIJO_RECHAZO_DUPLICADO) || /duplicad/i.test(msg);
}

export function puedeRechazarComoDuplicado(row: {
  estado?: string | null;
  purchase_invoice_id?: string | null;
}): boolean {
  const estado = String(row.estado ?? '').toLowerCase();
  if (!(ESTADOS_RECHAZABLES_COMO_DUPLICADO as readonly string[]).includes(estado)) return false;
  if (String(row.purchase_invoice_id ?? '').trim()) return false;
  return true;
}

function estadoDe(row: { estado?: string | null }): string {
  return String(row.estado ?? '').trim().toLowerCase();
}

/**
 * Marca la fila como duplicado rechazado. Si ya estaba rechazada, no vuelve a escribir
 * (idempotente). Nunca inserta en compras ni mueve stock.
 */
export async function rechazarPendienteComoDuplicado(
  supabase: SupabaseClient,
  pendienteId: string,
  opts?: {
    motivo?: string | null;
    actor?: string | null;
    avisarComprador?: boolean;
    now?: Date;
  },
): Promise<ResultadoRechazoDuplicado> {
  const id = String(pendienteId ?? '').trim();
  if (!id) {
    throw new RechazoDuplicadoError('no_encontrado', 'ID de factura inválido');
  }

  const sel = await supabase
    .from('ci_facturas_canal_pendientes')
    .select(SELECT_FILA)
    .eq('id', id)
    .maybeSingle();
  if (sel.error) throw new Error(sel.error.message);
  const actual = sel.data as FilaRechazoDuplicado | null;
  if (!actual) {
    throw new RechazoDuplicadoError('no_encontrado', 'Factura del canal no encontrada');
  }

  const estado = estadoDe(actual);
  if (estado === 'rechazado') {
    return { pendiente: actual, yaExistia: true };
  }

  if ((ESTADOS_VINCULADOS_COMPRA as readonly string[]).includes(estado)) {
    throw new RechazoDuplicadoError(
      'ya_confirmado',
      'Esta factura ya está confirmada o aprobada. No se puede rechazar como duplicado.',
    );
  }
  if (String(actual.purchase_invoice_id ?? '').trim()) {
    throw new RechazoDuplicadoError(
      'ya_confirmado',
      'Esta factura ya está vinculada a una compra. No se toca inventario ni se rechaza como duplicado.',
    );
  }
  if (!puedeRechazarComoDuplicado(actual)) {
    throw new RechazoDuplicadoError(
      'estado_no_permitido',
      `No se puede rechazar como duplicado en estado «${estado || 'desconocido'}».`,
    );
  }

  const mensaje = construirMensajeRechazoDuplicado(opts?.motivo);
  const updatedAt = (opts?.now ?? new Date()).toISOString();
  const update = {
    estado: 'rechazado',
    mensaje_error: mensaje,
    updated_at: updatedAt,
  };

  const { data, error } = await supabase
    .from('ci_facturas_canal_pendientes')
    .update(update)
    .eq('id', id)
    .select(SELECT_FILA)
    .single();
  if (error) throw new Error(error.message);
  const pendiente = (data ?? { ...actual, ...update }) as FilaRechazoDuplicado;

  await registrarCambiosFactura(supabase, {
    tabla: 'ci_facturas_canal_pendientes',
    registroId: id,
    cambios: [
      { campo: 'estado', anterior: actual.estado ?? null, nuevo: 'rechazado' },
      { campo: 'motivo_rechazo', anterior: actual.mensaje_error ?? null, nuevo: mensaje },
    ],
    origen: 'web',
    actor: opts?.actor ?? null,
  });

  void import('@/lib/telegram/logBotAuditoria')
    .then(({ notificarEventoSistemaLogAsync }) => {
      notificarEventoSistemaLogAsync({
        chatId: actual.chat_id ?? null,
        chatLabel: opts?.actor ?? actual.chat_label ?? null,
        modulo: 'Compras · Canal',
        evento: 'Factura rechazada como duplicado',
        detalle: `Pendiente ${id} · ${mensaje}`,
      });
    })
    .catch(() => undefined);

  let avisoRechazo: ResultadoAvisoRechazo | undefined;
  if (opts?.avisarComprador === true) {
    const { avisarRechazoAlComprador } = await import('@/lib/canal/avisoRechazoComprador');
    avisoRechazo = await avisarRechazoAlComprador(supabase, id, { motivo: mensaje });
  }

  return { pendiente, yaExistia: false, avisoRechazo };
}
