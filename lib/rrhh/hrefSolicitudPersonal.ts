export type HrefSolicitudPersonalOpts = {
  proyectoModuloId?: string | null;
  proyectoObraId?: string | null;
};

/** Pipeline de captación y contratación (Etapa 1). */
export function hrefCaptacion(opts?: { proyectoModuloId?: string | null; candidatoId?: string | null }): string {
  const mod = opts?.proyectoModuloId?.trim();
  const id = opts?.candidatoId?.trim();
  const base = id ? `/rrhh/captacion/${encodeURIComponent(id)}` : '/rrhh/captacion';
  if (!mod) return base;
  return `${base}?proyecto_modulo=${encodeURIComponent(mod)}`;
}

/** RRHH unificado (menú inferior + obra): vacantes, cuadro, reclutamiento y nómina. */
export function hrefRrhhHub(opts?: { proyectoModuloId?: string | null; vista?: string | null }): string {
  const params = new URLSearchParams();
  const mod = opts?.proyectoModuloId?.trim();
  const vista = opts?.vista?.trim();
  if (mod) params.set('proyecto_modulo', mod);
  if (vista) params.set('vista', vista);
  const q = params.toString();
  return q ? `/rrhh/hojas-vida?${q}` : '/rrhh/hojas-vida';
}

/** Formulario de solicitud de personal obrero (oficio + cantidad, tabulador GOE). */
export function hrefSolicitudPersonalObrero(opts?: HrefSolicitudPersonalOpts): string {
  const params = new URLSearchParams();
  const mod = opts?.proyectoModuloId?.trim();
  const obra = opts?.proyectoObraId?.trim();
  if (mod) params.set('proyecto_modulo', mod);
  if (obra) params.set('proyecto', obra);
  const q = params.toString();
  return q ? `/rrhh/solicitud-personal?${q}` : '/rrhh/solicitud-personal';
}

/**
 * Antes llevaba al «cuadro de solicitados» de Gestión laboral. Las solicitudes viven ahora
 * en una sola pantalla, así que apunta a ella (con la obra, cuando es una sola).
 */
export function hrefGestionPersonalSolicitados(opts?: {
  proyectoModuloId?: string | null;
  proyectoModuloIds?: string[];
  entidadId?: string | null;
  todosLosProyectos?: boolean;
}): string {
  const ids = (opts?.proyectoModuloIds ?? []).map((s) => s.trim()).filter(Boolean);
  const mod = opts?.proyectoModuloId?.trim() || (ids.length === 1 ? ids[0]! : '');
  const variasObras = Boolean(opts?.entidadId?.trim()) || Boolean(opts?.todosLosProyectos) || ids.length > 1;
  return hrefSolicitudPersonalObrero({ proyectoModuloId: variasObras ? null : mod });
}
