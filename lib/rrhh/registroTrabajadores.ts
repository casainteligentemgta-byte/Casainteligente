import { CARGOS_OBREROS, cargoOficialPorCodigo, type CargoObrero } from '@/lib/constants/cargosObreros';
import { normalizarCedula, resolverOficio } from '@/lib/rrhh/cargaMasivaObreros';

/**
 * Registro de trabajadores reales con código de cargo (Luis, 23-12-2026).
 * Validación compartida por el formulario «Nuevo trabajador» y la importación masiva.
 *
 * Datos sin columna propia en ci_empleados (banco, cuenta, pago móvil, frecuencia de pago,
 * tipo obrero/oficina, salario mensual de oficina) se guardan en
 * ci_empleados.hoja_vida_obrero.registro_nomina, sin migración.
 */

export type TipoTrabajador = 'obrero' | 'oficina';
export type FrecuenciaPago = 'semanal' | 'quincenal' | 'mensual';
export type ModalidadRegistro = 'paquete' | 'convencion' | 'ley';

export const CLAVE_REGISTRO_NOMINA = 'registro_nomina';
export const CODIGO_OFICINA = 'OFICINA';

export type RegistroNomina = {
  tipo: TipoTrabajador;
  frecuencia_pago: FrecuenciaPago;
  banco?: string | null;
  tipo_cuenta?: string | null;
  numero_cuenta?: string | null;
  pago_movil?: string | null;
  salario_mensual?: number | null;
  salario_mensual_moneda?: 'VES' | 'USD' | null;
  registrado_at?: string;
  origen?: 'formulario' | 'importacion';
};

export type EntradaRegistro = {
  nombre: string;
  cedula: string;
  tipo?: string;
  cargo_codigo?: string;
  cargo_oficina?: string;
  entidad?: string;
  obra?: string;
  telefono?: string;
  fecha_nacimiento?: string;
  direccion?: string;
  contacto_emergencia_nombre?: string;
  contacto_emergencia_telefono?: string;
  banco?: string;
  tipo_cuenta?: string;
  numero_cuenta?: string;
  pago_movil?: string;
  fecha_ingreso?: string;
  modalidad?: string;
  frecuencia_pago?: string;
  salario_mensual?: string | number;
  salario_mensual_moneda?: string;
};

export type Catalogos = {
  entidades: Array<{ id: string; nombre: string }>;
  proyectos: Array<{ id: string; nombre: string; entidad_id?: string | null }>;
};

export type RegistroValidado = {
  nombre: string;
  cedula: string;
  tipo: TipoTrabajador;
  cargo: CargoObrero | null;
  cargo_oficina: string;
  entidad_id: string | null;
  entidad_nombre: string | null;
  proyecto_id: string | null;
  obra_nombre: string | null;
  telefono: string;
  fecha_nacimiento: string | null;
  direccion: string;
  contacto_emergencia_nombre: string;
  contacto_emergencia_telefono: string;
  banco: string;
  tipo_cuenta: string;
  numero_cuenta: string;
  pago_movil: string;
  fecha_ingreso: string | null;
  modalidad: ModalidadRegistro;
  frecuencia_pago: FrecuenciaPago;
  salario_mensual: number | null;
  salario_mensual_moneda: 'VES' | 'USD';
  errores: string[];
  avisos: string[];
};

export function sinAcentos(s: string): string {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/** Solo dígitos de la cédula, para comparar «13848186», «V-13848186» y «V-13.848.186». */
export function digitosCedula(raw: string | null | undefined): string {
  return String(raw ?? '').replace(/\D/g, '').replace(/^0+/, '');
}

/** Exige la letra V o E (o la asume V si solo vienen dígitos) y devuelve «V-12345678». */
export function normalizarCedulaRegistro(raw: string): { cedula: string; letraAsumida: boolean } {
  const t = String(raw ?? '').toUpperCase().replace(/[\s.]/g, '');
  const letraAsumida = /^\d/.test(t);
  return { cedula: normalizarCedula(t), letraAsumida };
}

/** Fecha desde «2026-01-15», «15/01/2026», «15-01-2026» o serial de Excel. Devuelve YYYY-MM-DD o ''. */
export function normalizarFecha(raw: unknown): string {
  if (raw == null) return '';
  if (typeof raw === 'number' && raw > 1000 && raw < 80000) {
    const d = new Date(Math.round((raw - 25569) * 86400 * 1000));
    return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
  }
  const t = String(raw).trim();
  if (!t) return '';
  let y: number, m: number, d: number;
  let mm = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t);
  if (mm) {
    [y, m, d] = [Number(mm[1]), Number(mm[2]), Number(mm[3])];
  } else {
    mm = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})$/.exec(t);
    if (!mm) return '';
    [d, m, y] = [Number(mm[1]), Number(mm[2]), Number(mm[3])];
    if (y < 100) y += y > 40 ? 1900 : 2000;
  }
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return '';
  return dt.toISOString().slice(0, 10);
}

export function normalizarTipo(raw: unknown): TipoTrabajador | null {
  const t = sinAcentos(String(raw ?? ''));
  if (!t) return 'obrero';
  if (/^(obrero|obra|obreros|trabajador de obra|campo)/.test(t)) return 'obrero';
  if (/^(oficina|administrativ|admin|empleado)/.test(t)) return 'oficina';
  return null;
}

export function normalizarFrecuencia(raw: unknown, tipo: TipoTrabajador): FrecuenciaPago | null {
  const t = sinAcentos(String(raw ?? ''));
  if (!t) return tipo === 'oficina' ? 'quincenal' : 'semanal';
  if (t.startsWith('seman')) return 'semanal';
  if (t.startsWith('quincen')) return 'quincenal';
  if (t.startsWith('mens')) return 'mensual';
  return null;
}

export function normalizarModalidad(raw: unknown, tipo: TipoTrabajador): ModalidadRegistro | null {
  const t = sinAcentos(String(raw ?? ''));
  if (!t) return tipo === 'oficina' ? 'ley' : 'paquete';
  if (t.startsWith('paq')) return 'paquete';
  if (t.startsWith('conv')) return 'convencion';
  if (t.startsWith('ley') || t.includes('lottt')) return 'ley';
  return null;
}

function buscarPorNombre<T extends { id: string; nombre: string }>(lista: T[], raw: string): T | null {
  const t = raw.trim();
  if (!t) return null;
  const porId = lista.find((x) => x.id === t);
  if (porId) return porId;
  const n = sinAcentos(t);
  return lista.find((x) => sinAcentos(x.nombre) === n) ?? null;
}

function numeroDesde(raw: unknown): number | null {
  if (raw == null || raw === '') return null;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  const t = String(raw).replace(/[^\d,.-]/g, '');
  if (!t) return null;
  // «1.234,50» → 1234.50 ; «1234.50» se deja igual
  const norm = /,\d{1,2}$/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  const n = Number(norm);
  return Number.isFinite(n) ? n : null;
}

export function validarRegistro(e: EntradaRegistro, cat: Catalogos): RegistroValidado {
  const errores: string[] = [];
  const avisos: string[] = [];
  const s = (v: unknown) => String(v ?? '').trim();

  const nombre = s(e.nombre).replace(/\s+/g, ' ');
  if (nombre.length < 3) errores.push('Falta el nombre completo');

  const { cedula, letraAsumida } = normalizarCedulaRegistro(e.cedula);
  if (!cedula) errores.push('Cédula inválida (use V o E + número, p. ej. V-12345678)');
  else if (letraAsumida) avisos.push('Cédula sin letra: se asume V');

  const tipo = normalizarTipo(e.tipo);
  if (!tipo) errores.push('Tipo inválido: use «obrero» u «oficina»');
  const tipoEf: TipoTrabajador = tipo ?? 'obrero';

  let cargo: CargoObrero | null = null;
  const cargoOficina = s(e.cargo_oficina);
  if (tipoEf === 'obrero') {
    const cod = s(e.cargo_codigo);
    cargo = cargoOficialPorCodigo(cod) ?? (cod ? resolverOficio(cod) : null);
    // Excel convierte «2.10» en «2.1»: si además viene el nombre del cargo y no coincide, se avisa o se corrige.
    const porNombre = cargoOficina && tipoEf === 'obrero' ? resolverOficio(cargoOficina) : null;
    if (cargo && porNombre && porNombre.codigo !== cargo.codigo) {
      errores.push(
        `El código «${cod}» (${cargo.nombre}) no coincide con el cargo «${cargoOficina}» (${porNombre.codigo}). Si escribiste un código terminado en 0 (p. ej. 2.10), Excel pudo convertirlo en ${cargo.codigo}: escribe el nombre del cargo o el código con coma (${porNombre.codigo.replace('.', ',')}).`,
      );
    } else if (!cargo && porNombre) {
      cargo = porNombre;
      if (cod) avisos.push(`Código «${cod}» no reconocido: se usó el cargo «${porNombre.codigo} ${porNombre.nombre}» por su nombre`);
    }
    if (!cargo) {
      if (!cod && !cargoOficina) errores.push('Falta el código de cargo (obligatorio para obreros)');
      else if (cod) errores.push(`Código de cargo «${cod}» no está en el tabulador`);
      else errores.push(`Cargo «${cargoOficina}» no está en el tabulador: indica el código de cargo`);
    }
  } else if (!cargoOficina && !s(e.cargo_codigo)) {
    errores.push('Falta el cargo del personal de oficina');
  }

  const entRaw = s(e.entidad);
  const ent = entRaw ? buscarPorNombre(cat.entidades, entRaw) : null;
  if (!entRaw) errores.push('Falta la entidad empleadora');
  else if (!ent) errores.push(`Entidad «${entRaw}» no existe`);

  const obraRaw = s(e.obra);
  const obra = obraRaw ? buscarPorNombre(cat.proyectos, obraRaw) : null;
  if (obraRaw && !obra) errores.push(`Obra «${obraRaw}» no existe`);

  const fnRaw = s(e.fecha_nacimiento);
  const fechaNacimiento = fnRaw ? normalizarFecha(e.fecha_nacimiento) : '';
  if (fnRaw && !fechaNacimiento) errores.push('Fecha de nacimiento inválida (dd/mm/aaaa)');

  const fiRaw = s(e.fecha_ingreso);
  const fechaIngreso = fiRaw ? normalizarFecha(e.fecha_ingreso) : '';
  if (!fiRaw) errores.push('Falta la fecha de ingreso');
  else if (!fechaIngreso) errores.push('Fecha de ingreso inválida (dd/mm/aaaa)');

  const modalidad = normalizarModalidad(e.modalidad, tipoEf);
  if (!modalidad) errores.push('Modalidad inválida: paquete, convención o ley');

  const frecuencia = normalizarFrecuencia(e.frecuencia_pago, tipoEf);
  if (!frecuencia) errores.push('Frecuencia de pago inválida: semanal, quincenal o mensual');

  const salarioMensual = numeroDesde(e.salario_mensual);
  if (tipoEf === 'oficina') {
    if (s(e.salario_mensual) === '' || salarioMensual == null) errores.push('Falta el salario mensual de oficina');
    else if (salarioMensual <= 0) errores.push('El salario mensual debe ser mayor que cero');
  }
  const monedaRaw = sinAcentos(s(e.salario_mensual_moneda));
  const moneda: 'VES' | 'USD' = monedaRaw.includes('usd') || monedaRaw.includes('$') || monedaRaw.includes('dolar') ? 'USD' : 'VES';

  return {
    nombre,
    cedula,
    tipo: tipoEf,
    cargo,
    cargo_oficina: cargoOficina || (tipoEf === 'oficina' ? s(e.cargo_codigo) : ''),
    entidad_id: ent?.id ?? null,
    entidad_nombre: ent?.nombre ?? (entRaw || null),
    proyecto_id: obra?.id ?? null,
    obra_nombre: obra?.nombre ?? (obraRaw || null),
    telefono: s(e.telefono),
    fecha_nacimiento: fechaNacimiento || null,
    direccion: s(e.direccion),
    contacto_emergencia_nombre: s(e.contacto_emergencia_nombre),
    contacto_emergencia_telefono: s(e.contacto_emergencia_telefono),
    banco: s(e.banco),
    tipo_cuenta: s(e.tipo_cuenta),
    numero_cuenta: s(e.numero_cuenta).replace(/\s/g, ''),
    pago_movil: s(e.pago_movil),
    fecha_ingreso: fechaIngreso || null,
    modalidad: modalidad ?? (tipoEf === 'oficina' ? 'ley' : 'paquete'),
    frecuencia_pago: frecuencia ?? (tipoEf === 'oficina' ? 'quincenal' : 'semanal'),
    salario_mensual: salarioMensual,
    salario_mensual_moneda: moneda,
    errores,
    avisos,
  };
}

/** Encabezados de la plantilla de importación. */
export const ENCABEZADOS_PLANTILLA_REGISTRO = [
  'Nombre completo',
  'Cédula',
  'Tipo (obrero/oficina)',
  'Código de cargo',
  'Cargo oficina',
  'Entidad empleadora',
  'Obra',
  'Teléfono',
  'Fecha de nacimiento',
  'Dirección',
  'Contacto de emergencia',
  'Teléfono de emergencia',
  'Banco',
  'Tipo de cuenta',
  'Número de cuenta',
  'Pago móvil',
  'Fecha de ingreso',
  'Modalidad (paquete/convención/ley)',
  'Frecuencia de pago',
  'Salario mensual oficina',
  'Moneda salario (Bs/USD)',
] as const;

/** Lee filas de la hoja buscando columnas por nombre aproximado (sin acentos, sin importar mayúsculas). */
export function entradasDesdeHoja(rows: Record<string, unknown>[]): EntradaRegistro[] {
  const reglas: Array<[keyof EntradaRegistro, (h: string) => boolean]> = [
    ['nombre', (h) => h.includes('nombre') && !h.includes('emergencia') && !h.includes('banco')],
    ['cedula', (h) => h.includes('cedula') || h === 'ci' || h.includes('documento')],
    ['tipo', (h) => h.startsWith('tipo') && !h.includes('cuenta')],
    ['cargo_codigo', (h) => h.includes('codigo')],
    ['cargo_oficina', (h) => h.includes('cargo') && !h.includes('codigo')],
    ['entidad', (h) => h.includes('entidad') || h.includes('empresa') || h.includes('patrono')],
    ['obra', (h) => h === 'obra' || h.startsWith('obra') || h.includes('proyecto')],
    ['telefono', (h) => (h.includes('telefono') || h.includes('celular') || h.includes('whatsapp')) && !h.includes('emergencia')],
    ['fecha_nacimiento', (h) => h.includes('nacimiento')],
    ['direccion', (h) => h.includes('direccion')],
    ['contacto_emergencia_nombre', (h) => h.includes('emergencia') && !h.includes('telefono')],
    ['contacto_emergencia_telefono', (h) => h.includes('emergencia') && h.includes('telefono')],
    ['banco', (h) => h === 'banco' || h.startsWith('banco')],
    ['tipo_cuenta', (h) => h.includes('tipo') && h.includes('cuenta')],
    ['numero_cuenta', (h) => h.includes('cuenta') && !h.includes('tipo')],
    ['pago_movil', (h) => h.includes('pago movil') || h.includes('pagomovil')],
    ['fecha_ingreso', (h) => h.includes('ingreso')],
    ['modalidad', (h) => h.includes('modalidad') || h.includes('liquidacion')],
    ['frecuencia_pago', (h) => h.includes('frecuencia')],
    ['salario_mensual', (h) => h.includes('salario') && !h.includes('moneda')],
    ['salario_mensual_moneda', (h) => h.includes('moneda')],
  ];
  return rows
    .map((r) => {
      const out: Record<string, string> = {};
      const keys = Object.keys(r);
      for (const [campo, pred] of reglas) {
        const k = keys.find((kk) => pred(sinAcentos(kk).replace(/\s+/g, ' ')));
        out[campo] = k != null ? String(r[k] ?? '').trim() : '';
      }
      return out as EntradaRegistro;
    })
    .filter((e) => Object.values(e).some((v) => String(v ?? '').trim()));
}

export function leerRegistroNomina(hoja: unknown): Partial<RegistroNomina> | null {
  if (!hoja || typeof hoja !== 'object' || Array.isArray(hoja)) return null;
  const r = (hoja as Record<string, unknown>)[CLAVE_REGISTRO_NOMINA];
  if (!r || typeof r !== 'object' || Array.isArray(r)) return null;
  return r as Partial<RegistroNomina>;
}

/** Personal de oficina: no aplica el aviso de «cargo sin código» del tabulador de obreros. */
export function esOficinaRegistrado(row: { cargo_codigo?: string | null; hoja_vida_obrero?: unknown }): boolean {
  if (String(row.cargo_codigo ?? '').trim().toUpperCase() === CODIGO_OFICINA) return true;
  return leerRegistroNomina(row.hoja_vida_obrero)?.tipo === 'oficina';
}

export const LISTA_CODIGOS_CARGOS = CARGOS_OBREROS;
