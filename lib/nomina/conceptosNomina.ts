/**
 * Catálogo de conceptos de nómina con códigos. Los códigos del sistema son fijos;
 * cada entidad puede agregar conceptos propios (por ejemplo BONOTR, bono de transporte).
 */
export type ConceptoNomina = {
  codigo: string;
  nombre: string;
  tipo: 'asignacion' | 'deduccion' | 'patronal';
  sistema: boolean;
};

export const CONCEPTOS_NOMINA_SISTEMA: ConceptoNomina[] = [
  { codigo: '001', nombre: 'Sueldo', tipo: 'asignacion', sistema: true },
  { codigo: '002', nombre: 'Horas extra diurnas', tipo: 'asignacion', sistema: true },
  { codigo: '005', nombre: 'Feriado o descanso trabajado', tipo: 'asignacion', sistema: true },
  { codigo: '020', nombre: 'Seguro social (IVSS), retención', tipo: 'deduccion', sistema: true },
  { codigo: '021', nombre: 'Seguro social (IVSS), patronal', tipo: 'patronal', sistema: true },
  { codigo: '022', nombre: 'Paro forzoso (RPE), retención', tipo: 'deduccion', sistema: true },
  { codigo: '023', nombre: 'Paro forzoso (RPE), patronal', tipo: 'patronal', sistema: true },
  { codigo: '024', nombre: 'FAOV, retención', tipo: 'deduccion', sistema: true },
  { codigo: '025', nombre: 'FAOV, patronal', tipo: 'patronal', sistema: true },
  { codigo: '026', nombre: 'INCES, patronal', tipo: 'patronal', sistema: true },
  { codigo: '028', nombre: 'Aporte de pensiones, patronal', tipo: 'patronal', sistema: true },
  { codigo: '029', nombre: 'ISLR, retención', tipo: 'deduccion', sistema: true },
  { codigo: '030', nombre: 'Cestaticket', tipo: 'asignacion', sistema: true },
];

/** Código de concepto para una línea calculada del recibo (códigos internos HE, NOC, FER, DES, IVSS...). */
export function codigoConceptoLinea(codigoInterno: string, lado: 'trabajador' | 'patronal' = 'trabajador'): string | null {
  const mapa: Record<string, string> = {
    SUELDO: '001',
    HE: '002',
    FER: '005',
    DES: '005',
    CESTA: '030',
    IVSS: lado === 'patronal' ? '021' : '020',
    RPE: lado === 'patronal' ? '023' : '022',
    FAOV: lado === 'patronal' ? '025' : '024',
    INCES: '026',
    PENSIONES: '028',
    ISLR: '029',
  };
  return mapa[codigoInterno] ?? null;
}

export function validarConceptoPropio(b: Record<string, unknown>): { ok: true; fila: Record<string, unknown> } | { ok: false; error: string } {
  const codigo = String(b.codigo ?? '').trim().toUpperCase();
  const nombre = String(b.nombre ?? '').trim();
  const tipo = String(b.tipo ?? '');
  if (!/^[A-Z0-9_-]{2,12}$/.test(codigo)) return { ok: false, error: 'El código debe tener de 2 a 12 letras o números (ej. BONOTR).' };
  if (CONCEPTOS_NOMINA_SISTEMA.some((c) => c.codigo === codigo)) return { ok: false, error: 'Ese código es de un concepto del sistema.' };
  if (!nombre) return { ok: false, error: 'Indica el nombre del concepto.' };
  if (!['asignacion', 'deduccion', 'patronal'].includes(tipo)) return { ok: false, error: 'Tipo de concepto inválido.' };
  return {
    ok: true,
    fila: {
      codigo,
      nombre: nombre.slice(0, 120),
      tipo,
      salarial: b.salarial !== false,
      activo: b.activo !== false,
    },
  };
}
