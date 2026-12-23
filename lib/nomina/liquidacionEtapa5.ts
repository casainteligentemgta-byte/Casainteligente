/**
 * Nómina · Etapa 5: vacaciones, bono vacacional, utilidades y prestaciones (LOTTT)
 * + «liquidación por paquete» (una semana de salario por cada mes trabajado).
 *
 * Módulo puro (sin BD). Todos los parámetros legales llegan desde
 * `ci_config_nomina_legal` (versionado por vigencia_desde); los valores de abajo
 * son solo el respaldo si falta la fila.
 *
 * Fuentes (respaldo):
 * - Vacaciones 15 días hábiles + 1 por año adicional, máx. 15 adicionales: LOTTT art. 190.
 *   Fracción: proporcional a los meses completos trabajados: art. 196.
 * - Bono vacacional 15 días de salario + 1 por año, hasta 30: LOTTT art. 192; fracción art. 196.
 * - Utilidades: mínimo 30 días, máximo 120: LOTTT art. 131; fracción por meses completos: art. 132.
 * - Prestaciones: garantía 15 días por trimestre; 2 días adicionales por año después del
 *   primero, acumulativos hasta 30; menos de 3 meses: 5 días por mes o fracción;
 *   cálculo retroactivo 30 días por año o fracción superior a 6 meses, al último salario;
 *   se paga lo mayor: LOTTT art. 142. Base = salario integral (art. 122).
 */
import { roundHalfUp2, usdAVes } from '@/lib/nomina/redondeoBcv';

export type ModalidadLiquidacion = 'ley' | 'paquete';

export type ConfigLiquidacionLegal = {
  vigencia_desde: string;
  vacaciones_dias_base: number;
  vacaciones_dias_adicionales_por_anio: number;
  vacaciones_dias_adicionales_max: number;
  bono_vacacional_dias_base: number;
  bono_vacacional_dias_adicionales_por_anio: number;
  bono_vacacional_dias_max: number;
  utilidades_dias_anuales: number;
  utilidades_dias_min: number;
  utilidades_dias_max: number;
  /** Días del año usados para las alícuotas (360 comercial o 365). */
  dias_anio_alicuota: number;
  prestaciones_dias_por_trimestre: number;
  prestaciones_dias_adicionales_por_anio: number;
  prestaciones_dias_adicionales_max: number;
  prestaciones_dias_por_mes_menos_3_meses: number;
  prestaciones_dias_retroactivo_por_anio: number;
  /** Tasa anual de intereses sobre prestaciones, en fracción (0.12 = 12 %). */
  prestaciones_tasa_interes_anual: number;
  prestaciones_anticipar_trimestre_iniciado: boolean;
  paquete_dias_por_mes: number;
};

export const CONFIG_LIQUIDACION_2026: ConfigLiquidacionLegal = {
  vigencia_desde: '2026-01-01',
  vacaciones_dias_base: 15,
  vacaciones_dias_adicionales_por_anio: 1,
  vacaciones_dias_adicionales_max: 15,
  bono_vacacional_dias_base: 15,
  bono_vacacional_dias_adicionales_por_anio: 1,
  bono_vacacional_dias_max: 30,
  utilidades_dias_anuales: 30,
  utilidades_dias_min: 30,
  utilidades_dias_max: 120,
  dias_anio_alicuota: 360,
  prestaciones_dias_por_trimestre: 15,
  prestaciones_dias_adicionales_por_anio: 2,
  prestaciones_dias_adicionales_max: 30,
  prestaciones_dias_por_mes_menos_3_meses: 5,
  prestaciones_dias_retroactivo_por_anio: 30,
  prestaciones_tasa_interes_anual: 0,
  prestaciones_anticipar_trimestre_iniciado: true,
  paquete_dias_por_mes: 7,
};

export function configLiquidacionDesdeFila(
  row: Record<string, unknown> | null | undefined,
): ConfigLiquidacionLegal {
  const d = CONFIG_LIQUIDACION_2026;
  if (!row) return { ...d };
  const num = (k: keyof ConfigLiquidacionLegal) => {
    const v = Number(row[k]);
    return row[k] != null && Number.isFinite(v) ? v : (d[k] as number);
  };
  return {
    vigencia_desde: String(row.vigencia_desde ?? d.vigencia_desde).slice(0, 10),
    vacaciones_dias_base: num('vacaciones_dias_base'),
    vacaciones_dias_adicionales_por_anio: num('vacaciones_dias_adicionales_por_anio'),
    vacaciones_dias_adicionales_max: num('vacaciones_dias_adicionales_max'),
    bono_vacacional_dias_base: num('bono_vacacional_dias_base'),
    bono_vacacional_dias_adicionales_por_anio: num('bono_vacacional_dias_adicionales_por_anio'),
    bono_vacacional_dias_max: num('bono_vacacional_dias_max'),
    utilidades_dias_anuales: num('utilidades_dias_anuales'),
    utilidades_dias_min: num('utilidades_dias_min'),
    utilidades_dias_max: num('utilidades_dias_max'),
    dias_anio_alicuota: num('dias_anio_alicuota') || 360,
    prestaciones_dias_por_trimestre: num('prestaciones_dias_por_trimestre'),
    prestaciones_dias_adicionales_por_anio: num('prestaciones_dias_adicionales_por_anio'),
    prestaciones_dias_adicionales_max: num('prestaciones_dias_adicionales_max'),
    prestaciones_dias_por_mes_menos_3_meses: num('prestaciones_dias_por_mes_menos_3_meses'),
    prestaciones_dias_retroactivo_por_anio: num('prestaciones_dias_retroactivo_por_anio'),
    prestaciones_tasa_interes_anual: num('prestaciones_tasa_interes_anual'),
    prestaciones_anticipar_trimestre_iniciado:
      row.prestaciones_anticipar_trimestre_iniciado == null
        ? d.prestaciones_anticipar_trimestre_iniciado
        : row.prestaciones_anticipar_trimestre_iniciado === true,
    paquete_dias_por_mes: num('paquete_dias_por_mes') || 7,
  };
}

// ── Fechas (UTC, sin zona) ─────────────────────────────────────────────────

type Ymd = { y: number; m: number; d: number };

export function parseIso(iso: string): Ymd {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) throw new Error(`Fecha inválida: ${iso}`);
  return { y, m, d };
}

function toIso({ y, m, d }: Ymd): string {
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function diasDelMes(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Suma meses conservando el día; si no existe (31 → febrero) usa el último día del mes. */
export function sumarMeses(iso: string, n: number): string {
  const { y, m, d } = parseIso(iso);
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return toIso({ y: ny, m: nm, d: Math.min(d, diasDelMes(ny, nm)) });
}

export function sumarDias(iso: string, n: number): string {
  const { y, m, d } = parseIso(iso);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

export function diffDias(desde: string, hasta: string): number {
  const a = parseIso(desde);
  const b = parseIso(hasta);
  return Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 86_400_000);
}

export type TiempoServicio = {
  fechaInicio: string;
  /** Último día trabajado (inclusive). */
  fechaFin: string;
  mesesCompletos: number;
  aniosCompletos: number;
  mesesEnAnioEnCurso: number;
  /** Días después del último mes completo. */
  diasUltimoMes: number;
  /** Días que dura el «mes de servicio» en curso (aniversario → aniversario siguiente). */
  diasDelMesEnCurso: number;
  inicioMesEnCurso: string;
  /** Meses contando fracción (mes iniciado) — para «mes o fracción». */
  mesesConFraccion: number;
  diasTotales: number;
};

export function calcularTiempoServicio(fechaInicio: string, fechaFin: string): TiempoServicio {
  const inicio = fechaInicio.slice(0, 10);
  const fin = fechaFin.slice(0, 10);
  if (diffDias(inicio, fin) < 0) throw new Error('La fecha de egreso es anterior a la de ingreso.');
  const finExcl = sumarDias(fin, 1);
  let meses = 0;
  while (diffDias(sumarMeses(inicio, meses + 1), finExcl) >= 0 && meses < 1200) meses++;
  const inicioMes = sumarMeses(inicio, meses);
  const finMes = sumarMeses(inicio, meses + 1);
  const diasUltimoMes = Math.max(0, diffDias(inicioMes, finExcl));
  const diasDelMesEnCurso = Math.max(1, diffDias(inicioMes, finMes));
  return {
    fechaInicio: inicio,
    fechaFin: fin,
    mesesCompletos: meses,
    aniosCompletos: Math.floor(meses / 12),
    mesesEnAnioEnCurso: meses % 12,
    diasUltimoMes,
    diasDelMesEnCurso,
    inicioMesEnCurso: inicioMes,
    mesesConFraccion: meses + (diasUltimoMes > 0 ? 1 : 0),
    diasTotales: diffDias(inicio, finExcl),
  };
}

// ── Días legales por antigüedad ────────────────────────────────────────────

/** Vacaciones del año de servicio n (n = 1 → 15). */
export function diasVacacionesAnio(n: number, c: ConfigLiquidacionLegal): number {
  if (n < 1) return 0;
  const extra = Math.min(
    (n - 1) * c.vacaciones_dias_adicionales_por_anio,
    c.vacaciones_dias_adicionales_max,
  );
  return c.vacaciones_dias_base + extra;
}

/** Bono vacacional del año de servicio n (n = 1 → 15), tope 30. */
export function diasBonoVacacionalAnio(n: number, c: ConfigLiquidacionLegal): number {
  if (n < 1) return 0;
  return Math.min(
    c.bono_vacacional_dias_base + (n - 1) * c.bono_vacacional_dias_adicionales_por_anio,
    c.bono_vacacional_dias_max,
  );
}

export function diasUtilidadesAnuales(c: ConfigLiquidacionLegal): number {
  return Math.min(Math.max(c.utilidades_dias_anuales, c.utilidades_dias_min), c.utilidades_dias_max);
}

// ── Líneas ─────────────────────────────────────────────────────────────────

export type LineaLiquidacion = {
  codigo: string;
  concepto: string;
  dias?: number;
  usd: number;
  ves: number;
  detalle?: string;
};

export type EntradaLiquidacion = {
  modalidad: ModalidadLiquidacion;
  fechaInicio: string;
  fechaFin: string;
  salarioDiarioUsd: number;
  /** Si se omite: salario mensual / 30 (salario normal diario, art. 122). */
  salarioNormalDiarioUsd?: number | null;
  tasaBcv: number;
  tasaBcvFecha?: string | null;
  prorrateoUltimoMes: boolean;
  /** Sobrescribe los días del último mes (p. ej. días efectivamente trabajados según asistencia). */
  diasUltimoMesManual?: number | null;
  /** Sobrescribe la duración del mes en curso (p. ej. 31). */
  diasDelMesManual?: number | null;
  /** Montos ya pagados/anticipados que se descuentan (USD). */
  anticiposUsd?: number | null;
  vacacionesDisfrutadasDias?: number | null;
  config: ConfigLiquidacionLegal;
};

export type ResultadoLiquidacion = {
  modalidad: ModalidadLiquidacion;
  tiempo: TiempoServicio;
  salarioDiarioUsd: number;
  salarioNormalDiarioUsd: number;
  salarioIntegralDiarioUsd: number | null;
  tasaBcv: number;
  tasaBcvFecha: string | null;
  lineas: LineaLiquidacion[];
  subtotalUsd: number;
  deduccionesUsd: number;
  totalUsd: number;
  totalVes: number;
  leyenda: string;
  notas: string[];
  desgloseLey?: DesgloseLey;
  desglosePaquete?: DesglosePaquete;
};

export type DesglosePaquete = {
  diasPorMes: number;
  montoPorMesUsd: number;
  mesesCompletos: number;
  montoMesesUsd: number;
  prorrateoAplica: boolean;
  diasUltimoMes: number;
  diasDelMes: number;
  fraccionUltimoMes: number;
  montoProrrateoUsd: number;
};

export type DesgloseLey = {
  vacacionesDias: number;
  bonoVacacionalDias: number;
  utilidadesDias: number;
  garantiaDias: number;
  garantiaTrimestres: number;
  garantiaAdicionalesDias: number;
  garantiaUsd: number;
  interesesUsd: number;
  retroactivoAnios: number;
  retroactivoDias: number;
  retroactivoUsd: number;
  prestacionesElegidas: 'garantia' | 'retroactivo';
  prestacionesUsd: number;
};

export const LEYENDA_PAQUETE =
  'Liquidación por paquete: una semana de salario por cada mes trabajado. Este monto incluye prestaciones sociales, utilidades, vacaciones y bono vacacional.';

export const LEYENDA_LEY =
  'Liquidación conforme a la LOTTT: vacaciones (arts. 190 y 196), bono vacacional (arts. 192 y 196), utilidades (arts. 131 y 132) y prestaciones sociales con salario integral (arts. 122 y 142), pagando lo mayor entre la garantía y el cálculo retroactivo.';

function linea(
  codigo: string,
  concepto: string,
  usd: number,
  tasa: number,
  extra?: { dias?: number; detalle?: string },
): LineaLiquidacion {
  const u = roundHalfUp2(usd);
  return { codigo, concepto, usd: u, ves: usdAVes(u, tasa), dias: extra?.dias, detalle: extra?.detalle };
}

// ── Paquete ────────────────────────────────────────────────────────────────

export function calcularPaquete(e: EntradaLiquidacion): ResultadoLiquidacion {
  const c = e.config;
  const t = calcularTiempoServicio(e.fechaInicio, e.fechaFin);
  const sd = Math.max(0, Number(e.salarioDiarioUsd) || 0);
  const tasa = Number(e.tasaBcv) || 0;
  const diasPorMes = c.paquete_dias_por_mes || 7;
  const montoPorMes = diasPorMes * sd;
  const montoMeses = t.mesesCompletos * montoPorMes;
  const diasUltimo =
    e.diasUltimoMesManual != null && Number.isFinite(Number(e.diasUltimoMesManual))
      ? Math.max(0, Number(e.diasUltimoMesManual))
      : t.diasUltimoMes;
  const diasMes =
    e.diasDelMesManual != null && Number(e.diasDelMesManual) > 0
      ? Number(e.diasDelMesManual)
      : t.diasDelMesEnCurso;
  const fraccion = diasUltimo > 0 ? Math.min(1, diasUltimo / diasMes) : 0;
  const prorratea = Boolean(e.prorrateoUltimoMes) && fraccion > 0;
  const montoProrrateo = prorratea ? fraccion * montoPorMes : 0;

  const lineas: LineaLiquidacion[] = [
    linea(
      'PAQ_MESES',
      `Paquete: ${t.mesesCompletos} mes(es) completo(s) × ${diasPorMes} días × USD ${sd.toFixed(2)}`,
      montoMeses,
      tasa,
      { dias: t.mesesCompletos * diasPorMes },
    ),
  ];
  if (prorratea) {
    lineas.push(
      linea(
        'PAQ_PRORRATEO',
        `Prorrateo último mes: ${diasUltimo}/${diasMes} días × ${diasPorMes} días × USD ${sd.toFixed(2)}`,
        montoProrrateo,
        tasa,
        { detalle: `Fracción ${(fraccion * 100).toFixed(2)} % de una semana de salario` },
      ),
    );
  } else if (diasUltimo > 0) {
    lineas.push(
      linea('PAQ_PRORRATEO_NO', `Último mes incompleto (${diasUltimo} días): sin prorrateo para esta empresa`, 0, tasa),
    );
  }

  const notas: string[] = [
    'El paquete es todo incluido: prestaciones sociales, utilidades, vacaciones y bono vacacional.',
  ];
  if (e.diasUltimoMesManual != null) notas.push('Días del último mes indicados manualmente por RRHH.');

  return cerrar({
    modalidad: 'paquete',
    tiempo: t,
    salarioDiarioUsd: sd,
    salarioNormalDiarioUsd: e.salarioNormalDiarioUsd ?? sd,
    salarioIntegralDiarioUsd: null,
    tasaBcv: tasa,
    tasaBcvFecha: e.tasaBcvFecha ?? null,
    lineas,
    leyenda: LEYENDA_PAQUETE,
    notas,
    anticiposUsd: e.anticiposUsd ?? 0,
    desglosePaquete: {
      diasPorMes,
      montoPorMesUsd: roundHalfUp2(montoPorMes),
      mesesCompletos: t.mesesCompletos,
      montoMesesUsd: roundHalfUp2(montoMeses),
      prorrateoAplica: prorratea,
      diasUltimoMes: diasUltimo,
      diasDelMes: diasMes,
      fraccionUltimoMes: fraccion,
      montoProrrateoUsd: roundHalfUp2(montoProrrateo),
    },
  });
}

// ── Ley ────────────────────────────────────────────────────────────────────

export function calcularLey(e: EntradaLiquidacion): ResultadoLiquidacion {
  const c = e.config;
  const t = calcularTiempoServicio(e.fechaInicio, e.fechaFin);
  const sd = Math.max(0, Number(e.salarioDiarioUsd) || 0);
  const sn =
    e.salarioNormalDiarioUsd != null && Number(e.salarioNormalDiarioUsd) > 0
      ? Number(e.salarioNormalDiarioUsd)
      : sd;
  const tasa = Number(e.tasaBcv) || 0;
  const notas: string[] = [];
  const lineas: LineaLiquidacion[] = [];

  // Vacaciones y bono vacacional: años cumplidos + fracción por meses completos (art. 196).
  let vacDias = 0;
  let bonoDias = 0;
  for (let n = 1; n <= t.aniosCompletos; n++) {
    vacDias += diasVacacionesAnio(n, c);
    bonoDias += diasBonoVacacionalAnio(n, c);
  }
  const anioEnCurso = t.aniosCompletos + 1;
  const vacFrac = (diasVacacionesAnio(anioEnCurso, c) * t.mesesEnAnioEnCurso) / 12;
  const bonoFrac = (diasBonoVacacionalAnio(anioEnCurso, c) * t.mesesEnAnioEnCurso) / 12;
  vacDias += vacFrac;
  bonoDias += bonoFrac;
  const disfrutadas = Math.max(0, Number(e.vacacionesDisfrutadasDias) || 0);
  if (disfrutadas > 0) {
    vacDias = Math.max(0, vacDias - disfrutadas);
    notas.push(`Se descuentan ${disfrutadas} día(s) de vacaciones ya disfrutadas/pagadas.`);
  }
  lineas.push(
    linea('VAC', `Vacaciones (${vacDias.toFixed(2)} días × salario normal)`, vacDias * sn, tasa, {
      dias: roundHalfUp2(vacDias),
      detalle: `Años cumplidos: ${t.aniosCompletos}; fracción: ${t.mesesEnAnioEnCurso}/12 de ${diasVacacionesAnio(anioEnCurso, c)} días`,
    }),
  );
  lineas.push(
    linea('BONO_VAC', `Bono vacacional (${bonoDias.toFixed(2)} días × salario normal)`, bonoDias * sn, tasa, {
      dias: roundHalfUp2(bonoDias),
    }),
  );

  // Utilidades: días anuales × meses completos / 12.
  const utilAnual = diasUtilidadesAnuales(c);
  const utilDias = (utilAnual * t.mesesCompletos) / 12;
  lineas.push(
    linea(
      'UTIL',
      `Utilidades (${utilAnual} días/año × ${t.mesesCompletos}/12 meses = ${utilDias.toFixed(2)} días)`,
      utilDias * sn,
      tasa,
      { dias: roundHalfUp2(utilDias) },
    ),
  );

  // Salario integral (art. 122): normal + alícuota de utilidades + alícuota de bono vacacional.
  const bonoAnioActual = diasBonoVacacionalAnio(Math.max(1, t.mesesConFraccion > 12 ? anioEnCurso : 1), c);
  const alicUtil = (sn * utilAnual) / c.dias_anio_alicuota;
  const alicBono = (sn * bonoAnioActual) / c.dias_anio_alicuota;
  const si = sn + alicUtil + alicBono;

  // Garantía de prestaciones (art. 142 a y b).
  let garantiaDias = 0;
  let trimestres = 0;
  let adicionales = 0;
  if (t.mesesConFraccion === 0) {
    garantiaDias = 0;
  } else if (t.mesesCompletos < 3) {
    garantiaDias = c.prestaciones_dias_por_mes_menos_3_meses * t.mesesConFraccion;
    notas.push(`Menos de 3 meses: ${c.prestaciones_dias_por_mes_menos_3_meses} días por mes o fracción (art. 142).`);
  } else {
    trimestres = Math.floor(t.mesesCompletos / 3);
    if (
      c.prestaciones_anticipar_trimestre_iniciado &&
      (t.mesesCompletos % 3 > 0 || t.diasUltimoMes > 0)
    ) {
      trimestres += 1;
    }
    for (let n = 2; n <= t.aniosCompletos; n++) {
      adicionales += Math.min(
        (n - 1) * c.prestaciones_dias_adicionales_por_anio,
        c.prestaciones_dias_adicionales_max,
      );
    }
    garantiaDias = trimestres * c.prestaciones_dias_por_trimestre + adicionales;
  }
  const garantiaUsd = garantiaDias * si;

  // Intereses sobre la garantía: tasa anual / 12 por cada mes completo desde el depósito.
  const tasaInt = Math.max(0, c.prestaciones_tasa_interes_anual);
  let interesesUsd = 0;
  if (tasaInt > 0 && t.mesesCompletos >= 3) {
    // Depósitos trimestrales al cierre de cada trimestre.
    for (let q = 1; q * 3 <= t.mesesCompletos; q++) {
      const mesesDesdeDeposito = t.mesesCompletos - q * 3;
      interesesUsd += c.prestaciones_dias_por_trimestre * si * (tasaInt / 12) * mesesDesdeDeposito;
    }
    // Días adicionales: se depositan al cumplir cada año.
    for (let n = 2; n <= t.aniosCompletos; n++) {
      const dias = Math.min((n - 1) * c.prestaciones_dias_adicionales_por_anio, c.prestaciones_dias_adicionales_max);
      interesesUsd += dias * si * (tasaInt / 12) * (t.mesesCompletos - n * 12);
    }
  } else if (tasaInt === 0) {
    notas.push('Tasa de intereses sobre prestaciones en 0 %: configurar la tasa BCV vigente en ci_config_nomina_legal.');
  }

  // Retroactivo (art. 142 c): 30 días por año o fracción superior a 6 meses.
  const mesesFrac = t.mesesEnAnioEnCurso + (t.diasUltimoMes > 0 ? t.diasUltimoMes / t.diasDelMesEnCurso : 0);
  let retroAnios = t.aniosCompletos + (mesesFrac > 6 ? 1 : 0);
  if (t.aniosCompletos === 0 && retroAnios === 0 && t.mesesConFraccion > 0 && mesesFrac > 6) retroAnios = 1;
  const retroDias = retroAnios * c.prestaciones_dias_retroactivo_por_anio;
  const retroUsd = retroDias * si;

  const usaRetro = retroUsd > garantiaUsd;
  const prestacionesUsd = usaRetro ? retroUsd : garantiaUsd;
  lineas.push(
    linea(
      'PREST_GAR',
      `Garantía de prestaciones (${garantiaDias} días × salario integral USD ${si.toFixed(4)})`,
      garantiaUsd,
      tasa,
      { dias: garantiaDias, detalle: `${trimestres} trimestre(s) + ${adicionales} día(s) adicional(es)` },
    ),
  );
  lineas.push(
    linea(
      'PREST_RETRO',
      `Cálculo retroactivo (${retroAnios} año(s) × ${c.prestaciones_dias_retroactivo_por_anio} días × salario integral)`,
      retroUsd,
      tasa,
      { dias: retroDias },
    ),
  );
  // Se paga lo mayor: se resta el menor para que el total refleje solo el elegido.
  lineas.push(
    linea(
      'PREST_AJUSTE',
      usaRetro
        ? 'Ajuste: se paga el cálculo retroactivo (mayor); se descuenta la garantía'
        : 'Ajuste: se paga la garantía (mayor o igual); se descuenta el retroactivo',
      -(usaRetro ? garantiaUsd : retroUsd),
      tasa,
    ),
  );
  lineas.push(linea('PREST_INT', `Intereses sobre prestaciones (${(tasaInt * 100).toFixed(2)} % anual)`, interesesUsd, tasa));

  return cerrar({
    modalidad: 'ley',
    tiempo: t,
    salarioDiarioUsd: sd,
    salarioNormalDiarioUsd: sn,
    salarioIntegralDiarioUsd: si,
    tasaBcv: tasa,
    tasaBcvFecha: e.tasaBcvFecha ?? null,
    lineas,
    leyenda: LEYENDA_LEY,
    notas,
    anticiposUsd: e.anticiposUsd ?? 0,
    desgloseLey: {
      vacacionesDias: roundHalfUp2(vacDias),
      bonoVacacionalDias: roundHalfUp2(bonoDias),
      utilidadesDias: roundHalfUp2(utilDias),
      garantiaDias,
      garantiaTrimestres: trimestres,
      garantiaAdicionalesDias: adicionales,
      garantiaUsd: roundHalfUp2(garantiaUsd),
      interesesUsd: roundHalfUp2(interesesUsd),
      retroactivoAnios: retroAnios,
      retroactivoDias: retroDias,
      retroactivoUsd: roundHalfUp2(retroUsd),
      prestacionesElegidas: usaRetro ? 'retroactivo' : 'garantia',
      prestacionesUsd: roundHalfUp2(prestacionesUsd),
    },
  });
}

function cerrar(
  r: Omit<ResultadoLiquidacion, 'subtotalUsd' | 'deduccionesUsd' | 'totalUsd' | 'totalVes'> & {
    anticiposUsd: number;
  },
): ResultadoLiquidacion {
  const { anticiposUsd, ...rest } = r;
  const lineas = [...rest.lineas];
  const subtotal = roundHalfUp2(lineas.reduce((a, l) => a + l.usd, 0));
  const anticipos = Math.max(0, Number(anticiposUsd) || 0);
  let deducciones = 0;
  if (anticipos > 0) {
    const ded = Math.min(anticipos, Math.max(0, subtotal));
    lineas.push(linea('ANTICIPOS', 'Menos: anticipos / adelantos de prestaciones ya pagados', -ded, rest.tasaBcv));
    deducciones = roundHalfUp2(ded);
  }
  const totalUsd = roundHalfUp2(Math.max(0, subtotal - deducciones));
  return {
    ...rest,
    lineas,
    subtotalUsd: subtotal,
    deduccionesUsd: deducciones,
    totalUsd,
    totalVes: usdAVes(totalUsd, rest.tasaBcv),
  };
}

export function calcularLiquidacion(e: EntradaLiquidacion): ResultadoLiquidacion {
  return e.modalidad === 'paquete' ? calcularPaquete(e) : calcularLey(e);
}

// ── Resolución de modalidad ────────────────────────────────────────────────

export type ConfigModalidadEntidad = {
  modalidad: ModalidadLiquidacion;
  prorrateo_ultimo_mes: boolean;
} | null;

export type OverrideTrabajador = {
  modalidad?: ModalidadLiquidacion | null;
  prorrateo_ultimo_mes?: boolean | null;
} | null;

export function resolverModalidad(
  entidad: ConfigModalidadEntidad,
  trabajador: OverrideTrabajador,
): { modalidad: ModalidadLiquidacion; prorrateoUltimoMes: boolean; origen: 'trabajador' | 'empresa' | 'defecto' } {
  const baseMod = entidad?.modalidad ?? 'ley';
  const basePro = entidad?.prorrateo_ultimo_mes ?? false;
  if (trabajador?.modalidad) {
    return {
      modalidad: trabajador.modalidad,
      prorrateoUltimoMes:
        trabajador.prorrateo_ultimo_mes ?? (trabajador.modalidad === 'paquete' ? basePro : false),
      origen: 'trabajador',
    };
  }
  if (trabajador?.prorrateo_ultimo_mes != null) {
    return { modalidad: baseMod, prorrateoUltimoMes: trabajador.prorrateo_ultimo_mes, origen: 'trabajador' };
  }
  return { modalidad: baseMod, prorrateoUltimoMes: basePro, origen: entidad ? 'empresa' : 'defecto' };
}
