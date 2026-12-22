export function hrefFichaTrabajador(empleadoId: string, opts?: { proyectoModuloId?: string | null }): string {
  const base = `/rrhh/trabajadores/${encodeURIComponent(empleadoId.trim())}`;
  const mod = opts?.proyectoModuloId?.trim();
  return mod ? `${base}?proyecto_modulo=${encodeURIComponent(mod)}` : base;
}

export function hrefListaTrabajadores(opts?: {
  entidadId?: string | null;
  obraId?: string | null;
  proyectoId?: string | null;
  estado?: string | null;
}): string {
  const p = new URLSearchParams();
  if (opts?.entidadId?.trim()) p.set('entidad', opts.entidadId.trim());
  if (opts?.proyectoId?.trim()) p.set('proyecto', opts.proyectoId.trim());
  if (opts?.obraId?.trim()) p.set('obra', opts.obraId.trim());
  if (opts?.estado?.trim()) p.set('estado', opts.estado.trim());
  const q = p.toString();
  return q ? `/rrhh/trabajadores?${q}` : '/rrhh/trabajadores';
}

export function hrefAsistenciaDiaria(opts: {
  obraId?: string | null;
  proyectoId?: string | null;
  fecha?: string | null;
}): string {
  const p = new URLSearchParams();
  if (opts.obraId?.trim()) p.set('obra_id', opts.obraId.trim());
  if (opts.proyectoId?.trim()) p.set('proyecto_id', opts.proyectoId.trim());
  if (opts.fecha?.trim()) p.set('fecha', opts.fecha.trim().slice(0, 10));
  const q = p.toString();
  return q ? `/rrhh/asistencia?${q}` : '/rrhh/asistencia';
}

export function hrefCierreSemanal(opts?: {
  obraId?: string | null;
  proyectoId?: string | null;
  semana?: string | null;
}): string {
  const p = new URLSearchParams();
  if (opts?.obraId?.trim()) p.set('obra_id', opts.obraId.trim());
  if (opts?.proyectoId?.trim()) p.set('proyecto_id', opts.proyectoId.trim());
  if (opts?.semana?.trim()) p.set('semana', opts.semana.trim().slice(0, 10));
  const q = p.toString();
  return q ? `/rrhh/asistencia/cierre?${q}` : '/rrhh/asistencia/cierre';
}
