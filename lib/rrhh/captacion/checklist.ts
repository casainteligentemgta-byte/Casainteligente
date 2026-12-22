export const TIPOS_DOCUMENTO_CAPTACION = [
  'cedula',
  'rif',
  'certificados',
  'antecedentes_penales',
  'examen_preempleo',
] as const;

export type TipoDocumentoCaptacion = (typeof TIPOS_DOCUMENTO_CAPTACION)[number];

export const ESTADOS_DOCUMENTO_CAPTACION = ['pendiente', 'cargado', 'validado'] as const;
export type EstadoDocumentoCaptacion = (typeof ESTADOS_DOCUMENTO_CAPTACION)[number];

export const ETIQUETA_TIPO_DOCUMENTO: Record<TipoDocumentoCaptacion, string> = {
  cedula: 'Cédula de identidad',
  rif: 'RIF',
  certificados: 'Certificados / cursos',
  antecedentes_penales: 'Antecedentes penales',
  examen_preempleo: 'Examen pre-empleo',
};

export type ItemChecklistCaptacion = {
  tipo: TipoDocumentoCaptacion;
  estado: EstadoDocumentoCaptacion;
  storage_path?: string | null;
};

export function esTipoDocumentoCaptacion(raw: string | null | undefined): raw is TipoDocumentoCaptacion {
  return (TIPOS_DOCUMENTO_CAPTACION as readonly string[]).includes(String(raw ?? '').trim());
}

export function esEstadoDocumentoCaptacion(raw: string | null | undefined): raw is EstadoDocumentoCaptacion {
  return (ESTADOS_DOCUMENTO_CAPTACION as readonly string[]).includes(String(raw ?? '').trim());
}

/** Completo = los 5 tipos existen y están validados. */
export function checklistCompleto(items: readonly ItemChecklistCaptacion[]): boolean {
  const porTipo = new Map<TipoDocumentoCaptacion, ItemChecklistCaptacion>();
  for (const it of items) {
    if (!esTipoDocumentoCaptacion(it.tipo)) continue;
    porTipo.set(it.tipo, it);
  }
  if (porTipo.size < TIPOS_DOCUMENTO_CAPTACION.length) return false;
  return TIPOS_DOCUMENTO_CAPTACION.every((t) => porTipo.get(t)?.estado === 'validado');
}

export function resumenChecklist(items: readonly ItemChecklistCaptacion[]): {
  total: number;
  validados: number;
  cargados: number;
  pendientes: number;
  completo: boolean;
} {
  const porTipo = new Map<TipoDocumentoCaptacion, EstadoDocumentoCaptacion>();
  for (const it of items) {
    if (esTipoDocumentoCaptacion(it.tipo) && esEstadoDocumentoCaptacion(it.estado)) {
      porTipo.set(it.tipo, it.estado);
    }
  }
  let validados = 0;
  let cargados = 0;
  let pendientes = 0;
  for (const t of TIPOS_DOCUMENTO_CAPTACION) {
    const e = porTipo.get(t) ?? 'pendiente';
    if (e === 'validado') validados += 1;
    else if (e === 'cargado') cargados += 1;
    else pendientes += 1;
  }
  return {
    total: TIPOS_DOCUMENTO_CAPTACION.length,
    validados,
    cargados,
    pendientes,
    completo: validados === TIPOS_DOCUMENTO_CAPTACION.length,
  };
}

export function estadoTrasSubir(prev: EstadoDocumentoCaptacion | null | undefined): EstadoDocumentoCaptacion {
  return prev === 'validado' ? 'validado' : 'cargado';
}
