import { esEtapaCandidato, type EtapaCandidato } from '@/lib/rrhh/captacion/etapas';

export const ESTADOS_FICHA = ['activo', 'inactivo', 'candidato'] as const;
export type EstadoFicha = (typeof ESTADOS_FICHA)[number];

const BAJA = new Set(['baja', 'inactivo', 'retirado', 'egresado', 'desvinculado']);

export function clasificarEstadoFicha(row: {
  estado?: string | null;
  estatus?: string | null;
  estado_proceso?: string | null;
  etapa?: string | null;
  tiene_contrato?: boolean;
}): EstadoFicha {
  const estado = String(row.estado ?? '').trim().toLowerCase();
  const estatus = String(row.estatus ?? '').trim().toLowerCase();
  const proceso = String(row.estado_proceso ?? '').trim().toLowerCase();
  const etapaRaw = String(row.etapa ?? '').trim();
  const etapa: EtapaCandidato | null = esEtapaCandidato(etapaRaw) ? etapaRaw : null;

  if (BAJA.has(estado) || estatus === 'no_disponible') return 'inactivo';
  if (etapa === 'contratado' || row.tiene_contrato || proceso === 'contratado' || estado === 'activo') {
    return 'activo';
  }
  if (etapa === 'rechazado') return 'inactivo';
  return 'candidato';
}

export const ETIQUETA_ESTADO_FICHA: Record<EstadoFicha, string> = {
  activo: 'Activo',
  inactivo: 'Inactivo',
  candidato: 'Candidato',
};
