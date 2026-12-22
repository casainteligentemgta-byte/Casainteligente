export const ETAPAS_CANDIDATO = [
  'postulado',
  'en_evaluacion',
  'entrevista',
  'documentos',
  'propuesto',
  'aprobado',
  'rechazado',
  'contratado',
] as const;

export type EtapaCandidato = (typeof ETAPAS_CANDIDATO)[number];

export const ETIQUETA_ETAPA: Record<EtapaCandidato, string> = {
  postulado: 'Postulado',
  en_evaluacion: 'En evaluación',
  entrevista: 'Entrevista',
  documentos: 'Documentos',
  propuesto: 'Propuesto',
  aprobado: 'Aprobado',
  rechazado: 'Rechazado',
  contratado: 'Contratado',
};

/** Transiciones que RRHH puede hacer a mano. Aprobar/contratar van por otro endpoint. */
const TRANSICIONES_RRHH: Record<EtapaCandidato, readonly EtapaCandidato[]> = {
  postulado: ['en_evaluacion', 'entrevista', 'documentos', 'rechazado'],
  en_evaluacion: ['entrevista', 'documentos', 'rechazado'],
  entrevista: ['documentos', 'en_evaluacion', 'rechazado'],
  documentos: ['propuesto', 'entrevista', 'rechazado'],
  propuesto: ['documentos', 'rechazado'],
  aprobado: ['rechazado'],
  rechazado: ['postulado', 'documentos'],
  contratado: [],
};

export function esEtapaCandidato(raw: string | null | undefined): raw is EtapaCandidato {
  return (ETAPAS_CANDIDATO as readonly string[]).includes(String(raw ?? '').trim());
}

export function puedeTransicionarEtapa(
  desde: EtapaCandidato,
  hacia: EtapaCandidato,
  opts?: { esAdmin?: boolean },
): boolean {
  if (desde === hacia) return false;
  if (TRANSICIONES_RRHH[desde].includes(hacia)) return true;
  if (opts?.esAdmin && desde === 'propuesto' && (hacia === 'aprobado' || hacia === 'rechazado')) {
    return true;
  }
  if (opts?.esAdmin && desde === 'aprobado' && hacia === 'contratado') return true;
  return false;
}

export function transicionesDisponibles(
  desde: EtapaCandidato,
  opts?: { esAdmin?: boolean },
): EtapaCandidato[] {
  return ETAPAS_CANDIDATO.filter((h) => puedeTransicionarEtapa(desde, h, opts));
}

/**
 * Etapa inicial a partir de columnas existentes de ci_empleados
 * (antes de que exista historial en rrhh_candidato_etapas).
 */
export function etapaDesdeEstadoProceso(estadoProceso: string | null | undefined): EtapaCandidato {
  switch ((estadoProceso ?? '').trim()) {
    case 'descartado':
      return 'rechazado';
    case 'examen_iniciado':
    case 'examen_completado':
      return 'en_evaluacion';
    case 'cv_completado':
      return 'documentos';
    case 'pendiente_cv':
    case 'prospecto_invitado':
    default:
      return 'postulado';
  }
}
