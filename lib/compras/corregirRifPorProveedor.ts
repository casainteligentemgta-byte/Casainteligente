/**
 * Contrasta el RIF leído por OCR con proveedores ya registrados.
 * Si el nombre coincide con claridad y el RIF difiere en 1–2 dígitos, corrige;
 * si hay ambigüedad, solo advierte. Nunca inventa un RIF ni pisa uno exacto.
 * Puro: sin I/O.
 */

import { normalizarNombreEmpresa, normalizarRif } from '@/lib/contabilidad/propietarioFactura';
import { normalizarRifVenezolano } from '@/lib/contabilidad/rifVenezolano';
import type { AnomaliaFacturaCanal } from '@/lib/contabilidad/extractedCanal';

export const MAX_DISTANCIA_RIF_CORREGIBLE = 2;
export const MIN_CARACTERES_NOMBRE_PROVEEDOR = 5;

export type ProveedorRegistradoRif = {
  rif: string;
  nombre: string;
};

export type DecisionRifProveedor =
  | { accion: 'igual' }
  | { accion: 'nada' }
  | {
      accion: 'corregir';
      rifLeido: string;
      rifCanonico: string;
      nombre: string;
      distancia: number;
      anomalia: AnomaliaFacturaCanal;
    }
  | {
      accion: 'advertir';
      rifLeido: string;
      candidatos: ProveedorRegistradoRif[];
      anomalia: AnomaliaFacturaCanal;
    };

function compactoRif(raw: string | null | undefined): string {
  return normalizarRif(normalizarRifVenezolano(raw) || raw);
}

/** Levenshtein acotado: si supera `max` devuelve max+1. */
export function distanciaLevenshtein(a: string, b: string, max = MAX_DISTANCIA_RIF_CORREGIBLE): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const n = a.length;
  const m = b.length;
  let prev = Array.from({ length: m + 1 }, (_, j) => j);
  for (let i = 1; i <= n; i++) {
    const cur = new Array<number>(m + 1);
    cur[0] = i;
    let rowMin = cur[0]!;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= m; j++) {
      const costo = ca === b.charCodeAt(j - 1) ? 0 : 1;
      const v = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + costo);
      cur[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    prev = cur;
  }
  return prev[m]!;
}

export function distanciaRifCompacto(a: string | null | undefined, b: string | null | undefined): number | null {
  const ca = compactoRif(a);
  const cb = compactoRif(b);
  if (!ca || !cb) return null;
  if (ca[0] !== cb[0]) return null;
  return distanciaLevenshtein(ca, cb);
}

export type FuerzaNombreProveedor = 'exacto' | 'fuerte' | null;

export function fuerzaCoincidenciaNombreProveedor(
  leido: string | null | undefined,
  registrado: string | null | undefined,
): FuerzaNombreProveedor {
  const a = normalizarNombreEmpresa(leido);
  const b = normalizarNombreEmpresa(registrado);
  if (!a || !b) return null;
  if (a.length < MIN_CARACTERES_NOMBRE_PROVEEDOR || b.length < MIN_CARACTERES_NOMBRE_PROVEEDOR) {
    return null;
  }
  if (a === b) return 'exacto';
  if (a.includes(b) || b.includes(a)) return 'fuerte';
  const tokA = new Set(a.split(' ').filter((t) => t.length > 2));
  const tokB = b.split(' ').filter((t) => t.length > 2);
  if (!tokA.size || !tokB.length) return null;
  const comunes = tokB.filter((t) => tokA.has(t)).length;
  if (comunes >= 2 && comunes / Math.max(tokA.size, tokB.length) >= 0.6) return 'fuerte';
  return null;
}

function anomaliaCorregido(params: {
  rifLeido: string;
  rifCanonico: string;
  nombre: string;
  distancia: number;
}): AnomaliaFacturaCanal {
  return {
    tipo: 'rif_corregido',
    severidad: 'aviso',
    mensaje:
      `El RIF leído (${params.rifLeido}) se corrigió a ${params.rifCanonico} ` +
      `del proveedor registrado «${params.nombre}» (${params.distancia} dígito(s) de diferencia).`,
    detalle: params.nombre,
  };
}

function anomaliaAdvertencia(params: {
  rifLeido: string;
  candidatos: ProveedorRegistradoRif[];
}): AnomaliaFacturaCanal {
  const lista = params.candidatos
    .slice(0, 3)
    .map((c) => `${c.nombre} (${c.rif})`)
    .join('; ');
  return {
    tipo: 'rif_sospechoso',
    severidad: 'alerta',
    mensaje:
      `El RIF leído (${params.rifLeido}) no coincide con el proveedor registrado. ` +
      `Revise: ${lista}.`,
    detalle: lista,
  };
}

/**
 * Decide si el RIF del OCR debe corregirse o solo advertirse.
 * - RIF idéntico a un registrado → igual (no toca).
 * - Nombre claro + un solo candidato con 1–2 dígitos de diferencia → corregir.
 * - Varios candidatos o nombre claro con RIF muy distinto → advertir, no pisar.
 */
export function contrastarRifConProveedoresRegistrados(params: {
  rifLeido: string | null | undefined;
  nombreLeido: string | null | undefined;
  proveedores: ProveedorRegistradoRif[];
}): DecisionRifProveedor {
  const rifLeido = String(params.rifLeido ?? '').trim();
  const compactoLeido = compactoRif(rifLeido);
  const nombreLeido = String(params.nombreLeido ?? '').trim();
  if (!compactoLeido || !nombreLeido) return { accion: 'nada' };

  const proveedores = params.proveedores.filter((p) => compactoRif(p.rif) && String(p.nombre ?? '').trim());
  if (!proveedores.length) return { accion: 'nada' };

  const exactoRif = proveedores.find((p) => compactoRif(p.rif) === compactoLeido);
  if (exactoRif) return { accion: 'igual' };

  const porNombre: Array<{
    proveedor: ProveedorRegistradoRif;
    fuerza: Exclude<FuerzaNombreProveedor, null>;
    distancia: number | null;
  }> = [];
  for (const p of proveedores) {
    const fuerza = fuerzaCoincidenciaNombreProveedor(nombreLeido, p.nombre);
    if (!fuerza) continue;
    porNombre.push({
      proveedor: p,
      fuerza,
      distancia: distanciaRifCompacto(rifLeido, p.rif),
    });
  }
  if (!porNombre.length) return { accion: 'nada' };

  const cercanos = porNombre.filter(
    (c) => c.distancia != null && c.distancia > 0 && c.distancia <= MAX_DISTANCIA_RIF_CORREGIBLE,
  );
  if (cercanos.length === 1 && (cercanos[0]!.fuerza === 'exacto' || cercanos[0]!.fuerza === 'fuerte')) {
    const c = cercanos[0]!;
    const rifCanonico = normalizarRifVenezolano(c.proveedor.rif) || c.proveedor.rif;
    const etiquetaLeido = normalizarRifVenezolano(rifLeido) || rifLeido;
    return {
      accion: 'corregir',
      rifLeido: etiquetaLeido,
      rifCanonico,
      nombre: c.proveedor.nombre,
      distancia: c.distancia ?? 0,
      anomalia: anomaliaCorregido({
        rifLeido: etiquetaLeido,
        rifCanonico,
        nombre: c.proveedor.nombre,
        distancia: c.distancia ?? 0,
      }),
    };
  }

  if (porNombre.length === 1 && porNombre[0]!.fuerza === 'exacto') {
    const c = porNombre[0]!;
    return {
      accion: 'advertir',
      rifLeido: normalizarRifVenezolano(rifLeido) || rifLeido,
      candidatos: [c.proveedor],
      anomalia: anomaliaAdvertencia({
        rifLeido: normalizarRifVenezolano(rifLeido) || rifLeido,
        candidatos: [c.proveedor],
      }),
    };
  }

  if (cercanos.length > 1) {
    return {
      accion: 'advertir',
      rifLeido: normalizarRifVenezolano(rifLeido) || rifLeido,
      candidatos: cercanos.map((c) => c.proveedor),
      anomalia: anomaliaAdvertencia({
        rifLeido: normalizarRifVenezolano(rifLeido) || rifLeido,
        candidatos: cercanos.map((c) => c.proveedor),
      }),
    };
  }

  return { accion: 'nada' };
}
