import { createElement } from 'react';
import {
  filasExcelMediciones,
  filasExcelObra,
  filasExcelPartidas,
  nombreArchivoValuacion,
  resumenValuacion,
  type ValuacionExportInput,
} from '@/lib/control-obra/exportarValuacion';
import { abrirValuacionVentana } from '@/lib/control-obra/valuacionPrintHtml';

function dispararDescarga(blob: Blob, filename: string) {
  const href = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = href;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 2_000);
}

export async function descargarValuacionExcel(input: ValuacionExportInput): Promise<void> {
  const XLSX = await import('xlsx');
  const generadoAt = input.generadoAt ?? new Date().toLocaleString('es-VE');
  const resumen = resumenValuacion(input);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filasExcelObra(input.obra, resumen, generadoAt)), 'Obra');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filasExcelPartidas(input.partidas)), 'Partidas');
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(filasExcelMediciones(input.partidas, input.mediciones)),
    'Mediciones',
  );
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet([
      { Concepto: 'Bruto', USD: resumen.brutoMediciones },
      { Concepto: `Retención (${resumen.retencionPct}%)`, USD: resumen.retencionUsd },
      { Concepto: `Anticipo (${resumen.anticipoPct}%)`, USD: resumen.anticipoUsd },
      { Concepto: 'Neto', USD: resumen.netoUsd },
    ]),
    'Deducciones',
  );
  const bytes = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  dispararDescarga(
    new Blob([bytes], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    nombreArchivoValuacion(input.obra.nombre, 'xlsx'),
  );
}

export async function descargarValuacionPdf(input: ValuacionExportInput): Promise<void> {
  const [{ pdf }, { ValuacionPdfDocument }] = await Promise.all([
    import('@react-pdf/renderer'),
    import('@/lib/control-obra/ValuacionPdf'),
  ]);
  const generadoAt = input.generadoAt ?? new Date().toLocaleString('es-VE');
  const node = createElement(ValuacionPdfDocument, { ...input, generadoAt });
  const blob = await pdf(node as Parameters<typeof pdf>[0]).toBlob();
  dispararDescarga(blob, nombreArchivoValuacion(input.obra.nombre, 'pdf'));
}

export function imprimirValuacion(
  input: ValuacionExportInput,
  shareUrl?: string,
): void {
  const generadoAt = input.generadoAt ?? new Date().toLocaleString('es-VE');
  abrirValuacionVentana({
    ...input,
    generadoAt,
    autoPrint: true,
    share: shareUrl
      ? {
          titulo: `Valuación · ${input.obra.nombre}`,
          resumen: input.obra.es_muestra ? 'Muestra sin costo' : 'Avance de obra',
          url: shareUrl,
        }
      : null,
  });
}
