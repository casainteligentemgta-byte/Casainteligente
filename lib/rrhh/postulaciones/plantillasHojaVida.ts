/**
 * Plantillas editables de hoja de vida para técnicos y personal de oficina (por entidad),
 * y tipos de personal de los enlaces de postulación.
 *
 * La hoja de vida de obrero NO tiene plantilla: es fija (formato de la Gaceta Oficial /
 * CCT de la construcción) e igual para todas las entidades. Ver hojaVidaObreroGaceta.ts.
 */

export type TipoPersonal = 'obrero' | 'tecnico' | 'oficina';
export const TIPOS_PERSONAL: Array<{ tipo: TipoPersonal; nombre: string }> = [
  { tipo: 'obrero', nombre: 'Obreros' },
  { tipo: 'tecnico', nombre: 'Técnicos' },
  { tipo: 'oficina', nombre: 'Personal de oficina' },
];

export function esTipoPersonal(v: unknown): v is TipoPersonal {
  return v === 'obrero' || v === 'tecnico' || v === 'oficina';
}

export function nombreTipoPersonal(t: string | null | undefined): string {
  return TIPOS_PERSONAL.find((x) => x.tipo === t)?.nombre ?? '';
}

/** Grupo de cargos (cargosPostulacion) que corresponde a cada tipo de personal. */
export function grupoDeTipo(t: TipoPersonal): 'obra' | 'tecnico' | 'oficina' {
  return t === 'obrero' ? 'obra' : t;
}

export function tipoDeGrupo(g: string | null | undefined): TipoPersonal {
  return g === 'tecnico' ? 'tecnico' : g === 'oficina' ? 'oficina' : 'obrero';
}

export type TipoCampo =
  | 'texto'
  | 'texto_largo'
  | 'numero'
  | 'fecha'
  | 'lista'
  | 'archivo'
  | 'si_no'
  | 'formacion'
  | 'experiencia'
  | 'referencias'
  | 'documentos';

export const TIPOS_CAMPO_NUEVO: Array<{ tipo: TipoCampo; nombre: string }> = [
  { tipo: 'texto', nombre: 'Texto' },
  { tipo: 'texto_largo', nombre: 'Texto largo' },
  { tipo: 'numero', nombre: 'Número' },
  { tipo: 'fecha', nombre: 'Fecha' },
  { tipo: 'lista', nombre: 'Lista de opciones' },
  { tipo: 'archivo', nombre: 'Archivo' },
  { tipo: 'si_no', nombre: 'Sí / No' },
];

export const NOMBRE_TIPO_CAMPO: Record<TipoCampo, string> = {
  texto: 'Texto',
  texto_largo: 'Texto largo',
  numero: 'Número',
  fecha: 'Fecha',
  lista: 'Lista de opciones',
  archivo: 'Archivo',
  si_no: 'Sí / No',
  formacion: 'Lista de estudios (fijo)',
  experiencia: 'Lista de experiencias (fijo)',
  referencias: 'Lista de referencias (fijo)',
  documentos: 'Foto, cédula y currículum (fijo)',
};

export type CampoPlantilla = {
  clave: string;
  etiqueta: string;
  tipo: TipoCampo;
  requerido: boolean;
  opciones?: string[];
  /** Campo de identidad: no se puede quitar ni dejar de ser obligatorio. */
  nucleo?: boolean;
  /** Campo del formulario base (se guarda en la hoja de vida estándar). */
  base?: boolean;
  ayuda?: string;
};

const NIVELES = ['Ninguno', 'Primaria', 'Bachillerato', 'Técnico medio', 'TSU', 'Universitario', 'Postgrado'];

/** Plantilla base: los campos actuales del formulario de hoja de vida (técnicos y oficina). */
export function plantillaBase(): CampoPlantilla[] {
  const b = (clave: string, etiqueta: string, tipo: TipoCampo, requerido = false, opciones?: string[]): CampoPlantilla => ({
    clave,
    etiqueta,
    tipo,
    requerido,
    base: true,
    ...(opciones ? { opciones } : {}),
  });
  return [
    { ...b('nombres', 'Nombres', 'texto', true), nucleo: true },
    { ...b('apellidos', 'Apellidos', 'texto', true), nucleo: true },
    { ...b('cedula', 'Cédula de identidad', 'texto', true), nucleo: true },
    { ...b('telefono', 'Teléfono / WhatsApp', 'texto', true), nucleo: true },
    b('fechaNacimiento', 'Fecha de nacimiento', 'fecha'),
    b('estadoCivil', 'Estado civil', 'lista', false, ['Soltero(a)', 'Casado(a)', 'Unión estable', 'Divorciado(a)', 'Viudo(a)']),
    b('nacionalidad', 'Nacionalidad', 'texto'),
    b('direccion', 'Dirección de habitación', 'texto_largo'),
    b('email', 'Correo electrónico', 'texto'),
    b('emergenciaNombre', 'Contacto de emergencia (nombre)', 'texto'),
    b('emergenciaTelefono', 'Teléfono de emergencia', 'texto'),
    b('formacion', 'Formación', 'formacion'),
    b('cursos', 'Cursos y certificaciones', 'texto_largo'),
    b('experiencia', 'Experiencia laboral', 'experiencia'),
    b('habilidades', 'Habilidades', 'texto_largo'),
    b('referencias', 'Referencias', 'referencias'),
    b('disponibilidad', 'Disponibilidad', 'lista', false, ['Inmediata', 'En una semana', 'En 15 días', 'En un mes']),
    b('documentos', 'Foto y documentos (opcional)', 'documentos'),
  ];
}

export const CLAVES_BASE = new Set(plantillaBase().map((c) => c.clave));
export const CLAVES_NUCLEO = ['nombres', 'apellidos', 'cedula', 'telefono'] as const;

const TIPOS_VALIDOS = new Set<string>(Object.keys(NOMBRE_TIPO_CAMPO));
const s = (v: unknown, max = 200) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/**
 * Normaliza y valida una plantilla editada por RRHH.
 * - Los campos núcleo (nombres, apellidos, cédula, teléfono) siempre están, visibles y obligatorios.
 * - Los campos base conservan su tipo; se pueden quitar (salvo núcleo), renombrar, marcar obligatorios y reordenar.
 * - Los campos propios usan: texto, texto largo, número, fecha, lista, archivo o sí/no.
 */
export function normalizarPlantilla(entrada: unknown): { ok: true; campos: CampoPlantilla[] } | { ok: false; error: string } {
  if (!Array.isArray(entrada)) return { ok: false, error: 'La plantilla debe ser una lista de campos.' };
  if (entrada.length > 80) return { ok: false, error: 'La plantilla admite hasta 80 campos.' };
  const base = new Map(plantillaBase().map((c) => [c.clave, c]));
  const out: CampoPlantilla[] = [];
  const vistas = new Set<string>();
  let propias = 0;
  for (const raw of entrada as Array<Record<string, unknown>>) {
    if (!raw || typeof raw !== 'object') continue;
    const clave = s(raw.clave, 60);
    if (!/^[a-zA-Z][a-zA-Z0-9_]{0,59}$/.test(clave)) return { ok: false, error: 'Hay un campo con clave inválida.' };
    if (vistas.has(clave)) return { ok: false, error: 'Hay campos repetidos en la plantilla.' };
    vistas.add(clave);
    const b = base.get(clave);
    if (b) {
      const nucleo = !!b.nucleo;
      const etiqueta = s(raw.etiqueta, 120) || b.etiqueta;
      const campo: CampoPlantilla = { ...b, etiqueta, requerido: nucleo ? true : raw.requerido === true };
      if (b.tipo === 'lista' && Array.isArray(raw.opciones)) {
        const ops = (raw.opciones as unknown[]).map((o) => s(o, 120)).filter(Boolean).slice(0, 30);
        if (ops.length) campo.opciones = ops;
      }
      out.push(campo);
      continue;
    }
    if (!clave.startsWith('c_')) return { ok: false, error: 'Los campos propios deben tener una clave que empiece por c_.' };
    const tipo = String(raw.tipo ?? '');
    if (!TIPOS_VALIDOS.has(tipo) || ['formacion', 'experiencia', 'referencias', 'documentos'].includes(tipo)) {
      return { ok: false, error: 'Tipo de campo no permitido.' };
    }
    const etiqueta = s(raw.etiqueta, 120);
    if (!etiqueta) return { ok: false, error: 'Todos los campos propios necesitan una etiqueta.' };
    const campo: CampoPlantilla = { clave, etiqueta, tipo: tipo as TipoCampo, requerido: raw.requerido === true };
    const ayuda = s(raw.ayuda, 200);
    if (ayuda) campo.ayuda = ayuda;
    if (tipo === 'lista') {
      const ops = Array.isArray(raw.opciones) ? (raw.opciones as unknown[]).map((o) => s(o, 120)).filter(Boolean).slice(0, 30) : [];
      if (ops.length < 2) return { ok: false, error: 'La lista «' + etiqueta + '» necesita al menos 2 opciones.' };
      campo.opciones = Array.from(new Set(ops));
    }
    propias++;
    if (propias > 40) return { ok: false, error: 'La plantilla admite hasta 40 campos propios.' };
    out.push(campo);
  }
  // Núcleo: si falta, se agrega al principio en su orden original.
  const faltan = plantillaBase().filter((c) => c.nucleo && !vistas.has(c.clave));
  return { ok: true, campos: [...faltan, ...out] };
}

export type ArchivoCampo = { path: string; nombre: string; mime: string };

/**
 * Valida las respuestas a los campos propios de la plantilla.
 * Los campos base se validan con validarPostulacion (formulario estándar).
 */
export function validarRespuestasPlantilla(
  campos: CampoPlantilla[],
  entrada: unknown,
): { valores: Record<string, string>; errores: string[] } {
  const src = entrada && typeof entrada === 'object' && !Array.isArray(entrada) ? (entrada as Record<string, unknown>) : {};
  const valores: Record<string, string> = {};
  const errores: string[] = [];
  for (const c of campos) {
    if (c.base) continue;
    if (c.tipo === 'archivo') continue; // los archivos llegan en archivos[]
    const raw = src[c.clave];
    let v = c.tipo === 'texto_largo' ? String(raw ?? '').trim().slice(0, 2000) : s(raw, 300);
    if (v) {
      if (c.tipo === 'numero' && !/^-?\d+([.,]\d+)?$/.test(v)) errores.push('«' + c.etiqueta + '» debe ser un número.');
      if (c.tipo === 'fecha' && !/^\d{4}-\d{2}-\d{2}$/.test(v)) errores.push('«' + c.etiqueta + '» debe ser una fecha válida.');
      if (c.tipo === 'lista' && !(c.opciones ?? []).includes(v)) errores.push('Elige una opción válida en «' + c.etiqueta + '».');
      if (c.tipo === 'si_no') {
        const n = v.toLowerCase();
        if (['si', 'sí', 'true', '1'].includes(n)) v = 'Sí';
        else if (['no', 'false', '0'].includes(n)) v = 'No';
        else errores.push('Responde Sí o No en «' + c.etiqueta + '».');
      }
    }
    if (!v && c.requerido) errores.push('Completa «' + c.etiqueta + '».');
    if (v) valores[c.clave] = v;
  }
  return { valores, errores };
}

/** Campos base obligatorios (además del núcleo) que la plantilla marcó como requeridos. */
export function faltantesBaseRequeridos(campos: CampoPlantilla[], hoja: Record<string, unknown>, archivos: Array<{ tipo: string }>): string[] {
  const dp = (hoja.datosPersonales ?? {}) as Record<string, unknown>;
  const ct = (hoja.contacto ?? {}) as Record<string, unknown>;
  const val = (k: string): unknown => (k in dp ? dp[k] : k in ct ? ct[k] : hoja[k]);
  const errores: string[] = [];
  for (const c of campos) {
    if (!c.base || !c.requerido || c.nucleo) continue;
    let vacio = false;
    if (c.tipo === 'formacion' || c.tipo === 'experiencia' || c.tipo === 'referencias') {
      vacio = !Array.isArray(hoja[c.clave]) || (hoja[c.clave] as unknown[]).length === 0;
    } else if (c.tipo === 'documentos') {
      vacio = !archivos.some((a) => ['foto', 'cedula', 'cv'].includes(a.tipo));
    } else {
      vacio = !String(val(c.clave) ?? '').trim();
    }
    if (vacio) errores.push('Completa «' + c.etiqueta + '».');
  }
  return errores;
}
