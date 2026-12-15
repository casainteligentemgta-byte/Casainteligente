import { createElement } from 'react';
import { pdf } from '@react-pdf/renderer';
import { ContratoObraDeterminadaPdf } from '@/lib/contratos-obra/ContratoObraDeterminadaPdf';
import { textoContratoLleno, varsPlantillaContrato } from '@/lib/contratos-obra/plantillas';
import type {
  DatosEmpresaContrato,
  DatosObraContrato,
  DatosTrabajadorContrato,
  FirmasContratoPdf,
} from '@/lib/contratos-obra/tipos';

export async function bufferPdfContratoObra(opts: {
  empresa: DatosEmpresaContrato;
  obra: DatosObraContrato;
  trabajador: DatosTrabajadorContrato;
  correlativo?: number | null;
  fechaFirmaIso?: string | null;
  firmas?: FirmasContratoPdf | null;
}): Promise<Buffer> {
  const texto = textoContratoLleno(opts);
  const vars = varsPlantillaContrato(opts);
  const node = createElement(ContratoObraDeterminadaPdf, {
    texto,
    trabajadorNombre: vars.TRAB_NOMBRE,
    trabajadorCedulaFmt: vars.TRAB_CEDULA_FMT,
    representanteNombre: vars.REP_NOMBRE,
    representanteCedulaFmt: vars.REP_CEDULA_FMT,
    firmas: opts.firmas ?? { notaHuellaFisica: true },
  });
  const blob = await pdf(node as Parameters<typeof pdf>[0]).toBlob();
  return Buffer.from(await blob.arrayBuffer());
}
