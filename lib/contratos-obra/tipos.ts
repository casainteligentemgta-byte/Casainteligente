/** Categoría del contrato individual (plantilla y sobre semanal). */
export type CategoriaContratoObra = 'CALIFICADO' | 'AYUDANTE';

export const CATEGORIAS_CONTRATO_OBRA: readonly CategoriaContratoObra[] = [
  'CALIFICADO',
  'AYUDANTE',
];

export const INGRESO_SEMANAL_USD: Record<CategoriaContratoObra, number> = {
  CALIFICADO: 115,
  AYUDANTE: 90,
};

/** Estados del flujo de contrato por obra determinada (columna `estado_contrato`). */
export const ESTADO_CONTRATO_OBRA = {
  GENERADO: 'generado',
  ENVIADO: 'enviado',
  VISTO: 'visto',
  CORRECCION_SOLICITADA: 'correccion_solicitada',
  FIRMADO_POR_TRABAJADOR: 'firmado_por_trabajador',
  CONTRAFIRMADO: 'contrafirmado',
} as const;

export type EstadoContratoObra = (typeof ESTADO_CONTRATO_OBRA)[keyof typeof ESTADO_CONTRATO_OBRA];

export const ETIQUETA_ESTADO_CONTRATO_OBRA: Record<EstadoContratoObra, string> = {
  generado: 'Generado',
  enviado: 'Enviado',
  visto: 'Visto',
  correccion_solicitada: 'Corrección solicitada',
  firmado_por_trabajador: 'Firmado por trabajador',
  contrafirmado: 'Contrafirma',
};

export type SexoContrato = 'M' | 'F';

export type DatosTrabajadorContrato = {
  nombre: string;
  apellido: string;
  cedula: string;
  whatsapp: string;
  email: string;
  nacionalidad: string;
  sexo: SexoContrato | '';
  estadoCivil: string;
  domicilio: string;
  oficio: string;
  tabuladorNumero: string;
  tabuladorNivel: string;
  categoria: CategoriaContratoObra;
  tareasOficio: string;
  conocimientosTecnicos: string;
  fechaInicio: string;
  trabajoAntesMismoOficio: boolean | null;
  salarioBasicoDiarioBs: number | null;
};

export type DatosEmpresaContrato = {
  id: string;
  razonSocial: string;
  domicilio: string;
  sector: string;
  municipio: string;
  estado: string;
  rif: string;
  rmOficina: string;
  rmFecha: string;
  rmNumero: string;
  rmTomo: string;
  repNombre: string;
  repCedula: string;
  repEstadoCivil: string;
  repCargo: string;
  repSexo: SexoContrato | '';
  repNacionalidad: string;
};

export type DatosObraContrato = {
  id: string;
  nombre: string;
  fasesTecnicas: string;
  direccion: string;
  expedienteNumero: string;
  sindicato: string;
  actaConvenioFecha: string;
  entidadId: string | null;
};

export type FirmasContratoPdf = {
  trabajadorPngDataUrl?: string | null;
  representantePngDataUrl?: string | null;
  notaHuellaFisica?: boolean;
};
