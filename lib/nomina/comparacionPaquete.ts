import type { SupabaseClient } from '@supabase/supabase-js';
import { roundHalfUp2, usdAVes } from '@/lib/nomina/redondeoBcv';
import {
  calcularComparado,
  calcularPaquete,
  type ResultadoLiquidacion,
} from '@/lib/nomina/liquidacionEtapa5';
import { calcularParaTrabajador, cargarContextoTrabajador } from '@/lib/nomina/liquidacionServer';

/**
 * Comparación paquete vs convención / LOTTT para las pantallas nuevas de nómina.
 * Reutiliza el motor existente (calcularPaquete, calcularConvencion, calcularLey vía calcularComparado).
 * No cambia lo que se paga: solo muestra ambos resultados lado a lado y la diferencia de costo.
 */

export type LadoComparacion = {
  modalidad: 'paquete' | 'convencion' | 'ley';
  etiqueta: string;
  total_usd: number;
  total_ves: number;
};

export type ComparacionPaqueteTrabajador = {
  empleado_id: string;
  trabajador: string;
  cedula: string;
  fecha_inicio: string | null;
  fecha_corte: string;
  modalidad_ficha: string | null;
  prorrateo_paquete: boolean;
  paquete: LadoComparacion | null;
  convencion: LadoComparacion | null;
  ley: LadoComparacion | null;
  /** Paquete − convención (obreros) o paquete − LOTTT (oficina), en USD. Positivo: el paquete cuesta más. */
  diferencia_usd: number | null;
  diferencia_ves: number | null;
  referencia: 'convencion' | 'ley';
  aviso: string | null;
};

export type ComparacionPaqueteGrupo = {
  fecha_corte: string;
  filas: ComparacionPaqueteTrabajador[];
  totales: {
    paquete_usd: number;
    convencion_usd: number;
    ley_usd: number;
    diferencia_usd: number;
    paquete_ves: number;
    convencion_ves: number;
    ley_ves: number;
    diferencia_ves: number;
  };
  nota: string;
};

function lado(r: ResultadoLiquidacion | null, modalidad: LadoComparacion['modalidad'], etiqueta: string): LadoComparacion | null {
  if (!r) return null;
  return { modalidad, etiqueta, total_usd: roundHalfUp2(r.totalUsd), total_ves: roundHalfUp2(r.totalVes) };
}

export async function compararPaqueteTrabajador(
  db: SupabaseClient,
  empleadoId: string,
  fechaCorte: string,
  entidadId?: string | null,
): Promise<ComparacionPaqueteTrabajador> {
  const corte = fechaCorte.slice(0, 10);
  const base: ComparacionPaqueteTrabajador = {
    empleado_id: empleadoId,
    trabajador: '',
    cedula: '',
    fecha_inicio: null,
    fecha_corte: corte,
    modalidad_ficha: null,
    prorrateo_paquete: false,
    paquete: null,
    convencion: null,
    ley: null,
    diferencia_usd: null,
    diferencia_ves: null,
    referencia: 'convencion',
    aviso: null,
  };
  try {
    const ctx = await cargarContextoTrabajador(db, empleadoId);
    if (!ctx) return { ...base, aviso: 'Trabajador no encontrado.' };
    base.trabajador = ctx.trabajador.nombre;
    base.cedula = ctx.trabajador.cedula;
    base.modalidad_ficha = ctx.ficha?.modalidad_override ?? null;
    const inicio = ctx.fechaIngresoSugerida;
    const salario = ctx.salarioDiarioSugeridoUsd;
    base.fecha_inicio = inicio;
    if (!inicio) return { ...base, aviso: 'Sin fecha de ingreso: no se puede comparar el paquete.' };
    if (!(Number(salario) > 0)) return { ...base, aviso: 'Sin salario diario en USD: no se puede comparar el paquete.' };
    if (inicio > corte) return { ...base, aviso: 'La fecha de ingreso es posterior al corte.' };

    const calc = await calcularParaTrabajador(db, empleadoId, {
      entidad_id: entidadId ?? null,
      fecha_inicio: inicio,
      fecha_fin: corte,
      salario_diario_usd: Number(salario),
    });
    // El prorrateo del último mes es opcional y se guarda en la ficha; se respeta aunque la modalidad elegida no sea paquete.
    const prorrateo = Boolean(ctx.ficha?.prorrateo_override);
    base.prorrateo_paquete = prorrateo;
    const comp = calcularComparado(calc.entrada, true);
    const paquete = calcularPaquete({ ...calc.entrada, modalidad: 'paquete', prorrateoUltimoMes: prorrateo });
    const referencia: 'convencion' | 'ley' = ctx.esObrero ? 'convencion' : 'ley';
    const otro = referencia === 'convencion' ? comp.convencion : comp.ley;
    const difUsd = otro ? roundHalfUp2(paquete.totalUsd - otro.totalUsd) : null;
    return {
      ...base,
      paquete: lado(paquete, 'paquete', 'Paquete'),
      convencion: lado(comp.convencion, 'convencion', 'Convención'),
      ley: lado(comp.ley, 'ley', 'LOTTT'),
      referencia,
      diferencia_usd: difUsd,
      diferencia_ves: difUsd == null ? null : usdAVes(difUsd, calc.entrada.tasaBcv),
    };
  } catch (e) {
    return { ...base, aviso: e instanceof Error ? e.message : 'No se pudo comparar.' };
  }
}

export async function compararPaqueteGrupo(
  db: SupabaseClient,
  empleadoIds: string[],
  fechaCorte: string,
  entidadId?: string | null,
): Promise<ComparacionPaqueteGrupo> {
  const ids = Array.from(new Set(empleadoIds.filter(Boolean))).slice(0, 400);
  const filas: ComparacionPaqueteTrabajador[] = [];
  for (let i = 0; i < ids.length; i += 6) {
    const lote = await Promise.all(ids.slice(i, i + 6).map((id) => compararPaqueteTrabajador(db, id, fechaCorte, entidadId)));
    filas.push(...lote);
  }
  filas.sort((a, b) => a.trabajador.localeCompare(b.trabajador, 'es'));
  const sum = (f: (x: ComparacionPaqueteTrabajador) => number | null | undefined) =>
    roundHalfUp2(filas.reduce((a, x) => a + (Number(f(x)) || 0), 0));
  return {
    fecha_corte: fechaCorte.slice(0, 10),
    filas,
    totales: {
      paquete_usd: sum((x) => x.paquete?.total_usd),
      convencion_usd: sum((x) => x.convencion?.total_usd),
      ley_usd: sum((x) => x.ley?.total_usd),
      diferencia_usd: sum((x) => x.diferencia_usd),
      paquete_ves: sum((x) => x.paquete?.total_ves),
      convencion_ves: sum((x) => x.convencion?.total_ves),
      ley_ves: sum((x) => x.ley?.total_ves),
      diferencia_ves: sum((x) => x.diferencia_ves),
    },
    nota:
      'Beneficios acumulados desde el ingreso hasta el corte. Paquete: una semana de salario por cada mes completo (días calendario); el mes incompleto no se paga salvo prorrateo opcional; todo incluido (prestaciones, utilidades, vacaciones y bono vacacional). En despido injustificado, el art. 92 bajo paquete equivale al paquete, por lo que se paga doble. La diferencia es paquete menos convención (obreros) o menos LOTTT (oficina). Es informativa: no cambia lo pagado.',
  };
}

/** Trabajadores presentes en una nómina de obra u oficina. */
export async function empleadosDeNomina(db: SupabaseClient, origen: 'obra' | 'oficina', periodoId: string): Promise<string[]> {
  const tabla = origen === 'obra' ? 'ci_nomina_obra_items' : 'rrhh_nomina_oficina_items';
  const { data } = await db.from(tabla).select('empleado_id').eq('periodo_id', periodoId);
  return ((data ?? []) as Array<{ empleado_id: string }>).map((r) => String(r.empleado_id));
}
