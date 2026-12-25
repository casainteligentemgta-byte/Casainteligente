import type { SupabaseClient } from '@supabase/supabase-js';
import { roundHalfUp2, usdAVes } from '@/lib/nomina/redondeoBcv';
import { calcularParaTrabajador, cargarContextoTrabajador } from '@/lib/nomina/liquidacionServer';
import { compararPaqueteTrabajador, type ComparacionPaqueteTrabajador } from '@/lib/nomina/comparacionPaquete';

export type FilaPrestaciones = {
  empleado_id: string;
  trabajador: string;
  cedula: string;
  garantia_dias: number | null;
  garantia_usd: number | null;
  intereses_usd: number | null;
  acumulado_usd: number | null;
  anticipos_usd: number;
  disponible_anticipo_usd: number | null;
  comparacion: ComparacionPaqueteTrabajador | null;
  aviso: string | null;
};

async function activos(db: SupabaseClient): Promise<Array<{ id: string; nombre: string; cedula: string }>> {
  const { data } = await db.from('ci_empleados').select('id, nombre_completo, cedula, documento, estatus').limit(2000);
  return ((data ?? []) as Array<Record<string, unknown>>)
    .filter((e) => ['contratado', 'activo', 'en_obra'].includes(String(e.estatus ?? '').toLowerCase()))
    .map((e) => ({ id: String(e.id), nombre: String(e.nombre_completo ?? ''), cedula: String(e.cedula ?? e.documento ?? '') }));
}

async function anticiposDe(db: SupabaseClient, empleadoId: string): Promise<number> {
  try {
    const { data } = await db.from('rrhh_prestaciones_anticipos').select('monto_usd').eq('empleado_id', empleadoId);
    return roundHalfUp2(((data ?? []) as Array<{ monto_usd: number }>).reduce((a, r) => a + (Number(r.monto_usd) || 0), 0));
  } catch {
    return 0;
  }
}

export async function listarPrestaciones(db: SupabaseClient, fechaCorte: string): Promise<FilaPrestaciones[]> {
  const lista = await activos(db);
  const out: FilaPrestaciones[] = [];
  for (const e of lista.slice(0, 300)) {
    const fila: FilaPrestaciones = {
      empleado_id: e.id,
      trabajador: e.nombre,
      cedula: e.cedula,
      garantia_dias: null,
      garantia_usd: null,
      intereses_usd: null,
      acumulado_usd: null,
      anticipos_usd: await anticiposDe(db, e.id),
      disponible_anticipo_usd: null,
      comparacion: null,
      aviso: null,
    };
    try {
      const ctx = await cargarContextoTrabajador(db, e.id);
      const inicio = ctx?.fechaIngresoSugerida;
      const salario = ctx?.salarioDiarioSugeridoUsd;
      if (!inicio || !(Number(salario) > 0)) {
        fila.aviso = !inicio ? 'Sin fecha de ingreso.' : 'Sin salario diario en USD.';
      } else {
        const calc = await calcularParaTrabajador(db, e.id, {
          fecha_inicio: inicio,
          fecha_fin: fechaCorte,
          salario_diario_usd: Number(salario),
        });
        const ley = calc.comparacion.ley ?? calc.resultado;
        const conv = calc.comparacion.convencion;
        const desg = conv?.desgloseConvencion ?? ley.desgloseLey;
        fila.garantia_dias = desg?.garantiaDias ?? null;
        fila.garantia_usd = desg?.garantiaUsd ?? null;
        fila.intereses_usd = desg?.interesesUsd ?? null;
        const acumulado = roundHalfUp2((fila.garantia_usd ?? 0) + (fila.intereses_usd ?? 0));
        fila.acumulado_usd = acumulado;
        fila.disponible_anticipo_usd = roundHalfUp2(Math.max(0, acumulado * 0.75 - fila.anticipos_usd));
        fila.comparacion = await compararPaqueteTrabajador(db, e.id, fechaCorte);
      }
    } catch (err) {
      fila.aviso = err instanceof Error ? err.message : 'No se pudo calcular.';
    }
    out.push(fila);
  }
  return out;
}

export async function registrarAnticipoPrestaciones(
  db: SupabaseClient,
  opts: { empleadoId: string; fecha: string; montoUsd: number; motivo?: string | null },
): Promise<{ id: string; asiento: boolean }> {
  const filas = await listarPrestaciones(db, opts.fecha);
  const f = filas.find((x) => x.empleado_id === opts.empleadoId);
  if (!f || f.disponible_anticipo_usd == null) throw new Error(f?.aviso ?? 'No se pudo calcular el disponible para anticipo.');
  if (!(opts.montoUsd > 0)) throw new Error('El monto debe ser mayor que cero.');
  if (opts.montoUsd - f.disponible_anticipo_usd > 0.009) {
    throw new Error(`El anticipo supera el 75 % disponible (USD ${f.disponible_anticipo_usd.toFixed(2)}).`);
  }
  let tasa = 0;
  try {
    const ctx = await calcularParaTrabajador(db, opts.empleadoId, {
      fecha_inicio: opts.fecha,
      fecha_fin: opts.fecha,
      salario_diario_usd: 1,
    });
    tasa = Number(ctx.entrada.tasaBcv) || 0;
  } catch {
    tasa = 0;
  }
  const montoVes = tasa > 0 ? usdAVes(opts.montoUsd, tasa) : 0;
  const { data, error } = await db
    .from('rrhh_prestaciones_anticipos')
    .insert({
      empleado_id: opts.empleadoId,
      fecha: opts.fecha,
      monto_usd: opts.montoUsd,
      monto_ves: montoVes,
      tasa_bcv: tasa || null,
      acumulado_usd: f.acumulado_usd,
      motivo: opts.motivo ?? null,
    } as never)
    .select('id')
    .single();
  if (error) throw new Error(error.message);
  const id = String((data as { id: string }).id);
  let asiento = false;
  try {
    const { data: nums } = await db.from('rrhh_asientos_nomina').select('numero');
    const numero = Math.max(0, ...((nums ?? []) as Array<{ numero: number | null }>).map((n) => Number(n.numero) || 0)) + 1;
    const lineas = [
      { clave: 'provision_prestaciones', cuenta: '2.4.09', nombre: 'Provisión prestaciones sociales', descripcion: 'Anticipo de prestaciones', debe: montoVes, haber: 0 },
      { clave: 'bancos', cuenta: '1.1.02', nombre: 'Bancos nacionales', descripcion: 'Pago de anticipo de prestaciones', debe: 0, haber: montoVes },
    ];
    const { data: as, error: eAs } = await db
      .from('rrhh_asientos_nomina')
      .insert({
        origen: 'anticipo_prestaciones',
        periodo_id: id,
        numero,
        tipo: 'pago',
        fecha: opts.fecha,
        descripcion: `Anticipo de prestaciones · ${f.trabajador}`,
        total_debe_ves: montoVes,
        total_haber_ves: montoVes,
        lineas,
      } as never)
      .select('id')
      .single();
    if (!eAs && as) {
      asiento = true;
      await db.from('rrhh_prestaciones_anticipos').update({ asiento_id: String((as as { id: string }).id) } as never).eq('id', id);
    }
  } catch {
    asiento = false;
  }
  return { id, asiento };
}

export type FilaVacaciones = {
  empleado_id: string;
  trabajador: string;
  cedula: string;
  ganados: number | null;
  programados: number;
  pagados: number;
  pendientes: number | null;
  comparacion: ComparacionPaqueteTrabajador | null;
  aviso: string | null;
};

export async function listarVacaciones(db: SupabaseClient, fechaCorte: string): Promise<FilaVacaciones[]> {
  const lista = await activos(db);
  const out: FilaVacaciones[] = [];
  for (const e of lista.slice(0, 300)) {
    let programados = 0;
    let pagados = 0;
    try {
      const { data } = await db.from('rrhh_vacaciones_movimientos').select('estado, dias').eq('empleado_id', e.id);
      for (const m of (data ?? []) as Array<{ estado: string; dias: number }>) {
        if (m.estado === 'programado') programados += Number(m.dias) || 0;
        if (m.estado === 'pagado') pagados += Number(m.dias) || 0;
      }
    } catch {
      // tabla pendiente
    }
    const fila: FilaVacaciones = {
      empleado_id: e.id,
      trabajador: e.nombre,
      cedula: e.cedula,
      ganados: null,
      programados: roundHalfUp2(programados),
      pagados: roundHalfUp2(pagados),
      pendientes: null,
      comparacion: null,
      aviso: null,
    };
    try {
      const ctx = await cargarContextoTrabajador(db, e.id);
      if (!ctx?.fechaIngresoSugerida || !(Number(ctx.salarioDiarioSugeridoUsd) > 0)) {
        fila.aviso = 'Sin fecha de ingreso o salario diario.';
      } else {
        const calc = await calcularParaTrabajador(db, e.id, {
          fecha_inicio: ctx.fechaIngresoSugerida,
          fecha_fin: fechaCorte,
          salario_diario_usd: Number(ctx.salarioDiarioSugeridoUsd),
        });
        const ley = calc.comparacion.ley ?? calc.resultado;
        const vac = ley.lineas.find((l) => l.codigo === 'VAC');
        fila.ganados = vac?.dias ?? ley.desgloseLey?.vacacionesDias ?? null;
        if (fila.ganados != null) fila.pendientes = roundHalfUp2(Math.max(0, fila.ganados - programados - pagados));
        fila.comparacion = await compararPaqueteTrabajador(db, e.id, fechaCorte);
      }
    } catch (err) {
      fila.aviso = err instanceof Error ? err.message : 'No se pudo calcular.';
    }
    out.push(fila);
  }
  return out;
}
