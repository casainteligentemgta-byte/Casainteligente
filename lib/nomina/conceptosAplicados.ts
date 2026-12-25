import type { SupabaseClient } from '@supabase/supabase-js';
import { roundHalfUp2, vesAUsd } from '@/lib/nomina/redondeoBcv';
import { calcularDeducciones } from '@/lib/nomina/calcularDeducciones';
import type { ResultadoNominaCompleta } from '@/lib/nomina/calcularNominaCompleta';
import type { ResultadoNominaOficinaPeriodo } from '@/lib/nomina/nominaOficinaPeriodo';

export type ConceptoAplicado = {
  codigo: string;
  nombre: string;
  tipo: 'asignacion' | 'deduccion' | 'patronal';
  salarial: boolean;
  modo_monto: 'fijo' | 'por_dia';
  monto: number;
  moneda: 'VES' | 'USD';
  cantidad: number | null;
};

export type LineaConceptoPropio = {
  codigo: string;
  nombre: string;
  tipo: ConceptoAplicado['tipo'];
  salarial: boolean;
  ves: number;
  usd: number;
};

/** Monto en Bs. de un concepto para el período. por_dia multiplica por los días (cantidad propia o días laborados). */
export function montoConceptoVes(c: ConceptoAplicado, diasLaborados: number, tasa: number): number {
  const base = Math.max(0, Number(c.monto) || 0);
  const factor = c.modo_monto === 'por_dia' ? (c.cantidad != null && c.cantidad >= 0 ? c.cantidad : Math.max(0, diasLaborados)) : c.cantidad != null && c.cantidad > 0 ? c.cantidad : 1;
  const enMoneda = base * factor;
  const ves = c.moneda === 'USD' ? enMoneda * (Number(tasa) || 0) : enMoneda;
  return roundHalfUp2(ves);
}

export function lineasConceptos(conceptos: ConceptoAplicado[], diasLaborados: number, tasa: number): LineaConceptoPropio[] {
  return conceptos
    .map((c) => {
      const ves = montoConceptoVes(c, diasLaborados, tasa);
      return { codigo: c.codigo, nombre: c.nombre, tipo: c.tipo, salarial: c.salarial, ves, usd: vesAUsd(ves, tasa) };
    })
    .filter((l) => l.ves !== 0);
}

function sumar(lineas: LineaConceptoPropio[], f: (l: LineaConceptoPropio) => boolean): number {
  return roundHalfUp2(lineas.filter(f).reduce((a, l) => a + l.ves, 0));
}

/**
 * Aplica conceptos propios a la nómina semanal de obra.
 * Asignación salarial: suma al salario normal y recalcula IVSS, paro forzoso, FAOV, ISLR y aportes.
 * Asignación no salarial: suma a las asignaciones no salariales y a la base de pensiones.
 * Deducción: resta del neto. Patronal: suma al costo patronal.
 */
export function aplicarConceptosObra(calc: ResultadoNominaCompleta, conceptos: ConceptoAplicado[]): ResultadoNominaCompleta {
  if (!conceptos.length) return calc;
  const tasa = Number(calc.tasaBcvPago) || 0;
  const lineas = lineasConceptos(conceptos, Number(calc.diasLaborados) || 0, tasa);
  if (!lineas.length) return calc;
  const salarial = sumar(lineas, (l) => l.tipo === 'asignacion' && l.salarial);
  const noSalarial = sumar(lineas, (l) => l.tipo === 'asignacion' && !l.salarial);
  const deduccion = sumar(lineas, (l) => l.tipo === 'deduccion');
  const patronal = sumar(lineas, (l) => l.tipo === 'patronal');

  const salarioNormal = roundHalfUp2(calc.deducciones.salarioNormalVes + salarial);
  const bonos = roundHalfUp2(
    (calc.asignacionesNoSalarialesVes || 0) + noSalarial,
  );
  const deducciones = calcularDeducciones({
    salarioNormalVes: salarioNormal,
    tasaBcvPago: tasa,
    adelantosVes: calc.deducciones.adelantosVes,
    config: calc.configLegal,
    semanasPeriodo: calc.deducciones.semanasPeriodo,
    regimen: 'convencion',
    bonosNoSalarialesVes: bonos,
    // Se reutilizan las tasas y reglas patronales que ya aplicó el cálculo original (perfil laboral de la entidad).
    contextoPatronal: {
      trabajadoresEntidad: calc.deducciones.trabajadoresEntidad,
      lopcymatTasa: calc.deducciones.lopcymatTasa,
      ivssPatronalTasa: calc.deducciones.ivssPatronalTasa,
      incesPermitido: calc.deducciones.incesAplica,
    },
    islrPorcentaje: calc.deducciones.islrPorcentaje,
  });
  const prev = calc.deducciones;
  if (salarial === 0 && noSalarial === 0) {
    // Sin cambios de base: se mantienen las deducciones originales y solo se restan las deducciones propias.
    Object.assign(deducciones, prev);
  }

  const asignacionesSalarialesVes = roundHalfUp2(calc.asignacionesSalarialesVes + salarial);
  const asignacionesNoSalarialesVes = roundHalfUp2(calc.asignacionesNoSalarialesVes + noSalarial);
  const brutoVes = roundHalfUp2(asignacionesSalarialesVes + asignacionesNoSalarialesVes);
  const netoVes = roundHalfUp2(brutoVes - deducciones.totalTrabajadorVes - deduccion);
  const aportes = { ...deducciones.aportesPatronales };
  if (patronal > 0) {
    aportes.totalVes = roundHalfUp2(aportes.totalVes + patronal);
    aportes.totalUsd = vesAUsd(aportes.totalVes, tasa);
  }
  const extra = lineas.map((l) => ({
    codigo: l.codigo,
    concepto: `${l.codigo} ${l.nombre}${l.tipo === 'deduccion' ? ' (deducción)' : ''}`,
    usd: l.tipo === 'deduccion' ? -l.usd : l.usd,
    ves: l.tipo === 'deduccion' ? -l.ves : l.ves,
    salarial: l.salarial && l.tipo === 'asignacion',
  }));
  return {
    ...calc,
    deducciones: { ...deducciones, aportesPatronales: aportes },
    asignacionesSalarialesVes,
    asignacionesSalarialesUsd: vesAUsd(asignacionesSalarialesVes, tasa),
    asignacionesNoSalarialesVes,
    asignacionesNoSalarialesUsd: vesAUsd(asignacionesNoSalarialesVes, tasa),
    brutoVes,
    brutoUsd: vesAUsd(brutoVes, tasa),
    netoVes,
    netoUsd: vesAUsd(netoVes, tasa),
    totalVes: netoVes,
    totalUsd: vesAUsd(netoVes, tasa),
    lineasLegal: [...calc.lineasLegal, ...extra.filter((l) => !l.concepto.includes('patronal'))],
    conceptosPropios: lineas,
  } as ResultadoNominaCompleta;
}

export function aplicarConceptosOficina(
  calc: ResultadoNominaOficinaPeriodo,
  conceptos: ConceptoAplicado[],
  opts: { diasLaborados: number; tasa: number; semanas: number; config: ResultadoNominaCompleta['configLegal']; contextoPatronal?: unknown; islrPorcentaje?: number | null },
): ResultadoNominaOficinaPeriodo {
  if (!conceptos.length) return calc;
  const lineas = lineasConceptos(conceptos, opts.diasLaborados, opts.tasa);
  if (!lineas.length) return calc;
  const salarial = sumar(lineas, (l) => l.tipo === 'asignacion' && l.salarial);
  const noSalarial = sumar(lineas, (l) => l.tipo === 'asignacion' && !l.salarial);
  const deduccion = sumar(lineas, (l) => l.tipo === 'deduccion');
  const salarioPeriodoVes = roundHalfUp2(calc.salarioPeriodoVes + salarial);
  const bonos = roundHalfUp2(calc.cestaticketVes + calc.complementoGarantiaVes + noSalarial);
  const deducciones =
    salarial === 0 && noSalarial === 0
      ? calc.deducciones
      : calcularDeducciones({
          salarioNormalVes: salarioPeriodoVes,
          tasaBcvPago: opts.tasa,
          config: opts.config,
          semanasPeriodo: opts.semanas,
          regimen: 'ley',
          bonosNoSalarialesVes: bonos,
          contextoPatronal: opts.contextoPatronal as never,
          islrPorcentaje: opts.islrPorcentaje,
        });
  const brutoVes = roundHalfUp2(salarioPeriodoVes + calc.cestaticketVes + calc.complementoGarantiaVes + noSalarial);
  const netoVes = roundHalfUp2(brutoVes - deducciones.totalTrabajadorVes - deduccion);
  return {
    ...calc,
    salarioPeriodoVes,
    deducciones,
    brutoVes,
    brutoUsd: vesAUsd(brutoVes, opts.tasa),
    netoVes,
    netoUsd: vesAUsd(netoVes, opts.tasa),
    conceptosPropios: lineas,
  } as ResultadoNominaOficinaPeriodo;
}

/** Conceptos propios activos asignados a cada trabajador. Si faltan las tablas, devuelve vacío. */
export async function cargarConceptosAsignados(
  db: SupabaseClient,
  empleadoIds: string[],
  entidadId?: string | null,
): Promise<Record<string, ConceptoAplicado[]>> {
  const ids = Array.from(new Set(empleadoIds.filter(Boolean)));
  if (!ids.length) return {};
  try {
    const { data, error } = await db
      .from('rrhh_concepto_asignaciones')
      .select('empleado_id, cantidad, monto, activo, concepto:rrhh_conceptos_nomina (codigo, nombre, tipo, salarial, modo_monto, monto, moneda, activo, entidad_id)')
      .in('empleado_id', ids)
      .eq('activo', true);
    if (error || !data) return {};
    const out: Record<string, ConceptoAplicado[]> = {};
    for (const r of data as Array<Record<string, unknown>>) {
      const c = (Array.isArray(r.concepto) ? r.concepto[0] : r.concepto) as Record<string, unknown> | null;
      if (!c || c.activo === false) continue;
      if (entidadId && c.entidad_id && String(c.entidad_id) !== entidadId) continue;
      const tipo = c.tipo === 'deduccion' || c.tipo === 'patronal' ? c.tipo : 'asignacion';
      const item: ConceptoAplicado = {
        codigo: String(c.codigo ?? ''),
        nombre: String(c.nombre ?? ''),
        tipo,
        salarial: c.salarial !== false,
        modo_monto: c.modo_monto === 'por_dia' ? 'por_dia' : 'fijo',
        monto: r.monto != null ? Number(r.monto) : Number(c.monto) || 0,
        moneda: c.moneda === 'USD' ? 'USD' : 'VES',
        cantidad: r.cantidad == null ? null : Number(r.cantidad),
      };
      const id = String(r.empleado_id);
      (out[id] ??= []).push(item);
    }
    return out;
  } catch {
    return {};
  }
}
