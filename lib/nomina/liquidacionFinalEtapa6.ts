import {
  type ComparacionLiquidacion,
  type LineaLiquidacion,
  type ModalidadLiquidacion,
  type ResultadoLiquidacion,
} from '@/lib/nomina/liquidacionEtapa5';
import { roundHalfUp2 } from '@/lib/nomina/redondeoBcv';
import {
  type ClasePagoObra,
  inferirClasePagoObra,
  semanaAdicionalFijaUsd,
} from '@/lib/nomina/reglasPagoObra';

/**
 * Etapa 6 · Liquidación final (finiquito) al terminar la relación laboral.
 *
 *   salario pendiente (días pendientes × salario diario)
 * + beneficios según la modalidad de la ficha (Etapa 5: paquete, convención o ley)
 * + semana(s) adicional(es) de la Cl. SÉPTIMA (una por cada 4 semanas trabajadas; no incluida en el paquete).
 *   Cada semana adicional es el MONTO FIJO de la nómina semanal: USD 90 ayudante / USD 115 clasificado
 *   (Luis, 23-12-2026), tomado de las mismas constantes de reglasPagoObra.
 * + indemnización art. 92 LOTTT si el despido es injustificado
 *   (en paquete: igual al monto del paquete, es decir, el paquete se paga doble; encendida por defecto)
 * − anticipos, préstamos y adelantos
 * = total a pagar (USD de referencia; se paga en Bs. a la tasa BCV).
 */

export type MotivoEgreso =
  | 'renuncia'
  | 'despido_justificado'
  | 'despido_injustificado'
  | 'fin_obra'
  | 'mutuo_acuerdo';

export const MOTIVOS_EGRESO: ReadonlyArray<{ valor: MotivoEgreso; etiqueta: string }> = [
  { valor: 'renuncia', etiqueta: 'Renuncia' },
  { valor: 'despido_justificado', etiqueta: 'Despido justificado' },
  { valor: 'despido_injustificado', etiqueta: 'Despido injustificado' },
  { valor: 'fin_obra', etiqueta: 'Fin de obra' },
  { valor: 'mutuo_acuerdo', etiqueta: 'Mutuo acuerdo' },
];

export function esMotivoEgreso(v: unknown): v is MotivoEgreso {
  return MOTIVOS_EGRESO.some((m) => m.valor === v);
}

export function etiquetaMotivoEgreso(m: string | null | undefined): string {
  return MOTIVOS_EGRESO.find((x) => x.valor === m)?.etiqueta ?? String(m ?? '—');
}

export type EntradaLiquidacionFinal = {
  motivo: MotivoEgreso;
  fechaEgreso: string;
  /** Días de salario pendientes de pago (desde el último período pagado hasta el egreso). */
  diasPendientes: number;
  salarioDiarioUsd: number;
  tasaBcv: number;
  /** Beneficios de la Etapa 5 ya calculados con la modalidad de la ficha. */
  beneficios: ResultadoLiquidacion;
  comparacion?: ComparacionLiquidacion | null;
  /**
   * Paquete: ¿aplica la indemnización art. 92 en despido injustificado? Por defecto sí
   * (Luis, 23-12-2026): equivale al monto del paquete. Solo false la apaga.
   */
  indemnizacionArt92EnPaquete?: boolean;
  /** Monto manual de la indemnización (USD), si RRHH lo ajusta. */
  indemnizacionManualUsd?: number | null;
  /** Anticipos / préstamos adicionales a los ya descontados en la Etapa 5. */
  anticiposAdicionalesUsd?: number | null;
  prestamosUsd?: number | null;
  /** Otros conceptos a pagar (manual). */
  otrosUsd?: number | null;
  otrosConcepto?: string | null;
  /** Cl. SÉPTIMA: semanas adicionales ya pagadas al trabajador (p. ej. como adelanto). Se restan de las causadas. */
  septimaSemanasPagadas?: number | null;
  /** Cl. SÉPTIMA: cantidad de semanas adicionales indicada a mano por RRHH (reemplaza el cálculo). */
  septimaSemanasManual?: number | null;
  /** Cl. SÉPTIMA: monto total (USD) indicado a mano por RRHH (reemplaza el cálculo). */
  septimaManualUsd?: number | null;
  /**
   * Cl. SÉPTIMA: clase de patio (ayudante / clasificado) que fija el monto de cada semana adicional.
   * Si falta, se deduce del cargo con inferirClasePagoObra, igual que la nómina semanal.
   */
  clasePago?: ClasePagoObra | null;
  /** Cargo del trabajador (código y nombre), para deducir la clase si no viene clasePago. */
  cargoCodigo?: string | null;
  cargoNombre?: string | null;
};

/** Días calendario de una semana, solo para el conteo de semanas trabajadas (días ÷ 7). */
export const DIAS_POR_SEMANA_SEPTIMA = 7;
/** Cl. SÉPTIMA: una semana adicional por cada 4 semanas trabajadas. */
export const SEMANAS_POR_SEPTIMA = 4;

export type ConteoSeptima = {
  diasCalendario: number;
  semanasTrabajadas: number;
  semanasSeptima: number;
};

/**
 * Cl. SÉPTIMA — conteo por días calendario (criterio de Luis para la Etapa 5):
 * semanas trabajadas = días calendario de la relación (ingreso a egreso, ambos inclusive) ÷ 7,
 * sin contar la semana incompleta final; semanas adicionales = semanas trabajadas ÷ 4, sin contar
 * el ciclo incompleto. RRHH puede corregir la cantidad o el monto a mano.
 */
export function contarSeptima(diasCalendario: number): ConteoSeptima {
  const dias = Math.max(0, Math.floor(Number(diasCalendario) || 0));
  const semanasTrabajadas = Math.floor(dias / DIAS_POR_SEMANA_SEPTIMA);
  return { diasCalendario: dias, semanasTrabajadas, semanasSeptima: Math.floor(semanasTrabajadas / SEMANAS_POR_SEPTIMA) };
}

export type ResumenLiquidacionFinal = {
  motivo: MotivoEgreso;
  motivoEtiqueta: string;
  fechaEgreso: string;
  modalidad: ModalidadLiquidacion;
  diasPendientes: number;
  salarioPendienteUsd: number;
  beneficiosUsd: number;
  prestacionesBaseIndemnizacionUsd: number;
  indemnizacionUsd: number;
  indemnizacionAplica: boolean;
  indemnizacionNota: string;
  septimaSemanas: number;
  septimaUsd: number;
  septimaNota: string;
  /** Clase usada para el monto fijo de la Cl. SÉPTIMA. */
  septimaClase: ClasePagoObra;
  /** Monto fijo por semana adicional (USD): 90 ayudante / 115 clasificado. */
  septimaMontoSemanaUsd: number;
  anticiposUsd: number;
  prestamosUsd: number;
  otrosUsd: number;
  totalUsd: number;
  totalVes: number;
};

export type ResultadoLiquidacionFinal = {
  resultado: ResultadoLiquidacion;
  resumen: ResumenLiquidacionFinal;
};

function usdAVes(usd: number, tasa: number): number {
  if (!Number.isFinite(tasa) || tasa <= 0) return 0;
  return roundHalfUp2(usd * tasa);
}

function linea(codigo: string, concepto: string, usd: number, tasa: number, detalle?: string): LineaLiquidacion {
  const u = roundHalfUp2(usd);
  return { codigo, concepto, usd: u, ves: usdAVes(u, tasa), detalle };
}

/**
 * Prestaciones que sirven de base a la indemnización del art. 92 LOTTT
 * (monto igual al de las prestaciones sociales).
 * - convención / ley: las prestaciones elegidas (garantía o retroactivo) más sus intereses.
 * - paquete: el paquete completo (una semana por mes trabajado), así el paquete se paga doble.
 */
export function prestacionesBaseIndemnizacion(b: ResultadoLiquidacion): number {
  if (b.modalidad === 'ley' && b.desgloseLey) {
    return roundHalfUp2(b.desgloseLey.prestacionesUsd + b.desgloseLey.interesesUsd);
  }
  if (b.modalidad === 'convencion' && b.desgloseConvencion) {
    return roundHalfUp2(b.desgloseConvencion.prestacionesUsd + b.desgloseConvencion.interesesUsd);
  }
  return roundHalfUp2(Math.max(0, b.subtotalUsd));
}

export function calcularLiquidacionFinal(e: EntradaLiquidacionFinal): ResultadoLiquidacionFinal {
  const tasa = Number(e.tasaBcv) || 0;
  const b = e.beneficios;
  const sd = Math.max(0, Number(e.salarioDiarioUsd) || 0);
  const dias = Math.max(0, Number(e.diasPendientes) || 0);
  const salarioPendiente = roundHalfUp2(dias * sd);

  const lineas: LineaLiquidacion[] = [];
  const notas: string[] = [];

  lineas.push(
    linea(
      'SAL_PEND',
      `Salario pendiente: ${dias} día(s) × USD ${sd.toFixed(4)}`,
      salarioPendiente,
      tasa,
    ),
  );

  const etiquetaMod =
    b.modalidad === 'paquete'
      ? 'paquete (incluye prestaciones, utilidades, vacaciones y bono vacacional)'
      : b.modalidad === 'convencion'
        ? 'convención colectiva de la construcción'
        : 'LOTTT';
  for (const l of b.lineas) {
    if (l.codigo === 'ANTICIPOS') continue;
    lineas.push({ ...l, detalle: l.detalle ? `${l.detalle} · ${etiquetaMod}` : `Según ${etiquetaMod}` });
  }
  const beneficiosUsd = roundHalfUp2(b.subtotalUsd);

  // Cl. SÉPTIMA: semana adicional por cada 4 semanas trabajadas, pagada aparte en el finiquito.
  const conteo = contarSeptima(b.tiempo?.diasTotales ?? 0);
  const pagadas = Math.max(0, Math.floor(Number(e.septimaSemanasPagadas) || 0));
  const manualSemanas =
    e.septimaSemanasManual != null && Number.isFinite(Number(e.septimaSemanasManual))
      ? Math.max(0, Math.floor(Number(e.septimaSemanasManual)))
      : null;
  const manualUsd =
    e.septimaManualUsd != null && Number.isFinite(Number(e.septimaManualUsd)) ? Math.max(0, Number(e.septimaManualUsd)) : null;
  const causadas = manualSemanas ?? conteo.semanasSeptima;
  const semanasSeptima = manualSemanas != null ? manualSemanas : Math.max(0, causadas - pagadas);
  // Monto fijo por semana adicional (Luis, 23-12-2026): el mismo de la nómina semanal, USD 90 / 115.
  const claseSeptima: ClasePagoObra = e.clasePago ?? inferirClasePagoObra(e.cargoCodigo, e.cargoNombre);
  const semanaUsd = semanaAdicionalFijaUsd(claseSeptima);
  const septimaUsd = roundHalfUp2(manualUsd ?? semanasSeptima * semanaUsd);
  const conteoTxt =
    `${conteo.diasCalendario} día(s) calendario de la relación ÷ 7 = ${conteo.semanasTrabajadas} semana(s) trabajada(s); ` +
    `una semana adicional por cada 4 semanas trabajadas = ${conteo.semanasSeptima}`;
  let septimaNota: string;
  if (manualUsd != null) {
    septimaNota = `Monto de la Cl. SÉPTIMA indicado manualmente por RRHH. Cálculo automático: ${conteoTxt}.`;
  } else if (manualSemanas != null) {
    septimaNota = `Cantidad de semanas adicionales indicada manualmente por RRHH (${manualSemanas}). Cálculo automático: ${conteoTxt}.`;
  } else {
    septimaNota = conteoTxt + (pagadas > 0 ? `; ya pagadas: ${pagadas}; pendientes: ${semanasSeptima}` : '') + '.';
  }
  septimaNota +=
    ' Conteo por días calendario (ingreso a egreso, ambos inclusive); la semana y el ciclo de 4 incompletos no cuentan.';
  septimaNota += ' Monto fijo por semana adicional: USD ' + semanaUsd.toFixed(2) + ' (' + claseSeptima + '), igual que la nómina semanal.';
  if (b.modalidad === 'paquete') septimaNota += ' No está incluida en el paquete: se paga aparte en el finiquito.';
  lineas.push(
    linea(
      'SEPTIMA',
      manualUsd != null
        ? 'Semana(s) adicional(es) Cl. SÉPTIMA (monto manual)'
        : `Semana(s) adicional(es) Cl. SÉPTIMA: ${semanasSeptima} × USD ${semanaUsd.toFixed(2)} (${claseSeptima}, monto fijo)`,
      septimaUsd,
      tasa,
      septimaNota,
    ),
  );

  // Indemnización art. 92 LOTTT
  const base = prestacionesBaseIndemnizacion(b);
  const esInjustificado = e.motivo === 'despido_injustificado';
  const paqueteBloquea = b.modalidad === 'paquete' && e.indemnizacionArt92EnPaquete === false;
  let indemnizacion = 0;
  let aplica = false;
  let nota = '';
  if (!esInjustificado) {
    nota = `No aplica: el motivo es «${etiquetaMotivoEgreso(e.motivo)}». La indemnización del art. 92 LOTTT solo procede en despido injustificado.`;
  } else if (paqueteBloquea) {
    nota =
      'Despido injustificado con liquidación por paquete: la indemnización del art. 92 LOTTT está apagada en los parámetros legales.';
  } else {
    aplica = true;
    indemnizacion =
      e.indemnizacionManualUsd != null && Number.isFinite(Number(e.indemnizacionManualUsd))
        ? Math.max(0, Number(e.indemnizacionManualUsd))
        : base;
    if (e.indemnizacionManualUsd != null) {
      nota = 'Indemnización art. 92 LOTTT indicada manualmente por RRHH.';
    } else if (b.modalidad === 'paquete') {
      nota = `Despido injustificado con liquidación por paquete: la indemnización del art. 92 LOTTT equivale al paquete (USD ${base.toFixed(2)}), por lo que el paquete se paga doble.`;
    } else {
      nota = `Indemnización art. 92 LOTTT: monto igual al de las prestaciones sociales (USD ${base.toFixed(2)}).`;
    }
  }
  indemnizacion = roundHalfUp2(indemnizacion);
  lineas.push(
    linea(
      aplica ? 'INDEM_92' : 'INDEM_92_NO',
      aplica
        ? b.modalidad === 'paquete'
          ? 'Indemnización por despido injustificado (art. 92 LOTTT): igual al paquete — paquete pagado doble'
          : 'Indemnización por despido injustificado (art. 92 LOTTT)'
        : 'Indemnización art. 92 LOTTT: no aplica',
      aplica ? indemnizacion : 0,
      tasa,
      nota,
    ),
  );

  const otros = roundHalfUp2(Number(e.otrosUsd) || 0);
  if (otros !== 0) {
    lineas.push(linea('OTROS', e.otrosConcepto?.trim() || 'Otros conceptos', otros, tasa));
  }

  const subtotal = roundHalfUp2(lineas.reduce((a, l) => a + l.usd, 0));

  const anticiposEtapa5 = roundHalfUp2(Math.max(0, b.deduccionesUsd));
  const anticiposAdic = roundHalfUp2(Math.max(0, Number(e.anticiposAdicionalesUsd) || 0));
  const anticipos = roundHalfUp2(anticiposEtapa5 + anticiposAdic);
  const prestamos = roundHalfUp2(Math.max(0, Number(e.prestamosUsd) || 0));
  let disponible = Math.max(0, subtotal);
  let deducciones = 0;
  if (anticipos > 0) {
    const d = Math.min(anticipos, disponible);
    disponible -= d;
    deducciones += d;
    lineas.push(linea('ANTICIPOS', 'Menos: anticipos / adelantos ya pagados', -d, tasa));
    if (d < anticipos) notas.push(`Anticipos por USD ${anticipos.toFixed(2)}: solo se descuentan USD ${d.toFixed(2)} (el total no puede ser negativo).`);
  }
  if (prestamos > 0) {
    const d = Math.min(prestamos, disponible);
    disponible -= d;
    deducciones += d;
    lineas.push(linea('PRESTAMOS', 'Menos: préstamos pendientes', -d, tasa));
    if (d < prestamos) notas.push(`Préstamos por USD ${prestamos.toFixed(2)}: solo se descuentan USD ${d.toFixed(2)}.`);
  }

  const totalUsd = roundHalfUp2(subtotal - deducciones);
  const totalVes = usdAVes(totalUsd, tasa);

  notas.push(...b.notas);
  if (e.comparacion?.paquete && e.comparacion.convencion) {
    notas.push(
      `Comparación de beneficios (Etapa 5): paquete USD ${e.comparacion.paquete.totalUsd.toFixed(2)} · convención USD ${e.comparacion.convencion.totalUsd.toFixed(2)}. Se aplica la forma de cobro de la ficha: ${etiquetaMod}.`,
    );
  }
  notas.push(`Motivo del egreso: ${etiquetaMotivoEgreso(e.motivo)}. Fecha de egreso: ${e.fechaEgreso}.`);

  const resultado: ResultadoLiquidacion = {
    ...b,
    lineas,
    subtotalUsd: subtotal,
    deduccionesUsd: roundHalfUp2(deducciones),
    totalUsd,
    totalVes,
    leyenda:
      'Liquidación final de la relación de trabajo: salario pendiente, ' +
      (b.modalidad === 'paquete'
        ? 'liquidación por paquete'
        : b.modalidad === 'convencion'
          ? 'beneficios según la Convención Colectiva de la Construcción'
          : 'prestaciones sociales y demás beneficios según la LOTTT') +
      ', las semanas adicionales de la Cl. SÉPTIMA, la indemnización cuando corresponda y la deducción de anticipos y préstamos. El trabajador declara haber recibido el pago que aquí se detalla, salvo observación registrada en su enlace personal.',
    notas,
  };

  return {
    resultado,
    resumen: {
      motivo: e.motivo,
      motivoEtiqueta: etiquetaMotivoEgreso(e.motivo),
      fechaEgreso: e.fechaEgreso,
      modalidad: b.modalidad,
      diasPendientes: dias,
      salarioPendienteUsd: salarioPendiente,
      beneficiosUsd,
      prestacionesBaseIndemnizacionUsd: base,
      indemnizacionUsd: aplica ? indemnizacion : 0,
      indemnizacionAplica: aplica,
      indemnizacionNota: nota,
      septimaSemanas: semanasSeptima,
      septimaUsd,
      septimaNota,
      septimaClase: claseSeptima,
      septimaMontoSemanaUsd: semanaUsd,
      anticiposUsd: anticipos,
      prestamosUsd: prestamos,
      otrosUsd: otros,
      totalUsd,
      totalVes,
    },
  };
}

