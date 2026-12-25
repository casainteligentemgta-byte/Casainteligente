/**
 * Quienes responden por «Solicitud de personal» (/registro) quedan en ci_empleados,
 * no en rrhh_postulaciones. Aquí se leen como postulaciones (solo lectura) para que
 * aparezcan en la lista de postulaciones / captación, sin duplicar por cédula.
 */

export const PREFIJO_SOLICITUD = 'sol-';

export type EmpleadoSolicitud = {
  id: string;
  nombre_completo: string | null;
  cedula: string | null;
  documento: string | null;
  celular?: string | null;
  telefono?: string | null;
  email?: string | null;
  cargo_codigo: string | null;
  cargo_nombre: string | null;
  estado_proceso: string | null;
  estado: string | null;
  estatus?: string | null;
  estatus_evaluacion: string | null;
  semaforo: string | null;
  semaforo_riesgo?: string | null;
  perfil_color?: string | null;
  puntaje_total?: number | string | null;
  entidad_id: string | null;
  proyecto_modulo_id: string | null;
  recruitment_need_id: string | null;
  hoja_vida_obrero?: unknown;
  created_at: string;
};

export function digitosCedula(v: string | null | undefined): string {
  return String(v ?? '').replace(/\D/g, '');
}

export function esIdSolicitud(id: string): boolean {
  return id.startsWith(PREFIJO_SOLICITUD) && /^[0-9a-f-]{36}$/i.test(id.slice(PREFIJO_SOLICITUD.length));
}

export function empleadoIdDeSolicitud(id: string): string {
  return id.slice(PREFIJO_SOLICITUD.length);
}

/** Estado de la postulación a partir del expediente de la solicitud. */
export function estadoDesdeEmpleado(e: Pick<EmpleadoSolicitud, 'estado_proceso' | 'estatus'>, etapaCaptacion?: string | null): string {
  if (etapaCaptacion === 'rechazado' || e.estado_proceso === 'descartado') return 'rechazada';
  if (etapaCaptacion === 'contratado' || e.estatus === 'contratado' || e.estatus === 'activo') return 'registrada';
  if (etapaCaptacion === 'aprobado') return 'aprobada';
  return 'recibida';
}

export function hojaLista(e: Pick<EmpleadoSolicitud, 'estado_proceso' | 'hoja_vida_obrero'>): boolean {
  if (e.estado_proceso === 'cv_completado') return true;
  const h = e.hoja_vida_obrero;
  return !!h && typeof h === 'object' && Object.keys(h as object).length > 0;
}

const cap = (s: string | null | undefined) => {
  const t = String(s ?? '').trim().toLowerCase();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : '';
};

export function solicitudAResumen(
  e: EmpleadoSolicitud,
  opts: { entidadNombre?: string | null; obraNombre?: string | null; etapaCaptacion?: string | null },
) {
  const evaluado = e.estatus_evaluacion === 'completado';
  return {
    id: PREFIJO_SOLICITUD + e.id,
    origen: 'solicitud_personal' as const,
    empleado_solicitud_id: e.id,
    cedula: e.cedula ?? e.documento ?? '',
    nombre_completo: e.nombre_completo ?? '',
    telefono: e.celular ?? e.telefono ?? null,
    email: e.email ?? null,
    cargo_codigo: e.cargo_codigo ?? '',
    cargo_nombre: e.cargo_nombre ?? '',
    familia: null,
    puntaje: e.puntaje_total != null ? Number(e.puntaje_total) : 0,
    puntaje_max: 100,
    porcentaje: e.puntaje_total != null ? Number(e.puntaje_total) : 0,
    estado: estadoDesdeEmpleado(e, opts.etapaCaptacion),
    empleado_id: null,
    empleado_existente_id: e.id,
    created_at: e.created_at,
    entidad_id: e.entidad_id,
    entidad_nombre: opts.entidadNombre ?? null,
    tipo_personal: 'obrero',
    formato: 'gaceta',
    categoria: 'obrero',
    proyecto_id: e.proyecto_modulo_id,
    obra_nombre: opts.obraNombre ?? null,
    colores_dominante: e.perfil_color ? cap(e.perfil_color) : null,
    semaforo: evaluado && e.semaforo ? cap(e.semaforo) : null,
    evaluado,
    hoja_lista: hojaLista(e),
    motivo_rechazo: null,
  };
}
