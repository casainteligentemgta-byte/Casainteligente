import { roundHalfUp2 } from '@/lib/nomina/redondeoBcv';
import type { ResultadoNominaCompleta } from '@/lib/nomina/calcularNominaCompleta';

export type ResumenNominaPeriodo = {
  trabajadores: number;
  asignacionesSalarialesUsd: number;
  asignacionesSalarialesVes: number;
  asignacionesNoSalarialesUsd: number;
  asignacionesNoSalarialesVes: number;
  asignacionesUsd: number;
  asignacionesVes: number;
  deduccionesUsd: number;
  deduccionesVes: number;
  ivssTrabajadorUsd: number;
  rpeTrabajadorUsd: number;
  faovTrabajadorUsd: number;
  adelantosUsd: number;
  aportesPatronalesUsd: number;
  aportesPatronalesVes: number;
  ivssPatronalUsd: number;
  rpePatronalUsd: number;
  faovPatronalUsd: number;
  incesPatronalUsd: number;
  pensionesPatronalUsd: number;
  lopcymatPatronalUsd: number;
  netoUsd: number;
  netoVes: number;
  tasaBcvPago: number;
  tasaBcvFecha: string | null;
};

export function resumirNominaPeriodo(
  items: ResultadoNominaCompleta[],
  meta?: { tasaBcvPago?: number; tasaBcvFecha?: string | null },
): ResumenNominaPeriodo {
  const sum = (pick: (c: ResultadoNominaCompleta) => number) =>
    roundHalfUp2(items.reduce((a, c) => a + (Number(pick(c)) || 0), 0));
  const tasa = meta?.tasaBcvPago ?? items[0]?.tasaBcvPago ?? 0;
  return {
    trabajadores: items.length,
    asignacionesSalarialesUsd: sum((c) => c.asignacionesSalarialesUsd),
    asignacionesSalarialesVes: sum((c) => c.asignacionesSalarialesVes),
    asignacionesNoSalarialesUsd: sum((c) => c.asignacionesNoSalarialesUsd),
    asignacionesNoSalarialesVes: sum((c) => c.asignacionesNoSalarialesVes),
    asignacionesUsd: sum((c) => c.brutoUsd),
    asignacionesVes: sum((c) => c.brutoVes),
    deduccionesUsd: sum((c) => c.deducciones.totalTrabajadorUsd),
    deduccionesVes: sum((c) => c.deducciones.totalTrabajadorVes),
    ivssTrabajadorUsd: sum((c) => c.deducciones.ivssUsd),
    rpeTrabajadorUsd: sum((c) => c.deducciones.rpeUsd),
    faovTrabajadorUsd: sum((c) => c.deducciones.faovUsd),
    adelantosUsd: sum((c) => c.deducciones.adelantosUsd),
    aportesPatronalesUsd: sum((c) => c.deducciones.aportesPatronales.totalUsd),
    aportesPatronalesVes: sum((c) => c.deducciones.aportesPatronales.totalVes),
    ivssPatronalUsd: sum((c) => c.deducciones.aportesPatronales.ivssUsd),
    rpePatronalUsd: sum((c) => c.deducciones.aportesPatronales.rpeUsd),
    faovPatronalUsd: sum((c) => c.deducciones.aportesPatronales.faovUsd),
    incesPatronalUsd: sum((c) => c.deducciones.aportesPatronales.incesUsd),
    pensionesPatronalUsd: sum((c) => c.deducciones.aportesPatronales.pensionesUsd ?? 0),
    lopcymatPatronalUsd: sum((c) => c.deducciones.aportesPatronales.lopcymatUsd ?? 0),
    netoUsd: sum((c) => c.netoUsd),
    netoVes: sum((c) => c.netoVes),
    tasaBcvPago: tasa,
    tasaBcvFecha: meta?.tasaBcvFecha ?? items[0]?.tasaBcvFecha ?? null,
  };
}

export function filasExcelResumen(r: ResumenNominaPeriodo): Array<[string, number | string]> {
  return [
    ['Trabajadores', r.trabajadores],
    ['Asignaciones salariales USD', r.asignacionesSalarialesUsd],
    ['Asignaciones salariales Bs', r.asignacionesSalarialesVes],
    ['Asignaciones no salariales USD (cesta + complemento)', r.asignacionesNoSalarialesUsd],
    ['Asignaciones no salariales Bs', r.asignacionesNoSalarialesVes],
    ['Total asignaciones USD', r.asignacionesUsd],
    ['Total asignaciones Bs', r.asignacionesVes],
    ['IVSS trabajador USD', r.ivssTrabajadorUsd],
    ['RPE trabajador USD', r.rpeTrabajadorUsd],
    ['FAOV trabajador USD', r.faovTrabajadorUsd],
    ['Adelantos USD', r.adelantosUsd],
    ['Total deducciones USD', r.deduccionesUsd],
    ['Total deducciones Bs', r.deduccionesVes],
    ['IVSS patronal USD', r.ivssPatronalUsd],
    ['RPE patronal USD', r.rpePatronalUsd],
    ['FAOV patronal USD', r.faovPatronalUsd],
    ['INCES patronal USD', r.incesPatronalUsd],
    ['Contribución pensiones 9% patronal USD', r.pensionesPatronalUsd],
    ['LOPCYMAT patronal USD', r.lopcymatPatronalUsd],
    ['Total aportes patronales USD', r.aportesPatronalesUsd],
    ['Total aportes patronales Bs', r.aportesPatronalesVes],
    ['Neto a pagar USD', r.netoUsd],
    ['Neto a pagar Bs', r.netoVes],
    ['Tasa BCV (Bs/USD)', r.tasaBcvPago],
    ['Fecha tasa BCV', r.tasaBcvFecha ?? ''],
  ];
}
