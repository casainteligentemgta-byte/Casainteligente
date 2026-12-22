import { esAdminGlobalRoles } from '@/lib/clientes/entidadActiva';

/**
 * Ciclo de un periodo de nómina de obra.
 * `abierto` es el estado legado (migración 333) y se trata como `borrador`.
 */
export const ESTADOS_PERIODO_NOMINA = [
  'borrador',
  'abierto',
  'calculado',
  'aprobado',
  'pagado',
] as const;

export type EstadoPeriodoNomina = (typeof ESTADOS_PERIODO_NOMINA)[number];

export const MENSAJE_SOLO_ADMIN_APRUEBA_NOMINA =
  'Solo un administrador (admin / super_admin) puede aprobar la nómina. Una vez aprobada, los montos quedan congelados.';

export const MENSAJE_PERIODO_CONGELADO =
  'Este periodo está aprobado o pagado. Los montos están congelados.';

export function esEstadoPeriodoNomina(v: string | null | undefined): v is EstadoPeriodoNomina {
  return ESTADOS_PERIODO_NOMINA.includes(String(v ?? '') as EstadoPeriodoNomina);
}

/** Estados editables (días, recargos, tasa). */
export function periodoEditable(estado: string | null | undefined): boolean {
  const e = String(estado ?? 'borrador');
  return e === 'borrador' || e === 'abierto' || e === 'calculado';
}

export function periodoCongelado(estado: string | null | undefined): boolean {
  const e = String(estado ?? '');
  return e === 'aprobado' || e === 'pagado';
}

export function normalizarEstadoPeriodo(estado: string | null | undefined): EstadoPeriodoNomina {
  const e = String(estado ?? 'borrador');
  if (e === 'abierto') return 'borrador';
  if (esEstadoPeriodoNomina(e)) return e;
  return 'borrador';
}

export type TransicionPeriodoNomina = {
  desde: EstadoPeriodoNomina;
  hacia: EstadoPeriodoNomina;
  requiereAdmin: boolean;
};

const TRANSICIONES: TransicionPeriodoNomina[] = [
  { desde: 'borrador', hacia: 'calculado', requiereAdmin: false },
  { desde: 'abierto', hacia: 'calculado', requiereAdmin: false },
  { desde: 'calculado', hacia: 'borrador', requiereAdmin: false },
  { desde: 'calculado', hacia: 'aprobado', requiereAdmin: true },
  { desde: 'aprobado', hacia: 'pagado', requiereAdmin: false },
];

export function puedeAprobarNomina(rolesEmpresa: readonly string[] | null | undefined): boolean {
  return esAdminGlobalRoles(rolesEmpresa ?? []);
}

export function transicionPermitida(
  desdeRaw: string | null | undefined,
  haciaRaw: string | null | undefined,
  opts?: { esAdmin?: boolean },
): { ok: true } | { ok: false; error: string } {
  const desde = String(desdeRaw ?? 'borrador');
  const hacia = String(haciaRaw ?? '');
  if (desde === hacia) return { ok: true };
  if (!esEstadoPeriodoNomina(hacia)) {
    return { ok: false, error: `Estado destino inválido: ${hacia}` };
  }
  const t = TRANSICIONES.find((x) => x.desde === desde && x.hacia === hacia);
  if (!t) {
    if (periodoCongelado(desde) && hacia !== 'pagado') {
      return { ok: false, error: MENSAJE_PERIODO_CONGELADO };
    }
    return { ok: false, error: `No se puede pasar de ${normalizarEstadoPeriodo(desde)} a ${hacia}.` };
  }
  if (t.requiereAdmin && !opts?.esAdmin) {
    return { ok: false, error: MENSAJE_SOLO_ADMIN_APRUEBA_NOMINA };
  }
  return { ok: true };
}

export function estadoAlGuardarCalculo(actual: string | null | undefined, _marcarPagado = false): EstadoPeriodoNomina {
  // Pagado solo vía transición aprobado → pagado (no se salta la aprobación).
  if (periodoCongelado(actual)) return normalizarEstadoPeriodo(actual);
  return 'calculado';
}
