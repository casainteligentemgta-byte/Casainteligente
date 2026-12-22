import { esAdminGlobalRoles } from '@/lib/clientes/entidadActiva';
import type { ActorPermisos } from '@/lib/auth/permisos';

/** Luis (admin / super_admin) aprueba cada contratación antes de generar el contrato. */
export function puedeAprobarContratacion(rolesEmpresa: readonly string[] | null | undefined): boolean {
  return esAdminGlobalRoles(rolesEmpresa ?? []);
}

export function actorPuedeAprobarContratacion(actor: Pick<ActorPermisos, 'rolesEmpresa'>): boolean {
  return puedeAprobarContratacion(actor.rolesEmpresa);
}

export const MENSAJE_SOLO_ADMIN_APRUEBA =
  'Solo un administrador (admin / super_admin) puede aprobar la contratación y generar el contrato.';
