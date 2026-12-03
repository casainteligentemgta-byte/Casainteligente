import { normalizarTextoMaterial } from '@/lib/almacen/normalizarTextoMaterial';

/**
 * Compara las líneas de una factura con las de una nota de entrega / emergencia pendiente.
 * Sirve para que la alerta naranja de conciliación diga si de verdad es la misma mercancía
 * (antes solo comparaba proveedor y obra).
 */

export type LineaComparable = {
  descripcion: string;
  cantidad?: number | null;
};

export type CoincidenciaMaterial = {
  factura: string;
  recepcion: string;
  cantidadFactura: number | null;
  cantidadRecepcion: number | null;
  /** 0–1: proporción de palabras compartidas sobre la línea más corta. */
  similitud: number;
};

export type ComparacionMateriales = {
  coincidencias: CoincidenciaMaterial[];
  soloFactura: string[];
  soloRecepcion: string[];
  /** alta: todo lo recibido aparece en la factura · parcial: algo coincide · ninguna. */
  nivel: 'alta' | 'parcial' | 'ninguna';
};

const PALABRAS_VACIAS = new Set([
  'de', 'del', 'la', 'el', 'los', 'las', 'con', 'para', 'p', 'c', 'x', 'y', 'en', 'a',
  'und', 'unid', 'unidad', 'unidades', 'u', 'pza', 'pieza', 'mts', 'mt', 'm', 'ml', 'kg',
  'pulg', 'e',
]);

function raiz(tok: string): string {
  if (/^\d/.test(tok)) return tok;
  if (tok.length > 4 && tok.endsWith('es')) return tok.slice(0, -2);
  if (tok.length > 3 && tok.endsWith('s')) return tok.slice(0, -1);
  return tok;
}

export function tokensMaterial(texto: string): string[] {
  const norm = normalizarTextoMaterial(String(texto ?? ''));
  const out = new Set<string>();
  for (const t of norm.split(' ')) {
    if (!t || PALABRAS_VACIAS.has(t)) continue;
    out.add(raiz(t));
  }
  return Array.from(out);
}

/** Similitud 0–1 entre dos descripciones. Exige al menos una palabra (no número) en común. */
export function similitudMaterial(a: string, b: string): number {
  const ta = tokensMaterial(a);
  const tb = tokensMaterial(b);
  if (!ta.length || !tb.length) return 0;
  const setB = new Set(tb);
  const comunes = ta.filter((t) => setB.has(t));
  if (!comunes.some((t) => !/^\d+$/.test(t))) return 0;
  return comunes.length / Math.min(ta.length, tb.length);
}

export const UMBRAL_COINCIDENCIA_MATERIAL = 0.6;

export function compararMaterialesFacturaRecepcion(
  factura: LineaComparable[],
  recepcion: LineaComparable[],
  umbral = UMBRAL_COINCIDENCIA_MATERIAL,
): ComparacionMateriales {
  const fac = factura.filter((l) => String(l.descripcion ?? '').trim());
  const rec = recepcion.filter((l) => String(l.descripcion ?? '').trim());

  // Pares candidatos ordenados por similitud; cada línea se usa una sola vez.
  const pares: { i: number; j: number; s: number }[] = [];
  fac.forEach((f, i) => {
    rec.forEach((r, j) => {
      const s = similitudMaterial(f.descripcion, r.descripcion);
      if (s >= umbral) pares.push({ i, j, s });
    });
  });
  pares.sort((x, y) => y.s - x.s);

  const usadasF = new Set<number>();
  const usadasR = new Set<number>();
  const coincidencias: CoincidenciaMaterial[] = [];
  for (const p of pares) {
    if (usadasF.has(p.i) || usadasR.has(p.j)) continue;
    usadasF.add(p.i);
    usadasR.add(p.j);
    coincidencias.push({
      factura: fac[p.i].descripcion.trim(),
      recepcion: rec[p.j].descripcion.trim(),
      cantidadFactura: fac[p.i].cantidad ?? null,
      cantidadRecepcion: rec[p.j].cantidad ?? null,
      similitud: Math.round(p.s * 100) / 100,
    });
  }

  const soloFactura = fac.filter((_, i) => !usadasF.has(i)).map((l) => l.descripcion.trim());
  const soloRecepcion = rec.filter((_, j) => !usadasR.has(j)).map((l) => l.descripcion.trim());

  let nivel: ComparacionMateriales['nivel'] = 'ninguna';
  if (coincidencias.length > 0) {
    nivel = rec.length > 0 && soloRecepcion.length === 0 ? 'alta' : 'parcial';
  }

  return { coincidencias, soloFactura, soloRecepcion, nivel };
}

/** Texto corto para la tarjeta: «Coinciden 2 de 3 materiales de la nota». */
export function resumenComparacionMateriales(c: ComparacionMateriales, totalRecepcion: number): string {
  if (totalRecepcion === 0) return 'La nota no tiene líneas para comparar.';
  if (c.nivel === 'ninguna') return 'Ningún material de la nota aparece en esta factura.';
  return `Coinciden ${c.coincidencias.length} de ${totalRecepcion} materiales de la nota.`;
}
