/**
 * Política laboral por entidad empleadora, versionada por vigencias (migración 460).
 * La nómina y las liquidaciones leen la vigencia con vigente_desde <= fecha del cálculo.
 * Campos vacíos = se conservan los valores actuales.
 */
import type { ConfigNominaLegal } from '@/lib/nomina/configNominaLegal';
import type { ConfigLiquidacionLegal } from '@/lib/nomina/liquidacionEtapa5';

export type VehiculoPrestaciones = 'contabilidad_empleador' | 'fideicomiso' | 'fondo_prestaciones';

export const VEHICULOS_PRESTACIONES: ReadonlyArray<{ valor: VehiculoPrestaciones; etiqueta: string }> = [
  { valor: 'contabilidad_empleador', etiqueta: 'Contabilidad del empleador' },
  { valor: 'fideicomiso', etiqueta: 'Fideicomiso' },
  { valor: 'fondo_prestaciones', etiqueta: 'Fondo de prestaciones' },
];

export type BaseUtilidades = 'promedio_salario_normal_anual' | 'ultimo_salario_normal';

export type CriterioExtra = {
  numero: number;
  titulo: string;
  valor: string;
  base_legal: string;
};

export type PoliticaLaboral = {
  id?: string;
  entidad_id: string;
  vigente_desde: string;
  dias_utilidades: number | null;
  dias_utilidades_convencion: number | null;
  vacaciones_dias_base: number | null;
  vacaciones_tope_dias: number | null;
  bono_vacacional_dias_base: number | null;
  bono_vacacional_tope_dias: number | null;
  vehiculo_prestaciones: VehiculoPrestaciones | null;
  cestaticket_oficina_usd: number | null;
  cestaticket_obrero_mensual_ves: number | null;
  reposo_primeros_dias_sin_pago: number | null;
  base_utilidades: BaseUtilidades | null;
  hora_extra_nocturna_multiplicada: boolean | null;
  pensiones_piso_usd: number | null;
  pensiones_prorrateo: 'semanas_lunes' | 'mensual_completo' | null;
  pensiones_base: 'salario_mas_bonos' | 'salario_normal' | null;
  inces_base: 'salario_normal' | 'salario_integral' | null;
  criterios_extra: CriterioExtra[];
  notas: string | null;
};

export const POLITICA_CAMPOS_NUMERICOS = [
  'dias_utilidades',
  'dias_utilidades_convencion',
  'vacaciones_dias_base',
  'vacaciones_tope_dias',
  'bono_vacacional_dias_base',
  'bono_vacacional_tope_dias',
  'cestaticket_oficina_usd',
  'cestaticket_obrero_mensual_ves',
  'reposo_primeros_dias_sin_pago',
  'pensiones_piso_usd',
] as const;

function numONull(v: unknown): number | null {
  if (v == null || v === '') return null;
  const n = Number(typeof v === 'string' ? v.replace(',', '.') : v);
  return Number.isFinite(n) ? n : null;
}

function criteriosDesde(v: unknown): CriterioExtra[] {
  let arr: unknown = v;
  if (typeof v === 'string') {
    try {
      arr = JSON.parse(v);
    } catch {
      arr = [];
    }
  }
  if (!Array.isArray(arr)) return [];
  return arr
    .map((c) => {
      const o = (c ?? {}) as Record<string, unknown>;
      return {
        numero: Math.round(Number(o.numero) || 0),
        titulo: String(o.titulo ?? '').trim().slice(0, 200),
        valor: String(o.valor ?? '').trim().slice(0, 1000),
        base_legal: String(o.base_legal ?? '').trim().slice(0, 500),
      };
    })
    .filter((c) => c.titulo || c.valor)
    .slice(0, 50);
}

export function politicaDesdeFila(row: Record<string, unknown>): PoliticaLaboral {
  const veh = row.vehiculo_prestaciones;
  const base = row.base_utilidades;
  return {
    id: row.id ? String(row.id) : undefined,
    entidad_id: String(row.entidad_id ?? ''),
    vigente_desde: String(row.vigente_desde ?? '').slice(0, 10),
    dias_utilidades: numONull(row.dias_utilidades),
    dias_utilidades_convencion: numONull(row.dias_utilidades_convencion),
    vacaciones_dias_base: numONull(row.vacaciones_dias_base),
    vacaciones_tope_dias: numONull(row.vacaciones_tope_dias),
    bono_vacacional_dias_base: numONull(row.bono_vacacional_dias_base),
    bono_vacacional_tope_dias: numONull(row.bono_vacacional_tope_dias),
    vehiculo_prestaciones:
      veh === 'contabilidad_empleador' || veh === 'fideicomiso' || veh === 'fondo_prestaciones' ? veh : null,
    cestaticket_oficina_usd: numONull(row.cestaticket_oficina_usd),
    cestaticket_obrero_mensual_ves: numONull(row.cestaticket_obrero_mensual_ves),
    reposo_primeros_dias_sin_pago: numONull(row.reposo_primeros_dias_sin_pago),
    base_utilidades: base === 'promedio_salario_normal_anual' || base === 'ultimo_salario_normal' ? base : null,
    hora_extra_nocturna_multiplicada:
      typeof row.hora_extra_nocturna_multiplicada === 'boolean' ? row.hora_extra_nocturna_multiplicada : null,
    pensiones_piso_usd: numONull(row.pensiones_piso_usd),
    pensiones_prorrateo:
      row.pensiones_prorrateo === 'semanas_lunes' || row.pensiones_prorrateo === 'mensual_completo' ? row.pensiones_prorrateo : null,
    pensiones_base: row.pensiones_base === 'salario_mas_bonos' || row.pensiones_base === 'salario_normal' ? row.pensiones_base : null,
    inces_base: row.inces_base === 'salario_normal' || row.inces_base === 'salario_integral' ? row.inces_base : null,
    criterios_extra: criteriosDesde(row.criterios_extra),
    notas: row.notas ? String(row.notas) : null,
  };
}

/** Vigencia aplicable a una fecha: la más reciente con vigente_desde <= fecha. */
export function politicaVigenteEn(politicas: PoliticaLaboral[], fechaIso: string): PoliticaLaboral | null {
  const f = fechaIso.slice(0, 10);
  const aptas = politicas
    .filter((p) => p.vigente_desde && p.vigente_desde <= f)
    .sort((a, b) => (a.vigente_desde < b.vigente_desde ? 1 : a.vigente_desde > b.vigente_desde ? -1 : 0));
  return aptas[0] ?? null;
}

export type ResultadoValidacionPolitica =
  | { ok: true; fila: Record<string, unknown> }
  | { ok: false; error: string };

const LIMITES: Record<(typeof POLITICA_CAMPOS_NUMERICOS)[number], [number, number, string]> = {
  dias_utilidades: [0, 120, 'Los días de utilidades deben estar entre 0 y 120.'],
  dias_utilidades_convencion: [0, 365, 'Los días de utilidades de la convención deben estar entre 0 y 365.'],
  vacaciones_dias_base: [0, 365, 'Los días base de vacaciones no son válidos.'],
  vacaciones_tope_dias: [0, 365, 'El tope de días de vacaciones no es válido.'],
  bono_vacacional_dias_base: [0, 365, 'Los días base del bono vacacional no son válidos.'],
  bono_vacacional_tope_dias: [0, 365, 'El tope de días del bono vacacional no es válido.'],
  cestaticket_oficina_usd: [0, 100000, 'El cestaticket de oficina no es válido.'],
  cestaticket_obrero_mensual_ves: [0, 1e9, 'El cestaticket del obrero no es válido.'],
  reposo_primeros_dias_sin_pago: [0, 31, 'Los primeros días de reposo sin pago deben estar entre 0 y 31.'],
  pensiones_piso_usd: [0, 100000, 'El piso del aporte de pensiones no es válido.'],
};

export function validarPoliticaLaboral(b: Record<string, unknown>): ResultadoValidacionPolitica {
  const vigente = String(b.vigente_desde ?? '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(vigente)) return { ok: false, error: 'Indica la fecha «Vigente desde» (AAAA-MM-DD).' };
  const fila: Record<string, unknown> = { vigente_desde: vigente };
  for (const k of POLITICA_CAMPOS_NUMERICOS) {
    const v = b[k];
    if (v === undefined || v === null || v === '') {
      fila[k] = null;
      continue;
    }
    const n = numONull(v);
    const [min, max, msg] = LIMITES[k];
    if (n == null || n < min || n > max) return { ok: false, error: msg };
    fila[k] = k === 'reposo_primeros_dias_sin_pago' ? Math.round(n) : n;
  }
  const vb = fila.vacaciones_dias_base as number | null;
  const vt = fila.vacaciones_tope_dias as number | null;
  if (vb != null && vt != null && vt < vb) return { ok: false, error: 'El tope de vacaciones no puede ser menor que los días base.' };
  const bb = fila.bono_vacacional_dias_base as number | null;
  const bt = fila.bono_vacacional_tope_dias as number | null;
  if (bb != null && bt != null && bt < bb) {
    return { ok: false, error: 'El tope del bono vacacional no puede ser menor que los días base.' };
  }
  const veh = b.vehiculo_prestaciones;
  if (veh == null || veh === '') fila.vehiculo_prestaciones = null;
  else if (VEHICULOS_PRESTACIONES.some((x) => x.valor === veh)) fila.vehiculo_prestaciones = veh;
  else return { ok: false, error: 'Vehículo de prestaciones no válido.' };
  const base = b.base_utilidades;
  if (base == null || base === '') fila.base_utilidades = null;
  else if (base === 'promedio_salario_normal_anual' || base === 'ultimo_salario_normal') fila.base_utilidades = base;
  else return { ok: false, error: 'Base de utilidades no válida.' };
  const hen = b.hora_extra_nocturna_multiplicada;
  fila.hora_extra_nocturna_multiplicada =
    hen === true || hen === 'true' ? true : hen === false || hen === 'false' ? false : null;
  fila.criterios_extra = criteriosDesde(b.criterios_extra);
  const pp = b.pensiones_prorrateo;
  if (pp == null || pp === '') fila.pensiones_prorrateo = null;
  else if (pp === 'semanas_lunes' || pp === 'mensual_completo') fila.pensiones_prorrateo = pp;
  else return { ok: false, error: 'Prorrateo del aporte de pensiones no válido.' };
  const pb = b.pensiones_base;
  if (pb == null || pb === '') fila.pensiones_base = null;
  else if (pb === 'salario_mas_bonos' || pb === 'salario_normal') fila.pensiones_base = pb;
  else return { ok: false, error: 'Base del aporte de pensiones no válida.' };
  const ib = b.inces_base;
  if (ib == null || ib === '') fila.inces_base = null;
  else if (ib === 'salario_normal' || ib === 'salario_integral') fila.inces_base = ib;
  else return { ok: false, error: 'Base del INCES no válida.' };
  fila.notas = b.notas ? String(b.notas).slice(0, 2000) : null;
  return { ok: true, fila };
}

/** Extensión de la config de nómina con datos que solo vienen de la política. */
export type ConfigNominaConPolitica = ConfigNominaLegal & {
  /** Piso por trabajador de la base de pensiones (USD). Si falta, ingreso_minimo_integral_usd. */
  pensiones_piso_usd?: number | null;
  /** Cestaticket mensual del obrero (Bs.). Si falta, el homologado Bs. 135.188,00. */
  cestaticket_obrero_mensual_ves?: number | null;
  /** Primeros días de reposo común sin pago (informativo). */
  reposo_primeros_dias_sin_pago?: number | null;
  /** 'mensual_completo' = en cada período se usa el piso mensual completo (como el ejemplo de referencia). */
  pensiones_prorrateo?: 'semanas_lunes' | 'mensual_completo' | null;
  pensiones_base?: 'salario_mas_bonos' | 'salario_normal' | null;
  inces_base?: 'salario_normal' | 'salario_integral' | null;
  /** Política aplicada (para mostrar en pantallas). */
  politica_vigente_desde?: string | null;
};

/**
 * Aplica la política vigente a la config legal de nómina. No modifica la config recibida.
 * - Días de utilidades LOTTT y de la convención, bono vacacional base (alícuota FAOV).
 * - Cestaticket de oficina (USD) y del obrero (Bs.).
 * - Piso de pensiones.
 */
export function aplicarPoliticaAConfigNomina(
  cfg: ConfigNominaLegal,
  p: PoliticaLaboral | null | undefined,
): ConfigNominaConPolitica {
  if (!p) return { ...cfg };
  const out: ConfigNominaConPolitica = { ...cfg, politica_vigente_desde: p.vigente_desde };
  if (p.dias_utilidades != null) out.utilidades_dias_anuales = p.dias_utilidades;
  if (p.dias_utilidades_convencion != null) out.cct_utilidades_dias_anuales = p.dias_utilidades_convencion;
  if (p.bono_vacacional_dias_base != null) out.bono_vacacional_dias_base = p.bono_vacacional_dias_base;
  if (p.cestaticket_oficina_usd != null) out.cestaticket_oficina_mensual_usd = p.cestaticket_oficina_usd;
  if (p.cestaticket_obrero_mensual_ves != null) out.cestaticket_obrero_mensual_ves = p.cestaticket_obrero_mensual_ves;
  if (p.pensiones_piso_usd != null) out.pensiones_piso_usd = p.pensiones_piso_usd;
  if (p.reposo_primeros_dias_sin_pago != null) out.reposo_primeros_dias_sin_pago = p.reposo_primeros_dias_sin_pago;
  if (p.pensiones_prorrateo != null) out.pensiones_prorrateo = p.pensiones_prorrateo;
  if (p.pensiones_base != null) out.pensiones_base = p.pensiones_base;
  if (p.inces_base != null) out.inces_base = p.inces_base;
  return out;
}

/**
 * Aplica la política vigente a la config de liquidación (LOTTT / convención / paquete).
 * Vacaciones: el tope total = días base + adicionales máximos; se ajusta el máximo de adicionales.
 * La convención conserva 100 días de utilidades salvo que la política fije «días de utilidades (convención)».
 */
export function aplicarPoliticaAConfigLiquidacion(
  cfg: ConfigLiquidacionLegal,
  p: PoliticaLaboral | null | undefined,
): ConfigLiquidacionLegal {
  if (!p) return cfg;
  const out: ConfigLiquidacionLegal = { ...cfg };
  if (p.dias_utilidades != null) {
    out.utilidades_dias_anuales = p.dias_utilidades;
    // diasUtilidadesAnuales acota entre min y max: se amplía el rango para respetar la política.
    out.utilidades_dias_min = Math.min(out.utilidades_dias_min, p.dias_utilidades);
    out.utilidades_dias_max = Math.max(out.utilidades_dias_max, p.dias_utilidades);
  }
  if (p.dias_utilidades_convencion != null) out.cct_utilidades_dias_anuales = p.dias_utilidades_convencion;
  if (p.vacaciones_dias_base != null) out.vacaciones_dias_base = p.vacaciones_dias_base;
  if (p.vacaciones_tope_dias != null) {
    out.vacaciones_dias_adicionales_max = Math.max(0, p.vacaciones_tope_dias - out.vacaciones_dias_base);
  }
  if (p.bono_vacacional_dias_base != null) out.bono_vacacional_dias_base = p.bono_vacacional_dias_base;
  if (p.bono_vacacional_tope_dias != null) out.bono_vacacional_dias_max = p.bono_vacacional_tope_dias;
  return out;
}

export type CriterioPolitica = {
  numero: number;
  titulo: string;
  valor: string;
  base_legal: string;
  /** true si el criterio viene de la política guardada y no del valor por defecto. */
  personalizado: boolean;
};

function fmtNum(n: number): string {
  return n.toLocaleString('es-VE', { maximumFractionDigits: 2 });
}

/** Criterios numerados para mostrar, con los valores por defecto actuales cuando la política no los fija. */
export function criteriosDePolitica(
  p: PoliticaLaboral | null | undefined,
  defaults: { cestaticketOficinaUsd: number; cestaticketObreroVes: number; pensionesPisoUsd: number },
): CriterioPolitica[] {
  const cestaOf = p?.cestaticket_oficina_usd ?? defaults.cestaticketOficinaUsd;
  const cestaOb = p?.cestaticket_obrero_mensual_ves ?? defaults.cestaticketObreroVes;
  const reposo = p?.reposo_primeros_dias_sin_pago ?? 3;
  const base = p?.base_utilidades ?? 'promedio_salario_normal_anual';
  const mult = p?.hora_extra_nocturna_multiplicada ?? true;
  const piso = p?.pensiones_piso_usd ?? defaults.pensionesPisoUsd;
  const lista: CriterioPolitica[] = [
    {
      numero: 1,
      titulo: 'Monto del cestaticket',
      valor: `Oficina: USD ${fmtNum(cestaOf)} a la tasa BCV del día de pago. Obreros: Bs. ${fmtNum(cestaOb)} mensuales (homologado), salvo pacto en dólares en el contrato.`,
      base_legal: 'Ley del Cestaticket Socialista; LOTTT arts. 105 y 106.',
      personalizado: p?.cestaticket_oficina_usd != null || p?.cestaticket_obrero_mensual_ves != null,
    },
    {
      numero: 6,
      titulo: 'Salario durante reposo común',
      valor:
        reposo > 0
          ? `Los primeros ${reposo} días de reposo común no se pagan, salvo que el contrato, una política o una convención colectiva lo establezca.`
          : 'Los días de reposo común se pagan desde el primero.',
      base_legal: 'LOTTT arts. 72 y 73.',
      personalizado: p?.reposo_primeros_dias_sin_pago != null,
    },
    {
      numero: 7,
      titulo: 'Base de utilidades',
      valor:
        base === 'promedio_salario_normal_anual'
          ? 'Promedio del salario normal del ejercicio; vacaciones excluidas.'
          : 'Último salario normal devengado.',
      base_legal: 'LOTTT art. 131 y siguientes.',
      personalizado: p?.base_utilidades != null,
    },
    {
      numero: 9,
      titulo: 'Recargos de horas extra nocturnas',
      valor: mult
        ? 'Recargos multiplicados: 1,5 × 1,3 = 1,95; bono nocturno por cada hora nocturna.'
        : 'Recargos sumados: hora extra 50 % + bono nocturno 30 %.',
      base_legal: 'LOTTT arts. 117 y 118.',
      personalizado: p?.hora_extra_nocturna_multiplicada != null,
    },
    {
      numero: 13,
      titulo: 'Piso del aporte de pensiones',
      valor: `Piso de USD ${fmtNum(piso)} por trabajador desde mayo de 2026, aplicado a la base de la contribución especial de pensiones.`,
      base_legal: 'Ley de Protección de las Pensiones de Seguridad Social.',
      personalizado: p?.pensiones_piso_usd != null,
    },
  ];
  const prorr = p?.pensiones_prorrateo ?? 'semanas_lunes';
  const basePen = p?.pensiones_base ?? 'salario_mas_bonos';
  const baseInces = p?.inces_base ?? 'salario_normal';
  lista.push(
    {
      numero: 14,
      titulo: 'Base del aporte de pensiones',
      valor:
        (basePen === 'salario_mas_bonos'
          ? 'Salario normal más bonificaciones no salariales (cestaticket y complementos), con el piso por trabajador. '
          : 'Salario normal, con el piso por trabajador. ') +
        (prorr === 'mensual_completo'
          ? 'En cada período se aplica el piso mensual completo, sin prorratear.'
          : 'El piso mensual se lleva al período por semanas (lunes): mensual × 12 ÷ 52 × semanas del período.'),
      base_legal: 'Ley de Protección de las Pensiones de Seguridad Social.',
      personalizado: p?.pensiones_prorrateo != null || p?.pensiones_base != null,
    },
    {
      numero: 15,
      titulo: 'Base del INCES',
      valor: baseInces === 'salario_integral' ? 'Salario integral del período.' : 'Salario normal pagado en el período.',
      base_legal: 'Ley del INCES.',
      personalizado: p?.inces_base != null,
    },
    {
      numero: 16,
      titulo: 'Base del FAOV',
      valor: 'Salario integral: salario normal más alícuotas de utilidades y bono vacacional.',
      base_legal: 'Ley del Régimen Prestacional de Vivienda y Hábitat.',
      personalizado: false,
    },
    {
      numero: 17,
      titulo: 'Tope IVSS y paro forzoso',
      valor:
        'IVSS: 5 salarios mínimos mensuales. Paro forzoso (RPE): 10 salarios mínimos mensuales. Se llevan a la semana: tope mensual × 12 ÷ 52 por cada lunes del período.',
      base_legal: 'Ley del Seguro Social; Ley del Régimen Prestacional de Empleo.',
      personalizado: false,
    },
  );
  for (const c of p?.criterios_extra ?? []) lista.push({ ...c, personalizado: true });
  return lista.sort((a, b) => a.numero - b.numero);
}
