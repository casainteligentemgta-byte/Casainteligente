import type { FormaIngresoRecepcion } from '@/lib/almacen/formaIngresoRecepcion';

export type TipoRecepcionCampo = 'nota_entrega' | 'emergencia' | 'factura_canal' | 'prestamo';

export type LineaRecepcionCampoInput = {
  material_id: string;
  cantidad: number;
  unidad?: string;
  descripcion?: string;
  observaciones?: string;
  forma_ingreso?: FormaIngresoRecepcion;
  soporte_storage_path?: string | null;
  soporte_file_name?: string | null;
  soporte_mime_type?: string | null;
};

export type PayloadRecepcionManualApi = {
  proyecto_id: string;
  ubicacion_id: string;
  proveedor_id?: string | null;
  proveedor_nombre?: string;
  tipo: TipoRecepcionCampo;
  num_doc?: string;
  /** Texto original del depositario (S/N, Si…) antes de generar el número interno. */
  num_doc_usuario?: string | null;
  origen_prestamo_ubicacion_id?: string | null;
  origen_prestamo_texto?: string | null;
  lineas: LineaRecepcionCampoInput[];
  soporte_storage_path?: string | null;
  soporte_file_name?: string | null;
  soporte_mime_type?: string | null;
  observaciones?: string | null;
  /** Tras registrar en web, limpia el borrador Telegram asociado. */
  borrador_token?: string | null;
  /** Procura PR-* que satisface este ingreso (D-03). */
  procura_id?: string | null;
  /** UUID de un solo uso (token de borrador Telegram o generado en web). */
  idempotency_key?: string | null;
  /** Nota precargada que se marca ingresada en la misma TX del RPC. */
  precarga_id?: string | null;
};
