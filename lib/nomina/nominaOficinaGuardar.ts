import type { SupabaseClient } from '@supabase/supabase-js';
import { calcularNominaOficina, type NominaOficinaRespuesta } from '@/lib/nomina/nominaOficinaServer';
import { esFrecuenciaOficina, type FrecuenciaNominaOficina } from '@/lib/nomina/nominaOficinaPeriodo';

export type EstadoNominaOficina = 'borrador' | 'calculado' | 'aprobado' | 'pagado';

export const MIGRACION_434_MSG =
  'Falta aplicar la migración 434 (nómina de oficina guardada) en Supabase.';

export function esMigracion434Pendiente(message: string | undefined): boolean {
  const m = (message ?? '').toLowerCase();
  return m.includes('rrhh_nomina_oficina') && (m.includes('does not exist') || m.includes('schema cache') || m.includes('could not find'));
}

export type PeriodoGuardadoOficina = {
  id: string;
  entidad_id: string | null;
  entidad_nombre: string | null;
  frecuencia: FrecuenciaNominaOficina;
  periodo_inicio: string;
  periodo_fin: string;
  fecha_pago: string;
  clave: string;
  tasa_bcv_pago: number;
  tasa_bcv_fecha: string | null;
  estado: EstadoNominaOficina;
  totales: NominaOficinaRespuesta['totales'] | Record<string, never>;
  guardado_at: string | null;
  aprobado_at: string | null;
  pagado_at: string | null;
  updated_at: string;
};

const SEL =
  'id, entidad_id, frecuencia, periodo_inicio, periodo_fin, fecha_pago, clave, tasa_bcv_pago, tasa_bcv_fecha, estado, totales, guardado_at, aprobado_at, pagado_at, updated_at';

function congelado(estado: string): boolean {
  return estado === 'aprobado' || estado === 'pagado';
}

async function nombresEntidades(db: SupabaseClient): Promise<Map<string, string>> {
  const { data } = await db.from('ci_entidades').select('id,nombre').limit(500);
  return new Map(((data ?? []) as Array<{ id: string; nombre: string | null }>).map((e) => [e.id, e.nombre ?? '']));
}

function mapPeriodo(r: Record<string, unknown>, ent: Map<string, string>): PeriodoGuardadoOficina {
  const eid = (r.entidad_id as string | null) ?? null;
  return {
    id: String(r.id),
    entidad_id: eid,
    entidad_nombre: eid ? ent.get(eid) ?? null : null,
    frecuencia: (esFrecuenciaOficina(r.frecuencia) ? r.frecuencia : 'semanal') as FrecuenciaNominaOficina,
    periodo_inicio: String(r.periodo_inicio),
    periodo_fin: String(r.periodo_fin),
    fecha_pago: String(r.fecha_pago),
    clave: String(r.clave),
    tasa_bcv_pago: Number(r.tasa_bcv_pago),
    tasa_bcv_fecha: (r.tasa_bcv_fecha as string | null) ?? null,
    estado: String(r.estado ?? 'borrador') as EstadoNominaOficina,
    totales: (r.totales ?? {}) as PeriodoGuardadoOficina['totales'],
    guardado_at: (r.guardado_at as string | null) ?? null,
    aprobado_at: (r.aprobado_at as string | null) ?? null,
    pagado_at: (r.pagado_at as string | null) ?? null,
    updated_at: String(r.updated_at ?? ''),
  };
}

function filtrarEntidad<T extends { eq: (c: string, v: string) => T; is: (c: string, v: null) => T }>(q: T, entidadId: string | null): T {
  return entidadId ? q.eq('entidad_id', entidadId) : q.is('entidad_id', null);
}

export async function buscarPeriodoGuardado(
  db: SupabaseClient,
  k: { entidadId: string | null; frecuencia: string; inicio: string },
): Promise<PeriodoGuardadoOficina | null> {
  let q = db
    .from('rrhh_nomina_oficina_periodos')
    .select(SEL)
    .eq('frecuencia', k.frecuencia)
    .eq('periodo_inicio', k.inicio);
  q = filtrarEntidad(q, k.entidadId);
  const { data, error } = await q.maybeSingle();
  if (error) {
    if (esMigracion434Pendiente(error.message)) return null;
    throw new Error(error.message);
  }
  if (!data) return null;
  return mapPeriodo(data as Record<string, unknown>, await nombresEntidades(db));
}

/** Respuesta guardada (snapshot) de un período, reconstruida con el detalle por trabajador. */
export async function leerNominaGuardada(
  db: SupabaseClient,
  p: PeriodoGuardadoOficina,
): Promise<NominaOficinaRespuesta | null> {
  const { data: per } = await db.from('rrhh_nomina_oficina_periodos').select('contexto').eq('id', p.id).maybeSingle();
  const ctx = ((per as { contexto?: Record<string, unknown> } | null)?.contexto ?? {}) as Record<string, unknown>;
  const base = ctx.respuesta as NominaOficinaRespuesta | undefined;
  if (!base) return null;
  const { data: items, error } = await db
    .from('rrhh_nomina_oficina_items')
    .select('snapshot')
    .eq('periodo_id', p.id);
  if (error) throw new Error(error.message);
  const filas = ((items ?? []) as Array<{ snapshot: NominaOficinaRespuesta['filas'][number] }>).map((i) => i.snapshot);
  filas.sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es'));
  return { ...base, filas };
}

export async function guardarNominaOficina(
  db: SupabaseClient,
  opts: {
    frecuencia?: string | null;
    fecha?: string | null;
    entidadId?: string | null;
    borrador?: boolean;
    actorId?: string | null;
  },
): Promise<{ periodo: PeriodoGuardadoOficina; respuesta: NominaOficinaRespuesta }> {
  const calc = await calcularNominaOficina(db, opts);
  const entidadId = calc.entidad_id;
  const existente = await buscarPeriodoGuardado(db, {
    entidadId,
    frecuencia: calc.periodo.frecuencia,
    inicio: calc.periodo.inicio,
  });
  if (existente && congelado(existente.estado)) {
    throw new Error('Esta nómina está aprobada o pagada: los montos están congelados. Reábrala para modificarla.');
  }
  if (!(calc.tasa_bcv > 0)) throw new Error('No hay tasa BCV para el período.');

  const estado: EstadoNominaOficina = opts.borrador ? 'borrador' : 'calculado';
  const { respuestaSinFilas } = { respuestaSinFilas: { ...calc, filas: [] } };
  const row = {
    entidad_id: entidadId,
    frecuencia: calc.periodo.frecuencia,
    periodo_inicio: calc.periodo.inicio,
    periodo_fin: calc.periodo.fin,
    fecha_pago: calc.periodo.fechaPago,
    clave: calc.periodo.clave,
    tasa_bcv_pago: calc.tasa_bcv,
    tasa_bcv_fecha: /^\d{4}-\d{2}-\d{2}$/.test(calc.tasa_bcv_fecha ?? '') ? calc.tasa_bcv_fecha : null,
    estado,
    totales: calc.totales,
    contexto: { respuesta: respuestaSinFilas },
    guardado_por: opts.actorId ?? null,
    guardado_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  let periodoId: string;
  if (existente) {
    const { error } = await db.from('rrhh_nomina_oficina_periodos').update(row).eq('id', existente.id);
    if (error) throw new Error(esMigracion434Pendiente(error.message) ? MIGRACION_434_MSG : error.message);
    periodoId = existente.id;
  } else {
    const { data, error } = await db.from('rrhh_nomina_oficina_periodos').insert(row).select('id').single();
    if (error || !data) {
      const m = error?.message ?? 'No se pudo guardar la nómina.';
      throw new Error(esMigracion434Pendiente(m) ? MIGRACION_434_MSG : m);
    }
    periodoId = String((data as { id: string }).id);
  }

  const { error: eDel } = await db.from('rrhh_nomina_oficina_items').delete().eq('periodo_id', periodoId);
  if (eDel) throw new Error(eDel.message);
  const items = calc.filas.map((f) => ({
    periodo_id: periodoId,
    empleado_id: f.id,
    nombre: f.nombre,
    cedula: f.cedula,
    cargo: f.cargo,
    salario_mensual_ves: f.salario_mensual_ves ?? 0,
    salario_periodo_ves: f.calculo?.salarioPeriodoVes ?? 0,
    cestaticket_ves: f.calculo?.cestaticketVes ?? 0,
    complemento_ves: f.calculo?.complementoGarantiaVes ?? 0,
    bruto_ves: f.calculo?.brutoVes ?? 0,
    deducciones_ves: f.calculo?.deducciones.totalTrabajadorVes ?? 0,
    neto_ves: f.calculo?.netoVes ?? 0,
    neto_usd: f.calculo?.netoUsd ?? 0,
    aportes_patronales_ves: f.calculo?.deducciones.aportesPatronales.totalVes ?? 0,
    snapshot: f,
  }));
  if (items.length) {
    const { error } = await db.from('rrhh_nomina_oficina_items').insert(items);
    if (error) throw new Error(error.message);
  }
  const periodo = await buscarPeriodoGuardado(db, { entidadId, frecuencia: calc.periodo.frecuencia, inicio: calc.periodo.inicio });
  return { periodo: periodo!, respuesta: calc };
}

export async function cambiarEstadoNominaOficina(
  db: SupabaseClient,
  opts: { periodoId: string; hacia: string; esAdmin: boolean; actorId?: string | null },
): Promise<PeriodoGuardadoOficina> {
  const { data, error } = await db.from('rrhh_nomina_oficina_periodos').select(SEL).eq('id', opts.periodoId).maybeSingle();
  if (error) throw new Error(esMigracion434Pendiente(error.message) ? MIGRACION_434_MSG : error.message);
  if (!data) throw new Error('Nómina guardada no encontrada.');
  const desde = String((data as { estado?: string }).estado ?? 'borrador');
  const hacia = opts.hacia;
  const ahora = new Date().toISOString();
  const patch: Record<string, unknown> = { estado: hacia, updated_at: ahora };

  if (hacia === 'aprobado') {
    if (!['borrador', 'calculado'].includes(desde)) throw new Error(`No se puede aprobar una nómina en estado ${desde}.`);
    if (!opts.esAdmin) throw new Error('Solo un administrador (admin / super_admin) puede aprobar o cerrar la nómina.');
    patch.aprobado_por = opts.actorId ?? null;
    patch.aprobado_at = ahora;
  } else if (hacia === 'pagado') {
    if (desde !== 'aprobado') throw new Error('Solo se puede marcar pagada una nómina aprobada.');
    patch.pagado_at = ahora;
  } else if (hacia === 'calculado') {
    // Reabrir
    if (!congelado(desde)) throw new Error('La nómina no está aprobada ni pagada.');
    if (!opts.esAdmin) throw new Error('Solo un administrador (admin / super_admin) puede reabrir la nómina.');
    patch.aprobado_at = null;
    patch.aprobado_por = null;
    patch.pagado_at = null;
  } else {
    throw new Error(`Estado destino inválido: ${hacia}`);
  }
  const { error: eUp } = await db.from('rrhh_nomina_oficina_periodos').update(patch).eq('id', opts.periodoId);
  if (eUp) throw new Error(eUp.message);
  const { data: d2 } = await db.from('rrhh_nomina_oficina_periodos').select(SEL).eq('id', opts.periodoId).single();
  return mapPeriodo(d2 as Record<string, unknown>, await nombresEntidades(db));
}

export async function historialNominaOficina(
  db: SupabaseClient,
  opts: { entidadId?: string | null; limite?: number } = {},
): Promise<PeriodoGuardadoOficina[]> {
  let q = db
    .from('rrhh_nomina_oficina_periodos')
    .select(SEL)
    .order('periodo_inicio', { ascending: false })
    .limit(opts.limite ?? 60);
  if (opts.entidadId) q = q.eq('entidad_id', opts.entidadId);
  const { data, error } = await q;
  if (error) {
    if (esMigracion434Pendiente(error.message)) return [];
    throw new Error(error.message);
  }
  const ent = await nombresEntidades(db);
  return ((data ?? []) as Array<Record<string, unknown>>).map((r) => mapPeriodo(r, ent));
}

export async function periodoGuardadoPorId(db: SupabaseClient, id: string): Promise<PeriodoGuardadoOficina | null> {
  const { data, error } = await db.from('rrhh_nomina_oficina_periodos').select(SEL).eq('id', id).maybeSingle();
  if (error) {
    if (esMigracion434Pendiente(error.message)) return null;
    throw new Error(error.message);
  }
  if (!data) return null;
  return mapPeriodo(data as Record<string, unknown>, await nombresEntidades(db));
}
