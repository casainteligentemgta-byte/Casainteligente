/**
 * Perfil laboral por entidad empleadora: clase de riesgo IVSS, persona jurídica privada,
 * registros del patrono e INCES. Se guarda en rrhh_nomina_parametros_entidad (migración 460).
 * Campos vacíos = comportamiento actual (IVSS patronal de la config, 11 %; INCES por umbral).
 */

export type ClaseRiesgoIvss = 'minima' | 'media' | 'maxima';

export const CLASES_RIESGO_IVSS: ReadonlyArray<{ valor: ClaseRiesgoIvss; etiqueta: string; tasa: number }> = [
  { valor: 'minima', etiqueta: 'Mínima (9 %)', tasa: 0.09 },
  { valor: 'media', etiqueta: 'Media (10 %)', tasa: 0.1 },
  { valor: 'maxima', etiqueta: 'Máxima (11 %)', tasa: 0.11 },
];

export function esClaseRiesgoIvss(v: unknown): v is ClaseRiesgoIvss {
  return v === 'minima' || v === 'media' || v === 'maxima';
}

/** Tasa IVSS patronal de la clase de riesgo; null si no hay clase (usar la config). */
export function tasaIvssPatronalPorClase(clase: unknown): number | null {
  const c = CLASES_RIESGO_IVSS.find((x) => x.valor === clase);
  return c ? c.tasa : null;
}

export type PerfilLaboralEntidad = {
  entidad_id: string;
  ivss_clase_riesgo: ClaseRiesgoIvss | null;
  persona_juridica_privada: boolean | null;
  registro_mintra: string | null;
  registro_ivss_patrono: string | null;
  cuenta_faov: string | null;
  numero_aportante_inces: string | null;
  /** null = automático; true = aplica si cumple el umbral; false = no aplica. */
  inces_aplica_override: boolean | null;
  lopcymat_tasa: number | null;
  trabajadores_declarados: number | null;
};

export const PERFIL_LABORAL_VACIO = (entidadId: string): PerfilLaboralEntidad => ({
  entidad_id: entidadId,
  ivss_clase_riesgo: null,
  persona_juridica_privada: null,
  registro_mintra: null,
  registro_ivss_patrono: null,
  cuenta_faov: null,
  numero_aportante_inces: null,
  inces_aplica_override: null,
  lopcymat_tasa: null,
  trabajadores_declarados: null,
});

function texto(v: unknown): string | null {
  if (v == null) return null;
  const s = String(v).trim();
  return s ? s.slice(0, 60) : null;
}

function numeroONull(v: unknown): number | null {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function boolONull(v: unknown): boolean | null {
  if (v === true || v === 'true' || v === 'si' || v === 'sí') return true;
  if (v === false || v === 'false' || v === 'no') return false;
  return null;
}

export function perfilDesdeFila(entidadId: string, row: Record<string, unknown> | null | undefined): PerfilLaboralEntidad {
  const p = PERFIL_LABORAL_VACIO(entidadId);
  if (!row) return p;
  return {
    entidad_id: entidadId,
    ivss_clase_riesgo: esClaseRiesgoIvss(row.ivss_clase_riesgo) ? row.ivss_clase_riesgo : null,
    persona_juridica_privada: typeof row.persona_juridica_privada === 'boolean' ? row.persona_juridica_privada : null,
    registro_mintra: texto(row.registro_mintra),
    registro_ivss_patrono: texto(row.registro_ivss_patrono),
    cuenta_faov: texto(row.cuenta_faov),
    numero_aportante_inces: texto(row.numero_aportante_inces),
    inces_aplica_override: typeof row.inces_aplica_override === 'boolean' ? row.inces_aplica_override : null,
    lopcymat_tasa: numeroONull(row.lopcymat_tasa),
    trabajadores_declarados: numeroONull(row.trabajadores_declarados),
  };
}

export type ResultadoValidacionPerfil =
  | { ok: true; fila: Record<string, unknown> }
  | { ok: false; error: string };

/** Valida el cuerpo del formulario y devuelve solo las columnas presentes. */
export function validarPerfilLaboral(b: Record<string, unknown>): ResultadoValidacionPerfil {
  const fila: Record<string, unknown> = {};
  if ('ivss_clase_riesgo' in b) {
    const v = b.ivss_clase_riesgo;
    if (v === null || v === '') fila.ivss_clase_riesgo = null;
    else if (esClaseRiesgoIvss(v)) fila.ivss_clase_riesgo = v;
    else return { ok: false, error: 'La clase de riesgo IVSS debe ser Mínima, Media o Máxima.' };
  }
  if ('persona_juridica_privada' in b) fila.persona_juridica_privada = boolONull(b.persona_juridica_privada);
  for (const k of ['registro_mintra', 'registro_ivss_patrono', 'cuenta_faov', 'numero_aportante_inces'] as const) {
    if (k in b) fila[k] = texto(b[k]);
  }
  if ('inces_aplica_override' in b) fila.inces_aplica_override = boolONull(b.inces_aplica_override);
  if ('lopcymat_tasa_pct' in b) {
    const v = b.lopcymat_tasa_pct;
    if (v === null || v === '') fila.lopcymat_tasa = null;
    else {
      const n = Number(String(v).replace(',', '.'));
      if (!Number.isFinite(n) || n < 0 || n > 10) {
        return { ok: false, error: 'La tasa LOPCYMAT debe estar entre 0 % y 10 %.' };
      }
      fila.lopcymat_tasa = Math.round(n * 1e7) / 1e9;
    }
  }
  if ('trabajadores_declarados' in b) {
    const v = b.trabajadores_declarados;
    if (v === null || v === '') fila.trabajadores_declarados = null;
    else {
      const n = Number(v);
      if (!Number.isFinite(n) || n < 0) return { ok: false, error: 'Número de trabajadores inválido.' };
      fila.trabajadores_declarados = Math.round(n);
    }
  }
  return { ok: true, fila };
}

/**
 * INCES patronal según el perfil:
 * - override false → no aplica;
 * - persona jurídica privada = No → solo es informativo; no cambia el INCES (todas las entidades de Luis son privadas);
 * - si no, la regla actual por número de trabajadores (umbral configurable, 5).
 */
export function incesPermitidoPorPerfil(p: {
  personaJuridicaPrivada?: boolean | null;
  incesAplicaOverride?: boolean | null;
}): boolean {
  if (p.incesAplicaOverride === false) return false;
  return true;
}

export type RegistrosPatrono = {
  registro_mintra: string | null;
  registro_ivss_patrono: string | null;
  cuenta_faov: string | null;
  numero_aportante_inces: string | null;
};

/** Línea corta con los registros del patrono para encabezados de reportes. Vacía si no hay ninguno. */
export function lineaRegistrosPatrono(r: Partial<RegistrosPatrono> | null | undefined): string {
  if (!r) return '';
  const partes: string[] = [];
  if (r.registro_mintra) partes.push(`Registro Ministerio del Trabajo: ${r.registro_mintra}`);
  if (r.registro_ivss_patrono) partes.push(`IVSS patrono: ${r.registro_ivss_patrono}`);
  if (r.cuenta_faov) partes.push(`Cuenta FAOV: ${r.cuenta_faov}`);
  if (r.numero_aportante_inces) partes.push(`Aportante INCES: ${r.numero_aportante_inces}`);
  return partes.join(' · ');
}
