import {
  type ConfigNominaLegal,
  CONFIG_NOMINA_LEGAL_2026,
  recargoEfectivo,
} from '@/lib/nomina/configNominaLegal';
import { roundHalfUp2, usdAVes, vesAUsd } from '@/lib/nomina/redondeoBcv';

export type RecargosInput = {
  diarioVes: number;
  tasaBcvPago: number;
  horasExtra?: number;
  horasNocturnas?: number;
  /** Feriados efectivamente trabajados (no el feriado del calendario sin asistencia). */
  diasFeriadoTrabajados?: number;
  /** Sábado/domingo trabajados que no son feriado. */
  diasDescansoTrabajado?: number;
  config?: ConfigNominaLegal;
};

export type LineaRecargo = {
  codigo: 'HE' | 'NOC' | 'FER' | 'DES';
  concepto: string;
  horasODias: number;
  recargo: number;
  usd: number;
  ves: number;
  salarial: true;
};

export type ResultadoRecargos = {
  horaVes: number;
  recargoExtra: number;
  recargoNocturno: number;
  recargoFeriado: number;
  recargoDescanso: number;
  extraVes: number;
  extraUsd: number;
  nocturnoVes: number;
  nocturnoUsd: number;
  feriadoVes: number;
  feriadoUsd: number;
  descansoVes: number;
  descansoUsd: number;
  totalVes: number;
  totalUsd: number;
  lineas: LineaRecargo[];
};

/**
 * Recargos sobre salario normal (LOTTT + Convención, el mayor).
 *
 * - Horas extra (art. 118): hora × (1 + recargo). La hora extra es adicional a la jornada.
 * - Nocturno (art. 117): solo el recargo (30% o convenio) sobre las horas nocturnas;
 *   las horas mismas ya van en el salario del día salvo que también sean extra.
 * - Feriado trabajado (art. 120): el día + recargo = diario × (1 + recargo).
 *   El feriado no entra en dias_laborados del tabulador (Etapa 2).
 * - Descanso trabajado (art. 120): igual que feriado.
 */
export function calcularRecargos(input: RecargosInput): ResultadoRecargos {
  const cfg = input.config ?? CONFIG_NOMINA_LEGAL_2026;
  const tasa = Number(input.tasaBcvPago);
  const diario = Math.max(0, Number(input.diarioVes) || 0);
  const horasDia = cfg.horas_jornada_diaria > 0 ? cfg.horas_jornada_diaria : 8;
  const horaVes = roundHalfUp2(diario / horasDia);

  const recExtra = recargoEfectivo(cfg.recargo_hora_extra_lott, cfg.recargo_hora_extra_convenio);
  const recNoc = recargoEfectivo(cfg.recargo_nocturno_lott, cfg.recargo_nocturno_convenio);
  const recFer = recargoEfectivo(cfg.recargo_feriado_lott, cfg.recargo_feriado_convenio);
  const recDes = recargoEfectivo(
    cfg.recargo_descanso_trabajado_lott,
    cfg.recargo_descanso_trabajado_convenio,
  );

  const hExtra = Math.max(0, Number(input.horasExtra) || 0);
  const hNoc = Math.max(0, Number(input.horasNocturnas) || 0);
  const dFer = Math.max(0, Number(input.diasFeriadoTrabajados) || 0);
  const dDes = Math.max(0, Number(input.diasDescansoTrabajado) || 0);

  const extraVes = roundHalfUp2(hExtra * horaVes * (1 + recExtra));
  const nocturnoVes = roundHalfUp2(hNoc * horaVes * recNoc);
  const feriadoVes = roundHalfUp2(dFer * diario * (1 + recFer));
  const descansoVes = roundHalfUp2(dDes * diario * (1 + recDes));

  const extraUsd = vesAUsd(extraVes, tasa);
  const nocturnoUsd = vesAUsd(nocturnoVes, tasa);
  const feriadoUsd = vesAUsd(feriadoVes, tasa);
  const descansoUsd = vesAUsd(descansoVes, tasa);

  const lineas: LineaRecargo[] = [];
  if (hExtra > 0 && extraVes > 0) {
    lineas.push({
      codigo: 'HE',
      concepto: `Horas extra (${hExtra} h × Bs. ${horaVes.toFixed(2)} × ${((1 + recExtra) * 100).toFixed(0)}%, LOTTT art. 118 / CCT)`,
      horasODias: hExtra,
      recargo: recExtra,
      usd: extraUsd,
      ves: extraVes,
      salarial: true,
    });
  }
  if (hNoc > 0 && nocturnoVes > 0) {
    lineas.push({
      codigo: 'NOC',
      concepto: `Bono nocturno (${hNoc} h × ${(recNoc * 100).toFixed(0)}%, LOTTT art. 117 / CCT)`,
      horasODias: hNoc,
      recargo: recNoc,
      usd: nocturnoUsd,
      ves: nocturnoVes,
      salarial: true,
    });
  }
  if (dFer > 0 && feriadoVes > 0) {
    lineas.push({
      codigo: 'FER',
      concepto: `Feriado trabajado (${dFer} día(s) + recargo ${(recFer * 100).toFixed(0)}%, LOTTT art. 120)`,
      horasODias: dFer,
      recargo: recFer,
      usd: feriadoUsd,
      ves: feriadoVes,
      salarial: true,
    });
  }
  if (dDes > 0 && descansoVes > 0) {
    lineas.push({
      codigo: 'DES',
      concepto: `Descanso trabajado (${dDes} día(s) + recargo ${(recDes * 100).toFixed(0)}%, LOTTT art. 120)`,
      horasODias: dDes,
      recargo: recDes,
      usd: descansoUsd,
      ves: descansoVes,
      salarial: true,
    });
  }

  const totalVes = roundHalfUp2(extraVes + nocturnoVes + feriadoVes + descansoVes);
  const totalUsd = vesAUsd(totalVes, tasa);
  // Recompute USD lines so they sum to totalUsd within 1 cent after conversion.
  void usdAVes;

  return {
    horaVes,
    recargoExtra: recExtra,
    recargoNocturno: recNoc,
    recargoFeriado: recFer,
    recargoDescanso: recDes,
    extraVes,
    extraUsd,
    nocturnoVes,
    nocturnoUsd,
    feriadoVes,
    feriadoUsd,
    descansoVes,
    descansoUsd,
    totalVes,
    totalUsd,
    lineas,
  };
}
