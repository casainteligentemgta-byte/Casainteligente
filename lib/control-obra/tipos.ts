/** Tipos compartidos de Ejecución y Control de Obra (live, demo y muestra). */

export type UnidadPartidaObra = 'UND' | 'ML' | 'M2' | 'PTO';

export type EstadoObraControl =
  | 'planificacion'
  | 'en_ejecucion'
  | 'pausada'
  | 'finalizada';

export type EstadoParteDiario = 'borrador' | 'enviado' | 'aprobado';

export type EstadoSolicitudMuestra = 'pendiente' | 'convertida' | 'archivada';

export type ObraControl = {
  id: string;
  proyecto_id: string | null;
  presupuesto_id: string | null;
  nombre: string;
  ubicacion: string;
  estado: EstadoObraControl;
  porcentaje_retencion: number;
  porcentaje_anticipo: number;
  es_muestra: boolean;
  token_publico: string;
  cliente_nombre?: string | null;
};

export type PartidaControl = {
  id: string;
  obra_id?: string;
  codigo: string;
  descripcion: string;
  unidad: UnidadPartidaObra;
  cantidad_contratada: number;
  precio_unitario: number;
  cantidad_acumulada: number;
  activa: boolean;
  disciplina: string;
  saldo_disponible?: number;
  porcentaje_contrato?: number;
  cantidad_medida_hoy?: number;
};

export type MedicionControl = {
  id?: string;
  client_uuid: string;
  obra_id: string;
  partida_id: string;
  fecha: string;
  cantidad_medida: number;
  observacion: string;
  precio_unitario: number;
};

export type FotoMedicion = {
  id: string;
  medicion_id: string;
  storage_path: string;
  comentario: string;
  created_at?: string;
  url?: string | null;
};

export type ParteDiario = {
  id?: string;
  obra_id: string;
  fecha: string;
  resumen_tecnico: string;
  incidencias: string;
  estado: EstadoParteDiario;
};

export type PartidaSolicitudMuestra = {
  codigo: string;
  descripcion: string;
  unidad: UnidadPartidaObra;
  cantidad_contratada: number;
  precio_unitario: number;
};

export type SolicitudMuestra = {
  id: string;
  created_at: string;
  nombre_contacto: string;
  telefono: string;
  email: string;
  nombre_proyecto: string;
  ubicacion: string;
  notas: string;
  foto_storage_path: string | null;
  partidas: PartidaSolicitudMuestra[];
  estado: EstadoSolicitudMuestra;
  obra_id: string | null;
};

export const ESTADOS_OBRA_CONTROL: { id: EstadoObraControl; label: string }[] = [
  { id: 'planificacion', label: 'Planificación' },
  { id: 'en_ejecucion', label: 'En ejecución' },
  { id: 'pausada', label: 'Pausada' },
  { id: 'finalizada', label: 'Finalizada' },
];

export const UNIDADES_PARTIDA: UnidadPartidaObra[] = ['UND', 'ML', 'M2', 'PTO'];
