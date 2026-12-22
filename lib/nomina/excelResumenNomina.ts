import * as XLSX from 'xlsx';
import { filasExcelResumen, type ResumenNominaPeriodo } from '@/lib/nomina/resumenNominaPeriodo';

export type FilaExcelRecibo = {
  trabajador: string;
  cedula: string;
  oficio: string;
  dias: number;
  asignacionesUsd: number;
  deduccionesUsd: number;
  netoUsd: number;
  netoVes: number;
  estado: string;
};

export function bufferExcelNominaPeriodo(opts: {
  resumen: ResumenNominaPeriodo;
  filas: FilaExcelRecibo[];
  obra: string;
  semanaInicio: string;
  semanaFin: string;
}): Buffer {
  const wb = XLSX.utils.book_new();
  const resumenAoA = [
    ['Resumen de nómina', opts.obra],
    ['Semana', `${opts.semanaInicio} — ${opts.semanaFin}`],
    [],
    ['Concepto', 'Valor'],
    ...filasExcelResumen(opts.resumen),
  ];
  const wsR = XLSX.utils.aoa_to_sheet(resumenAoA);
  XLSX.utils.book_append_sheet(wb, wsR, 'Resumen');

  const det = [
    ['Trabajador', 'Cédula', 'Oficio', 'Días', 'Asignaciones USD', 'Deducciones USD', 'Neto USD', 'Neto Bs', 'Estado recibo'],
    ...opts.filas.map((f) => [
      f.trabajador,
      f.cedula,
      f.oficio,
      f.dias,
      f.asignacionesUsd,
      f.deduccionesUsd,
      f.netoUsd,
      f.netoVes,
      f.estado,
    ]),
  ];
  const wsD = XLSX.utils.aoa_to_sheet(det);
  XLSX.utils.book_append_sheet(wb, wsD, 'Trabajadores');
  return Buffer.from(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as ArrayBuffer);
}
