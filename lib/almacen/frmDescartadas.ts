import type { ExtractedCanalHeader } from '@/lib/contabilidad/extractedCanal';

/** «No corresponde»: recepciones de campo descartadas por el usuario para una factura. */

/** IDs de recepciones que el usuario marcó «No corresponde» en esta factura. */
export function frmDescartadasDeExtracted(
  extracted: Pick<ExtractedCanalHeader, 'frm_descartadas'> | null | undefined,
): string[] {
  const raw = extracted?.frm_descartadas;
  if (!Array.isArray(raw)) return [];
  return Array.from(new Set(raw.map((x) => String(x ?? '').trim()).filter(Boolean)));
}

export function filtrarFrmNoDescartadas<T extends { id: string }>(
  recepciones: T[],
  extracted: Pick<ExtractedCanalHeader, 'frm_descartadas'> | null | undefined,
): T[] {
  const descartadas = new Set(frmDescartadasDeExtracted(extracted));
  return recepciones.filter((r) => !descartadas.has(r.id));
}

export function conFrmDescartada(
  extracted: ExtractedCanalHeader,
  recepcionId: string,
  descartar: boolean,
): ExtractedCanalHeader {
  const actuales = new Set(frmDescartadasDeExtracted(extracted));
  if (descartar) actuales.add(recepcionId.trim());
  else actuales.delete(recepcionId.trim());
  return { ...extracted, frm_descartadas: Array.from(actuales) };
}
