import type { SupabaseClient } from '@supabase/supabase-js';
import { roundHalfUp2 } from '@/lib/nomina/redondeoBcv';
import { calcularParaTrabajador, cargarContextoTrabajador } from '@/lib/nomina/liquidacionServer';
import { compararPaqueteTrabajador } from '@/lib/nomina/comparacionPaquete';

export type TipoNominaEspecial = 'vacaciones' | 'anticipo_utilidades' | 'utilidades' | 'liquidacion';

export function esTipoNominaEspecial(v: unknown): v is TipoNominaEspecial {
  return v === 'vacaciones' || v === 'anticipo_utilidades' || v === 'utilidades' || v === 'liquidacion';
}

export async function calcularNominaEspecial(
  db: SupabaseClient,
  opts: { tipo: TipoNominaEspecial; empleadoId: string; fecha: string; porcentajeAnticipo?: number | null },
) {
  const ctx = await cargarContextoTrabajador(db, opts.empleadoId);
  if (!ctx?.fechaIngresoSugerida) throw new Error('El trabajador no tiene fecha de ingreso.');
  if (!(Number(ctx.salarioDiarioSugeridoUsd) > 0)) throw new Error('El trabajador no tiene salario diario en USD.');
  const calc = await calcularParaTrabajador(db, opts.empleadoId, {
    fecha_inicio: ctx.fechaIngresoSugerida,
    fecha_fin: opts.fecha,
    salario_diario_usd: Number(ctx.salarioDiarioSugeridoUsd),
  });
  const base = calc.comparacion.convencion ?? calc.comparacion.ley ?? calc.resultado;
  const linea = (codigo: string) => base.lineas.find((l) => l.codigo === codigo);
  let montoUsd = 0;
  let concepto = '';
  if (opts.tipo === 'vacaciones') {
    montoUsd = roundHalfUp2((linea('VAC')?.usd ?? 0) + (linea('BONO_VAC')?.usd ?? 0));
    concepto = 'Vacaciones y bono vacacional';
  } else if (opts.tipo === 'utilidades') {
    montoUsd = roundHalfUp2(linea('UTIL')?.usd ?? 0);
    concepto = 'Utilidades';
  } else if (opts.tipo === 'anticipo_utilidades') {
    const pct = Math.min(100, Math.max(0, Number(opts.porcentajeAnticipo) || 50));
    montoUsd = roundHalfUp2(((linea('UTIL')?.usd ?? 0) * pct) / 100);
    concepto = `Anticipo de utilidades (${pct} %)`;
  } else {
    montoUsd = roundHalfUp2(calc.resultado.totalUsd);
    concepto = 'Liquidación';
  }
  const tasa = Number(calc.entrada.tasaBcv) || 0;
  const comparacion = await compararPaqueteTrabajador(db, opts.empleadoId, opts.fecha);
  return {
    tipo: opts.tipo,
    concepto,
    empleado_id: opts.empleadoId,
    trabajador: ctx.trabajador.nombre,
    modalidad: calc.modalidad,
    monto_usd: montoUsd,
    monto_ves: tasa > 0 ? roundHalfUp2(montoUsd * tasa) : 0,
    tasa_bcv: tasa,
    lineas: base.lineas,
    comparacion,
  };
}
