import { disciplinaDesdeCodigo, normalizarUnidadPartida } from '@/lib/control-obra/disciplinaPartida';
import type {
  FotoMedicion,
  MedicionControl,
  ObraControl,
  ParteDiario,
  PartidaControl,
  PartidaSolicitudMuestra,
  SolicitudMuestra,
} from '@/lib/control-obra/tipos';

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function str(v: unknown): string {
  return v == null ? '' : String(v).trim();
}

function estadoObra(v: unknown): ObraControl['estado'] {
  const s = str(v);
  if (s === 'en_ejecucion' || s === 'pausada' || s === 'finalizada' || s === 'planificacion') return s;
  if (s === 'ejecucion') return 'en_ejecucion';
  return 'planificacion';
}

export function mapearObra(row: Record<string, unknown> | null | undefined): ObraControl | null {
  if (!row || !row.id) return null;
  return {
    id: str(row.id),
    proyecto_id: row.proyecto_id ? str(row.proyecto_id) : null,
    presupuesto_id: row.presupuesto_id ? str(row.presupuesto_id) : null,
    nombre: str(row.nombre) || str(row.nombre_obra) || 'Obra',
    ubicacion: str(row.ubicacion),
    estado: estadoObra(row.estado),
    porcentaje_retencion: num(row.porcentaje_retencion),
    porcentaje_anticipo: num(row.porcentaje_anticipo),
    es_muestra: Boolean(row.es_muestra),
    token_publico: str(row.token_publico),
    cliente_nombre: row.cliente_nombre ? str(row.cliente_nombre) : null,
  };
}

export function mapearPartida(row: Record<string, unknown>): PartidaControl {
  const codigo = str(row.codigo);
  return {
    id: str(row.id || row.partida_id),
    obra_id: row.obra_id ? str(row.obra_id) : undefined,
    codigo,
    descripcion: str(row.descripcion),
    unidad: normalizarUnidadPartida(row.unidad),
    cantidad_contratada: num(row.cantidad_contratada),
    precio_unitario: num(row.precio_unitario),
    cantidad_acumulada: num(row.cantidad_acumulada),
    activa: row.activa !== false,
    disciplina: str(row.disciplina) || disciplinaDesdeCodigo(codigo),
    saldo_disponible: row.saldo_disponible != null ? num(row.saldo_disponible) : undefined,
    porcentaje_contrato: row.porcentaje_contrato != null ? num(row.porcentaje_contrato) : undefined,
    cantidad_medida_hoy: row.cantidad_medida_hoy != null ? num(row.cantidad_medida_hoy) : undefined,
  };
}

export function mapearMedicion(
  row: Record<string, unknown>,
  precioPorPartida?: Map<string, number>,
): MedicionControl {
  const partidaId = str(row.partida_id);
  return {
    id: row.id ? str(row.id) : undefined,
    client_uuid: str(row.client_uuid),
    obra_id: str(row.obra_id),
    partida_id: partidaId,
    fecha: str(row.fecha).slice(0, 10),
    cantidad_medida: num(row.cantidad_medida),
    observacion: str(row.observacion),
    precio_unitario: num(row.precio_unitario) || precioPorPartida?.get(partidaId) || 0,
  };
}

export function mapearFoto(row: Record<string, unknown>): FotoMedicion {
  return {
    id: str(row.id),
    medicion_id: str(row.medicion_id),
    storage_path: str(row.storage_path),
    comentario: str(row.comentario),
    created_at: row.created_at ? str(row.created_at) : undefined,
  };
}

export function mapearParte(row: Record<string, unknown> | null | undefined): ParteDiario | null {
  if (!row || !row.obra_id) return null;
  const estado = str(row.estado);
  return {
    id: row.id ? str(row.id) : undefined,
    obra_id: str(row.obra_id),
    fecha: str(row.fecha).slice(0, 10),
    resumen_tecnico: str(row.resumen_tecnico),
    incidencias: str(row.incidencias),
    estado: estado === 'enviado' || estado === 'aprobado' ? estado : 'borrador',
  };
}

export function mapearPartidasSolicitud(raw: unknown): PartidaSolicitudMuestra[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      const r = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
      return {
        codigo: str(r.codigo),
        descripcion: str(r.descripcion),
        unidad: normalizarUnidadPartida(r.unidad),
        cantidad_contratada: num(r.cantidad_contratada),
        precio_unitario: num(r.precio_unitario),
      };
    })
    .filter((p) => p.descripcion || p.codigo);
}

export function mapearSolicitud(row: Record<string, unknown>): SolicitudMuestra {
  const estado = str(row.estado);
  return {
    id: str(row.id),
    created_at: str(row.created_at),
    nombre_contacto: str(row.nombre_contacto),
    telefono: str(row.telefono),
    email: str(row.email),
    nombre_proyecto: str(row.nombre_proyecto),
    ubicacion: str(row.ubicacion),
    notas: str(row.notas),
    foto_storage_path: row.foto_storage_path ? str(row.foto_storage_path) : null,
    partidas: mapearPartidasSolicitud(row.partidas),
    estado: estado === 'convertida' || estado === 'archivada' ? estado : 'pendiente',
    obra_id: row.obra_id ? str(row.obra_id) : null,
  };
}

export function esMigracionPendiente(message: string | undefined): boolean {
  const m = String(message ?? '').toLowerCase();
  return (
    m.includes('does not exist') ||
    m.includes('schema cache') ||
    m.includes('could not find the table') ||
    (m.includes('relation') && m.includes('does not exist'))
  );
}

/** Mensaje corto para UI: migración, red o texto original. */
export function mensajeErrorControlObra(message: string | undefined): string {
  const m = String(message ?? '').trim();
  const low = m.toLowerCase();
  if (esMigracionPendiente(m)) {
    return 'Pendiente aplicar 423_control_obra_ejecucion.sql (y 424 para muestras) en el SQL Editor.';
  }
  if (
    low.includes('failed to fetch') ||
    low.includes('fetch failed') ||
    low.includes('networkerror') ||
    low.includes('err_name_not_resolved') ||
    low.includes('invalid supabase') ||
    low.includes('supabase_url') ||
    low.includes('tiempo de espera')
  ) {
    return 'No hay conexión con Supabase. Compruebe NEXT_PUBLIC_SUPABASE_URL y la sesión.';
  }
  return m || 'No se pudo cargar.';
}

export async function conTimeout<T>(promise: PromiseLike<T>, ms = 12_000): Promise<T> {
  let t: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve(promise),
      new Promise<T>((_, reject) => {
        t = setTimeout(() => reject(new Error('Tiempo de espera agotado al conectar con Supabase.')), ms);
      }),
    ]);
  } finally {
    if (t) clearTimeout(t);
  }
}
