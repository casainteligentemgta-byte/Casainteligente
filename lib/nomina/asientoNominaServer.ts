import type { SupabaseClient } from '@supabase/supabase-js';
import {
  acumularItemObra,
  acumularItemOficina,
  construirAsientoNomina,
  planCuentasEfectivo,
  redondearTotales,
  totalesAsientoVacios,
  type AsientoNomina,
  type CuentaNomina,
  type LineaAsiento,
} from '@/lib/nomina/asientoNomina';

export type OrigenNomina = 'obra' | 'oficina';

export type AsientoGuardado = {
  id: string;
  origen: OrigenNomina;
  periodo_id: string;
  entidad_id: string | null;
  entidad_nombre?: string | null;
  numero: number | null;
  tipo: 'aprobacion' | 'pago';
  fecha: string;
  descripcion: string;
  estado_nomina: string | null;
  total_debe_ves: number;
  total_haber_ves: number;
  lineas: LineaAsiento[];
  generado_at: string;
};

export const HINT_463 = 'Falta aplicar la migración 463_rrhh_asientos_nomina.sql.';

export function faltaMigracion463(msg: string | null | undefined): boolean {
  return Boolean(msg && /(rrhh_asientos_nomina|rrhh_plan_cuentas_nomina)/i.test(msg));
}

export async function cargarPlanCuentas(db: SupabaseClient, entidadId: string | null): Promise<CuentaNomina[]> {
  if (!entidadId) return planCuentasEfectivo([]);
  try {
    const { data, error } = await db.from('rrhh_plan_cuentas_nomina').select('clave, codigo, nombre').eq('entidad_id', entidadId);
    if (error || !data) return planCuentasEfectivo([]);
    return planCuentasEfectivo(data as Array<{ clave: unknown; codigo: unknown; nombre: unknown }>);
  } catch {
    return planCuentasEfectivo([]);
  }
}

type PeriodoAprobado = {
  origen: OrigenNomina;
  periodo_id: string;
  entidad_id: string | null;
  fecha: string;
  descripcion: string;
  estado: string;
};

async function periodosAprobados(db: SupabaseClient): Promise<PeriodoAprobado[]> {
  const out: PeriodoAprobado[] = [];
  const { data: obras } = await db
    .from('ci_nomina_obra_periodos')
    .select('id, proyecto_id, semana_inicio, semana_fin, estado')
    .in('estado', ['aprobado', 'pagado'])
    .order('semana_inicio', { ascending: false })
    .limit(500);
  const proyIds = Array.from(new Set(((obras ?? []) as Array<{ proyecto_id: string }>).map((o) => String(o.proyecto_id))));
  const proy = new Map<string, { nombre: string; entidad_id: string | null }>();
  if (proyIds.length) {
    const { data: ps } = await db.from('ci_proyectos').select('id, nombre, entidad_id').in('id', proyIds);
    for (const p of (ps ?? []) as Array<{ id: string; nombre: string; entidad_id: string | null }>) {
      proy.set(String(p.id), { nombre: p.nombre, entidad_id: p.entidad_id });
    }
  }
  for (const o of (obras ?? []) as Array<{ id: string; proyecto_id: string; semana_inicio: string; semana_fin: string; estado: string }>) {
    const p = proy.get(String(o.proyecto_id));
    out.push({
      origen: 'obra',
      periodo_id: String(o.id),
      entidad_id: p?.entidad_id ?? null,
      fecha: String(o.semana_fin ?? o.semana_inicio).slice(0, 10),
      descripcion: `Nómina de obra ${p?.nombre ?? ''} · semana ${o.semana_inicio} al ${o.semana_fin}`.replace('  ', ' '),
      estado: o.estado,
    });
  }
  const { data: ofs } = await db
    .from('rrhh_nomina_oficina_periodos')
    .select('id, entidad_id, periodo_inicio, periodo_fin, fecha_pago, estado')
    .in('estado', ['aprobado', 'pagado'])
    .order('periodo_inicio', { ascending: false })
    .limit(500);
  for (const o of (ofs ?? []) as Array<{ id: string; entidad_id: string | null; periodo_inicio: string; periodo_fin: string; fecha_pago: string; estado: string }>) {
    out.push({
      origen: 'oficina',
      periodo_id: String(o.id),
      entidad_id: o.entidad_id ?? null,
      fecha: String(o.fecha_pago ?? o.periodo_fin).slice(0, 10),
      descripcion: `Nómina de oficina · ${o.periodo_inicio} al ${o.periodo_fin}`,
      estado: o.estado,
    });
  }
  return out;
}

async function calcularAsientoPeriodo(db: SupabaseClient, p: PeriodoAprobado): Promise<AsientoNomina> {
  const t = totalesAsientoVacios();
  if (p.origen === 'obra') {
    const { data } = await db
      .from('ci_nomina_obra_items')
      .select('tipo, total_ves, salario_basico_ves, cesta_ves, snapshot')
      .eq('periodo_id', p.periodo_id);
    for (const it of (data ?? []) as Array<Record<string, unknown>>) {
      if (it.tipo !== 'semanal') continue;
      acumularItemObra(t, it as never);
    }
  } else {
    const { data } = await db
      .from('rrhh_nomina_oficina_items')
      .select('salario_periodo_ves, cestaticket_ves, complemento_ves, neto_ves, snapshot')
      .eq('periodo_id', p.periodo_id);
    for (const it of (data ?? []) as Array<Record<string, unknown>>) acumularItemOficina(t, it as never);
  }
  const plan = await cargarPlanCuentas(db, p.entidad_id);
  // Si la nómina pertenece a un grupo, la cuenta de nómina por pagar es la del grupo.
  try {
    const tabla = p.origen === 'obra' ? 'ci_nomina_obra_periodos' : 'rrhh_nomina_oficina_periodos';
    const { data: per } = await db.from(tabla).select('grupo_id').eq('id', p.periodo_id).maybeSingle();
    const grupoId = (per as { grupo_id?: string | null } | null)?.grupo_id;
    if (grupoId) {
      const { data: g } = await db.from('rrhh_grupos_nomina').select('cuenta_nomina_por_pagar').eq('id', grupoId).maybeSingle();
      const cuenta = String((g as { cuenta_nomina_por_pagar?: string } | null)?.cuenta_nomina_por_pagar ?? '').trim();
      if (cuenta) {
        const np = plan.find((c) => c.clave === 'nomina_por_pagar');
        if (np) np.codigo = cuenta;
      }
    }
  } catch {
    // Sin columna grupo_id (migración 466 pendiente): se usa la cuenta del plan.
  }
  return construirAsientoNomina(redondearTotales(t), plan);
}

/**
 * Genera (o actualiza) el asiento de cada nómina aprobada o pagada que aún no lo tiene o cuyo estado cambió.
 * No toca las nóminas: solo escribe en rrhh_asientos_nomina.
 */
export async function sincronizarAsientos(db: SupabaseClient, actorId?: string | null): Promise<{ generados: number }> {
  const periodos = await periodosAprobados(db);
  const { data: existentes, error } = await db.from('rrhh_asientos_nomina').select('origen, periodo_id, estado_nomina, numero, tipo');
  if (error) throw new Error(faltaMigracion463(error.message) ? HINT_463 : error.message);
  const ex = new Map(
    ((existentes ?? []) as Array<{ origen: string; periodo_id: string; estado_nomina: string | null; tipo?: string | null }>)
      .filter((e) => (e.tipo ?? 'aprobacion') === 'aprobacion')
      .map((e) => [
      `${e.origen}:${e.periodo_id}`,
      e,
    ]),
  );
  let numero = Math.max(0, ...((existentes ?? []) as Array<{ numero: number | null }>).map((e) => Number(e.numero) || 0));
  let generados = 0;
  // Orden cronológico para numerar.
  const orden = [...periodos].sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0));
  for (const p of orden) {
    const prev = ex.get(`${p.origen}:${p.periodo_id}`);
    if (prev && prev.estado_nomina === p.estado) continue;
    const a = await calcularAsientoPeriodo(db, p);
    if (!prev) numero += 1;
    const fila = {
      origen: p.origen,
      periodo_id: p.periodo_id,
      entidad_id: p.entidad_id,
      fecha: p.fecha,
      descripcion: p.descripcion,
      estado_nomina: p.estado,
      total_debe_ves: a.totalDebe,
      total_haber_ves: a.totalHaber,
      lineas: a.lineas,
      tipo: 'aprobacion',
      generado_por: actorId ?? null,
      updated_at: new Date().toISOString(),
      ...(prev ? {} : { numero }),
    };
    const { error: eUp } = await db.from('rrhh_asientos_nomina').upsert(fila as never, { onConflict: 'origen,periodo_id,tipo' });
    if (eUp) throw new Error(eUp.message);
    generados += 1;
  }
  return { generados };
}

export async function listarAsientos(
  db: SupabaseClient,
  f: { entidadId?: string | null; desde?: string | null; hasta?: string | null } = {},
): Promise<AsientoGuardado[]> {
  let q = db.from('rrhh_asientos_nomina').select('*').order('fecha', { ascending: false }).limit(1000);
  if (f.entidadId) q = q.eq('entidad_id', f.entidadId);
  if (f.desde) q = q.gte('fecha', f.desde);
  if (f.hasta) q = q.lte('fecha', f.hasta);
  const { data, error } = await q;
  if (error) throw new Error(faltaMigracion463(error.message) ? HINT_463 : error.message);
  const { data: ents } = await db.from('ci_entidades').select('id, nombre');
  const nombres = new Map(((ents ?? []) as Array<{ id: string; nombre: string }>).map((e) => [String(e.id), e.nombre]));
  return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
    id: String(r.id),
    origen: r.origen as OrigenNomina,
    periodo_id: String(r.periodo_id),
    entidad_id: r.entidad_id ? String(r.entidad_id) : null,
    entidad_nombre: r.entidad_id ? nombres.get(String(r.entidad_id)) ?? null : null,
    numero: r.numero == null ? null : Number(r.numero),
    tipo: r.tipo === 'pago' ? 'pago' : 'aprobacion',
    fecha: String(r.fecha).slice(0, 10),
    descripcion: String(r.descripcion ?? ''),
    estado_nomina: r.estado_nomina ? String(r.estado_nomina) : null,
    total_debe_ves: Number(r.total_debe_ves) || 0,
    total_haber_ves: Number(r.total_haber_ves) || 0,
    lineas: Array.isArray(r.lineas) ? (r.lineas as LineaAsiento[]) : [],
    generado_at: String(r.generado_at ?? ''),
  }));
}

export type PagoNomina = {
  origen: OrigenNomina;
  periodo_id: string;
  entidad_id: string | null;
  fecha_pago: string;
  instrumento: string;
  referencia: string | null;
  monto_ves: number;
};

/**
 * Registra el pago de una nómina aprobada o pagada y genera el asiento de pago
 * (Debe 2.4.01 Nómina por pagar, Haber 1.1.02 Bancos) por el neto del asiento de aprobación.
 */
export async function registrarPagoNomina(
  db: SupabaseClient,
  p: { origen: OrigenNomina; periodoId: string; fechaPago: string; instrumento: string; referencia?: string | null; actorId?: string | null },
): Promise<PagoNomina> {
  await sincronizarAsientos(db, p.actorId);
  const { data: ap, error } = await db
    .from('rrhh_asientos_nomina')
    .select('*')
    .eq('origen', p.origen)
    .eq('periodo_id', p.periodoId)
    .eq('tipo', 'aprobacion')
    .maybeSingle();
  if (error) throw new Error(faltaMigracion463(error.message) ? HINT_463 : error.message);
  if (!ap) throw new Error('La nómina no está aprobada o no tiene asiento de aprobación.');
  const a = ap as Record<string, unknown>;
  const lineas = Array.isArray(a.lineas) ? (a.lineas as LineaAsiento[]) : [];
  const monto = lineas.find((l) => l.clave === 'nomina_por_pagar')?.haber ?? 0;
  const entidadId = a.entidad_id ? String(a.entidad_id) : null;
  const fila = {
    origen: p.origen,
    periodo_id: p.periodoId,
    entidad_id: entidadId,
    fecha_pago: p.fechaPago,
    instrumento: p.instrumento.slice(0, 200),
    referencia: p.referencia ? p.referencia.slice(0, 120) : null,
    monto_ves: monto,
    registrado_por: p.actorId ?? null,
    updated_at: new Date().toISOString(),
  };
  const { error: eP } = await db.from('rrhh_pagos_nomina').upsert(fila as never, { onConflict: 'origen,periodo_id' });
  if (eP) throw new Error(eP.message);

  const { construirAsientoPagoNomina } = await import('@/lib/nomina/asientoNomina');
  const plan = await cargarPlanCuentas(db, entidadId);
  const pago = construirAsientoPagoNomina(monto, plan);
  const { data: nums } = await db.from('rrhh_asientos_nomina').select('numero, origen, periodo_id, tipo');
  const lista = (nums ?? []) as Array<{ numero: number | null; origen: string; periodo_id: string; tipo: string }>;
  const ya = lista.find((x) => x.origen === p.origen && x.periodo_id === p.periodoId && x.tipo === 'pago');
  const numero = ya?.numero ?? Math.max(0, ...lista.map((x) => Number(x.numero) || 0)) + 1;
  const { error: eA } = await db.from('rrhh_asientos_nomina').upsert(
    {
      origen: p.origen,
      periodo_id: p.periodoId,
      tipo: 'pago',
      entidad_id: entidadId,
      numero,
      fecha: p.fechaPago,
      descripcion: `Pago de nómina · ${p.instrumento}${p.referencia ? ` · ref. ${p.referencia}` : ''}`,
      estado_nomina: 'pagado',
      total_debe_ves: pago.totalDebe,
      total_haber_ves: pago.totalHaber,
      lineas: pago.lineas,
      generado_por: p.actorId ?? null,
      updated_at: new Date().toISOString(),
    } as never,
    { onConflict: 'origen,periodo_id,tipo' },
  );
  if (eA) throw new Error(eA.message);
  return {
    origen: p.origen,
    periodo_id: p.periodoId,
    entidad_id: entidadId,
    fecha_pago: p.fechaPago,
    instrumento: fila.instrumento,
    referencia: fila.referencia,
    monto_ves: monto,
  };
}

/** Neto por trabajador de una nómina guardada, para la lista de neto a pagar. */
export async function netoPorTrabajador(
  db: SupabaseClient,
  origen: OrigenNomina,
  periodoId: string,
): Promise<Array<{ nombre: string; cedula: string; neto_ves: number; neto_usd: number }>> {
  if (origen === 'oficina') {
    const { data } = await db
      .from('rrhh_nomina_oficina_items')
      .select('nombre, cedula, neto_ves, neto_usd')
      .eq('periodo_id', periodoId)
      .order('nombre');
    return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
      nombre: String(r.nombre ?? ''),
      cedula: String(r.cedula ?? ''),
      neto_ves: Number(r.neto_ves) || 0,
      neto_usd: Number(r.neto_usd) || 0,
    }));
  }
  const { data } = await db
    .from('ci_nomina_obra_items')
    .select('empleado_id, tipo, total_ves, total_usd, snapshot')
    .eq('periodo_id', periodoId);
  const items = ((data ?? []) as Array<Record<string, unknown>>).filter((r) => r.tipo === 'semanal');
  const ids = items.map((r) => String(r.empleado_id));
  const emp = new Map<string, { nombre: string; cedula: string }>();
  if (ids.length) {
    const { data: es } = await db.from('ci_empleados').select('id, nombre_completo, cedula, documento').in('id', ids);
    for (const e of (es ?? []) as Array<Record<string, unknown>>) {
      emp.set(String(e.id), { nombre: String(e.nombre_completo ?? ''), cedula: String(e.cedula ?? e.documento ?? '') });
    }
  }
  return items
    .map((r) => {
      const s = (r.snapshot ?? {}) as Record<string, unknown>;
      const e = emp.get(String(r.empleado_id));
      return {
        nombre: e?.nombre ?? '',
        cedula: e?.cedula ?? '',
        neto_ves: Number(s.netoVes ?? r.total_ves) || 0,
        neto_usd: Number(s.netoUsd ?? r.total_usd) || 0,
      };
    })
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

/**
 * Genera el asiento de aprobación de UNA nómina en el momento en que se aprueba.
 * Si la migración 463 no está aplicada, no bloquea la aprobación: devuelve el aviso.
 */
export async function generarAsientoAlAprobar(
  db: SupabaseClient,
  origen: OrigenNomina,
  periodoId: string,
  actorId?: string | null,
): Promise<{ ok: boolean; numero?: number | null; aviso?: string }> {
  try {
    const periodos = await periodosAprobados(db);
    const p = periodos.find((x) => x.origen === origen && x.periodo_id === periodoId);
    if (!p) return { ok: false, aviso: 'La nómina no está aprobada; no se generó el asiento.' };
    const { data: existentes, error } = await db.from('rrhh_asientos_nomina').select('origen, periodo_id, numero, tipo');
    if (error) return { ok: false, aviso: faltaMigracion463(error.message) ? HINT_463 : error.message };
    const filas = (existentes ?? []) as Array<{ origen: string; periodo_id: string; numero: number | null; tipo?: string | null }>;
    const prev = filas.find((e) => e.origen === origen && String(e.periodo_id) === periodoId && (e.tipo ?? 'aprobacion') === 'aprobacion');
    const numero = prev?.numero ?? Math.max(0, ...filas.map((e) => Number(e.numero) || 0)) + 1;
    const a = await calcularAsientoPeriodo(db, p);
    const fila = {
      origen: p.origen,
      periodo_id: p.periodo_id,
      entidad_id: p.entidad_id,
      fecha: p.fecha,
      descripcion: p.descripcion,
      estado_nomina: p.estado,
      total_debe_ves: a.totalDebe,
      total_haber_ves: a.totalHaber,
      lineas: a.lineas,
      tipo: 'aprobacion',
      numero,
      generado_por: actorId ?? null,
      updated_at: new Date().toISOString(),
    };
    const { error: eUp } = await db.from('rrhh_asientos_nomina').upsert(fila as never, { onConflict: 'origen,periodo_id,tipo' });
    if (eUp) return { ok: false, aviso: eUp.message };
    return { ok: true, numero };
  } catch (e) {
    return { ok: false, aviso: e instanceof Error ? e.message : 'No se pudo generar el asiento.' };
  }
}
