import {
  type ComparacionLiquidacion,
  type LineaLiquidacion,
  type ModalidadLiquidacion,
  type ResultadoLiquidacion,
} from '@/lib/nomina/liquidacionEtapa5';
import { roundHalfUp2 } from '@/lib/nomina/redondeoBcv';

/**
 * Etapa 6 · Liquidación final (finiquito) al terminar la relación laboral.
 *
 *   salario pendiente (días pendientes × salario diario)
 * + beneficios según la modalidad de la ficha (Etapa 5: paquete, convención o ley)
 * + indemnización art. 92 LOTTT si el despido es injustificado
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
  /** Indemnización art. 92: por defecto igual a las prestaciones que corresponden. */
  indemnizacionArt92EnPaquete?: boolean;
  /** Monto manual de la indemnización (USD), si RRHH lo ajusta. */
  indemnizacionManualUsd?: number | null;
  /** Anticipos / préstamos adicionales a los ya descontados en la Etapa 5. */
  anticiposAdicionalesUsd?: number | null;
  prestamosUsd?: number | null;
  /** Otros conceptos a pagar (manual). */
  otrosUsd?: number | null;
  otrosConcepto?: string | null;
};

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
 * - paquete: el paquete completo, porque incluye las prestaciones (solo si está configurado).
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

  // Indemnización art. 92 LOTTT
  const base = prestacionesBaseIndemnizacion(b);
  const esInjustificado = e.motivo === 'despido_injustificado';
  const paqueteBloquea = b.modalidad === 'paquete' && !e.indemnizacionArt92EnPaquete;
  let indemnizacion = 0;
  let aplica = false;
  let nota = '';
  if (!esInjustificado) {
    nota = `No aplica: el motivo es «${etiquetaMotivoEgreso(e.motivo)}». La indemnización del art. 92 LOTTT solo procede en despido injustificado.`;
  } else if (paqueteBloquea) {
    nota =
      'Despido injustificado con liquidación por paquete: la indemnización del art. 92 LOTTT no se incluye porque el paquete es todo incluido (configurable en parámetros legales). Criterio legal pendiente de confirmar.';
  } else {
    aplica = true;
    indemnizacion =
      e.indemnizacionManualUsd != null && Number.isFinite(Number(e.indemnizacionManualUsd))
        ? Math.max(0, Number(e.indemnizacionManualUsd))
        : base;
    nota =
      e.indemnizacionManualUsd != null
        ? 'Indemnización art. 92 LOTTT indicada manualmente por RRHH.'
        : `Indemnización art. 92 LOTTT: monto igual al de las prestaciones sociales (USD ${base.toFixed(2)}).`;
    if (b.modalidad === 'paquete') {
      notas.push('Indemnización art. 92 incluida en el paquete por configuración legal.');
    }
  }
  indemnizacion = roundHalfUp2(indemnizacion);
  lineas.push(
    linea(
      aplica ? 'INDEM_92' : 'INDEM_92_NO',
      aplica
        ? 'Indemnización por despido injustificado (art. 92 LOTTT)'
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
      ', indemnización cuando corresponda y deducción de anticipos y préstamos. El trabajador declara haber recibido el pago que aquí se detalla, salvo observación registrada en su enlace personal.',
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
      anticiposUsd: anticipos,
      prestamosUsd: prestamos,
      otrosUsd: otros,
      totalUsd,
      totalVes,
    },
  };
}

