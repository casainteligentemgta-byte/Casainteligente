import {
  calcularSemanaObra,
  type CalcularSemanaObraInput,
  type LineaRecibo,
  type ResultadoSemanaObra,
} from '@/lib/nomina/calcularSemanaObra';
import {
  calcularDeducciones,
  type ContextoPatronal,
  type ResultadoDeducciones,
} from '@/lib/nomina/calcularDeducciones';
import { calcularRecargos, type ResultadoRecargos } from '@/lib/nomina/calcularRecargos';
import { type ConfigNominaLegal, CONFIG_NOMINA_LEGAL_2026 } from '@/lib/nomina/configNominaLegal';
import { roundHalfUp2 } from '@/lib/nomina/redondeoBcv';

export type AsistenciaNominaInput = {
  horasExtra?: number;
  horasNocturnas?: number;
  diasFeriadoTrabajados?: number;
  diasDescansoTrabajado?: number;
  adelantosVes?: number;
};

export type ResultadoNominaCompleta = ResultadoSemanaObra & {
  recargos: ResultadoRecargos;
  deducciones: ResultadoDeducciones;
  asignacionesSalarialesVes: number;
  asignacionesSalarialesUsd: number;
  asignacionesNoSalarialesVes: number;
  asignacionesNoSalarialesUsd: number;
  brutoUsd: number;
  brutoVes: number;
  netoUsd: number;
  netoVes: number;
  configLegal: ConfigNominaLegal;
  tasaBcvFecha?: string | null;
};

export type CalcularNominaCompletaInput = CalcularSemanaObraInput &
  AsistenciaNominaInput & {
    configLegal?: ConfigNominaLegal;
    tasaBcvFecha?: string | null;
    /** Semanas (lunes) del período; nómina semanal = 1. */
    semanasPeriodo?: number;
    contextoPatronal?: ContextoPatronal;
    /** ISLR: porcentaje de retención del trabajador (AR-I). */
    islrPorcentaje?: number | null;
  };

/**
 * Semana de obra + recargos de asistencia + deducciones legales + neto.
 * Cestaticket y complemento no entran a la base de IVSS/RPE/FAOV,
 * pero sí a la base de la contribución especial de pensiones (9% patronal).
 */
export function calcularNominaCompleta(input: CalcularNominaCompletaInput): ResultadoNominaCompleta {
  const cfg = input.configLegal ?? CONFIG_NOMINA_LEGAL_2026;
  const cestaPolitica = (cfg as { cestaticket_obrero_mensual_ves?: number | null }).cestaticket_obrero_mensual_ves;
  const semanal = calcularSemanaObra(
    input.cestaMensualVes == null && cestaPolitica != null ? { ...input, cestaMensualVes: cestaPolitica } : input,
  );
  const recargos = calcularRecargos({
    diarioVes: semanal.oficio.diarioVes,
    tasaBcvPago: input.tasaBcvPago,
    horasExtra: input.horasExtra,
    horasNocturnas: input.horasNocturnas,
    diasFeriadoTrabajados: input.diasFeriadoTrabajados,
    diasDescansoTrabajado: input.diasDescansoTrabajado,
    config: cfg,
  });

  const salarioNormalVes = roundHalfUp2(semanal.salarioBasicoVes + recargos.totalVes);
  const noSalarialesVes = roundHalfUp2(semanal.cestaVesDelDia + semanal.complementoVes);
  const deducciones = calcularDeducciones({
    salarioNormalVes,
    tasaBcvPago: input.tasaBcvPago,
    adelantosVes: input.adelantosVes,
    config: cfg,
    semanasPeriodo: input.semanasPeriodo ?? 1,
    // Obrero de la construcción: alícuotas de la convención colectiva.
    regimen: 'convencion',
    bonosNoSalarialesVes: noSalarialesVes,
    contextoPatronal: input.contextoPatronal,
    islrPorcentaje: input.islrPorcentaje,
  });

  const asignacionesSalarialesVes = salarioNormalVes;
  const asignacionesSalarialesUsd = roundHalfUp2(semanal.salarioBasicoUsd + recargos.totalUsd);
  const asignacionesNoSalarialesVes = roundHalfUp2(semanal.cestaVesDelDia + semanal.complementoVes);
  const asignacionesNoSalarialesUsd = roundHalfUp2(semanal.cestaUsdAnclada + semanal.complementoUsd);

  const brutoVes = roundHalfUp2(asignacionesSalarialesVes + asignacionesNoSalarialesVes);
  const brutoUsd = roundHalfUp2(asignacionesSalarialesUsd + asignacionesNoSalarialesUsd);
  const netoVes = roundHalfUp2(brutoVes - deducciones.totalTrabajadorVes);
  const netoUsd = roundHalfUp2(brutoUsd - deducciones.totalTrabajadorUsd);

  const lineasLegal: LineaRecibo[] = [
    ...semanal.lineasLegal.filter((l) => l.codigo !== 'SOBRE'),
    ...recargos.lineas.map((l) => ({
      codigo: l.codigo,
      concepto: l.concepto,
      usd: l.usd,
      ves: l.ves,
      salarial: true,
    })),
    ...deducciones.lineas.map((l) => ({
      codigo: l.codigo,
      concepto: `Deducción: ${l.concepto}`,
      usd: -l.usd,
      ves: -l.ves,
      salarial: false,
    })),
  ];

  const lineasPatio: LineaRecibo[] = [
    {
      codigo: 'NETO',
      concepto: 'Neto a pagar (asignaciones − deducciones legales)',
      usd: netoUsd,
      ves: netoVes,
      salarial: false,
    },
  ];

  return {
    ...semanal,
    lineasLegal,
    lineasPatio,
    totalUsd: netoUsd,
    totalVes: netoVes,
    recargos,
    deducciones,
    asignacionesSalarialesVes,
    asignacionesSalarialesUsd,
    asignacionesNoSalarialesVes,
    asignacionesNoSalarialesUsd,
    brutoUsd,
    brutoVes,
    netoUsd,
    netoVes,
    configLegal: cfg,
    tasaBcvFecha: input.tasaBcvFecha ?? null,
  };
}

export function totalesReciboIgualNomina(calc: ResultadoNominaCompleta): {
  ok: boolean;
  asignacionesUsd: number;
  deduccionesUsd: number;
  netoUsd: number;
} {
  const asignacionesUsd = roundHalfUp2(
    calc.asignacionesSalarialesUsd + calc.asignacionesNoSalarialesUsd,
  );
  const deduccionesUsd = calc.deducciones.totalTrabajadorUsd;
  const netoUsd = roundHalfUp2(asignacionesUsd - deduccionesUsd);
  return {
    ok: Math.abs(netoUsd - calc.netoUsd) < 0.015 && Math.abs(asignacionesUsd - calc.brutoUsd) < 0.015,
    asignacionesUsd,
    deduccionesUsd,
    netoUsd,
  };
}
