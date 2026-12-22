import { createElement } from 'react';
import { pdf } from '@react-pdf/renderer';
import { ReciboNominaObraPdf, type MetaReciboNomina } from '@/lib/nomina/ReciboNominaObraPdf';
import type { ResultadoSemanaObra } from '@/lib/nomina/calcularSemanaObra';

export async function bufferPdfReciboNomina(
  meta: MetaReciboNomina,
  calc: ResultadoSemanaObra,
): Promise<Buffer> {
  const node = createElement(ReciboNominaObraPdf, { meta, calc });
  const blob = await pdf(node as Parameters<typeof pdf>[0]).toBlob();
  return Buffer.from(await blob.arrayBuffer());
}
