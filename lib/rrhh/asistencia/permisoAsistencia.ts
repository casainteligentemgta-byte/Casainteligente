import type { ActorPermisos } from '@/lib/auth/permisos';
import { actorTienePermiso } from '@/lib/auth/permisos';

const ROLES_CAPATAZ = new Set([
  'ingeniero_residente',
  'supervisor',
  'maestro_obra',
  'coordinador',
  'admin',
  'administrador',
]);

/** RRHH de la empresa, o capataz/residente asignado a esa obra (ci_proyecto_nomina). */
export function actorPuedeRegistrarAsistencia(
  actor: ActorPermisos,
  proyectoId: string | null | undefined,
): boolean {
  if (actorTienePermiso(actor, 'equipo.gestionar', { proyectoId: proyectoId ?? null })) {
    return true;
  }
  const pid = (proyectoId ?? '').trim();
  if (!pid) return false;
  return actor.rolesObra.some((r) => r.proyectoId === pid && ROLES_CAPATAZ.has(String(r.rol)));
}

export function actorPuedeVerFichaRrhh(actor: ActorPermisos): boolean {
  return actorTienePermiso(actor, 'equipo.gestionar');
}
