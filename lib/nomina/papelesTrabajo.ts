import type { SupabaseClient } from '@supabase/supabase-js';
import { roundHalfUp2 } from '@/lib/nomina/redondeoBcv';

export type TipoPapel =
  | 'seguro_social'
  | 'paro_forzoso'
  | 'faov'
  | 'inces'
  | 'pensiones'
  | 'islr_sueldos'
  | 'islr_anual'
  | 'trabajadores_activos';

export const TIPOS_PAPEL: ReadonlyArray<{ valor: TipoPapel; etiqueta: string }> = [
  { valor: 'seguro_social', etiqueta: 'Seguro social (IVSS)' },
  { valor: 'paro_forzoso', etiqueta: 'Paro forzoso (RPE)' },
  { valor: 'faov', etiqueta: 'FAOV' },
  { valor: 'inces', etiqueta: 'INCES' },
  { valor: 'pensiones', etiqueta: 'Aporte de pensiones' },
  { valor: 'islr_sueldos', etiqueta: 'ISLR de sueldos' },
  { valor: 'islr_anual', etiqueta: 'ISLR totales del año' },
  { valor: 'trabajadores_activos', etiqueta: 'Trabajadores activos' },
];

export function esTipoPapel(v: unknown): v is TipoPapel {
  return TIPOS_PAPEL.some((t) => t.valor === v);
}

export type FilaPapel = {
  empleado_id: string;
  trabajador: string;
  cedula: string;
  semanas: number;
  base_ves: number;
  trabajador_ves: number;
  patronal_ves: number;
  total_ves: number;
};

export type PapelTrabajo = {
  tipo: TipoPapel;
  mes: string;
  entidad_id: string | null;
  filas: FilaPapel[];
  totales: { base_ves: number; trabajador_ves: number; patronal_ves: number; total_ves: number };
  notas: string[];
  pago: Record<string, unknown> | null;
};

type Acum = FilaPapel & { periodos: Set<string> };

const n = (v: unknown) => {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
};

function lunesDelMes(mes: string): number {
  const [y, m] = mes.split('-').map(Number);
  let c = 0;
  const d = new Date(Date.UTC(y, m - 1, 1));
  while (d.getUTCMonth() === m - 1) {
    if (d.getUTCDay() === 1) c += 1;
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return c;
}

type ItemNorm = {
  empleado_id: string;
  periodo: string;
  salarioNormal: number;
  baseIvss: number;
  baseRpe: number;
  baseFaov: number;
  basePensiones: number;
  ivssT: number;
  rpeT: number;
  faovT: number;
  islr: number;
  ivssP: number;
  rpeP: number;
  faovP: number;
  incesP: number;
  pensionesP: number;
};

function desdeObra(s: Record<string, unknown>): Omit<ItemNorm, 'empleado_id' | 'periodo'> {
  const d = (s.deducciones ?? {}) as Record<string, unknown>;
  const p = (d.aportesPatronales ?? {}) as Record<string, unknown>;
  return {
    salarioNormal: n(d.salarioNormalVes ?? s.asignacionesSalarialesVes),
    baseIvss: n(d.baseIvssVes),
    baseRpe: n(d.baseRpeVes),
    baseFaov: n(d.baseFaovVes),
    basePensiones: n(d.basePensionesVes),
    ivssT: n(d.ivssVes),
    rpeT: n(d.rpeVes),
    faovT: n(d.faovVes),
    islr: n(d.islrVes),
    ivssP: n(p.ivssVes),
    rpeP: n(p.rpeVes),
    faovP: n(p.faovVes),
    incesP: n(p.incesVes),
    pensionesP: n(p.pensionesVes),
  };
}

async function itemsDelRango(
  db: SupabaseClient,
  desde: string,
  hasta: string,
  entidadId: string | null,
): Promise<ItemNorm[]> {
  const out: ItemNorm[] = [];
  const { data: pros } = await db.from('ci_proyectos').select('id, entidad_id');
  const entProy = new Map(((pros ?? []) as Array<{ id: string; entidad_id: string | null }>).map((p) => [String(p.id), p.entidad_id]));
  const { data: per } = await db
    .from('ci_nomina_obra_periodos')
    .select('id, proyecto_id, semana_fin, estado')
    .in('estado', ['aprobado', 'pagado'])
    .gte('semana_fin', desde)
    .lte('semana_fin', hasta);
  const periodos = ((per ?? []) as Array<{ id: string; proyecto_id: string; semana_fin: string }>).filter(
    (p) => !entidadId || entProy.get(String(p.proyecto_id)) === entidadId,
  );
  const ids = periodos.map((p) => String(p.id));
  if (ids.length) {
    const { data: its } = await db.from('ci_nomina_obra_items').select('periodo_id, empleado_id, tipo, snapshot').in('periodo_id', ids);
    for (const it of (its ?? []) as Array<{ periodo_id: string; empleado_id: string; tipo: string; snapshot: Record<string, unknown> | null }>) {
      if (it.tipo !== 'semanal') continue;
      out.push({ empleado_id: String(it.empleado_id), periodo: 'o' + it.periodo_id, ...desdeObra((it.snapshot ?? {}) as Record<string, unknown>) });
    }
  }
  let q = db
    .from('rrhh_nomina_oficina_periodos')
    .select('id, entidad_id, fecha_pago, estado')
    .in('estado', ['aprobado', 'pagado'])
    .gte('fecha_pago', desde)
    .lte('fecha_pago', hasta);
  if (entidadId) q = q.eq('entidad_id', entidadId);
  const { data: ofp } = await q;
  const ofIds = ((ofp ?? []) as Array<{ id: string }>).map((p) => String(p.id));
  if (ofIds.length) {
    const { data: its } = await db.from('rrhh_nomina_oficina_items').select('periodo_id, empleado_id, snapshot').in('periodo_id', ofIds);
    for (const it of (its ?? []) as Array<{ periodo_id: string; empleado_id: string; snapshot: Record<string, unknown> | null }>) {
      const f = (it.snapshot ?? {}) as Record<string, unknown>;
      const c = (f.calculo ?? {}) as Record<string, unknown>;
      out.push({ empleado_id: String(it.empleado_id), periodo: 'f' + it.periodo_id, ...desdeObra(c) });
    }
  }
  return out;
}

export async function generarPapelTrabajo(
  db: SupabaseClient,
  opts: { tipo: TipoPapel; mes: string; entidadId?: string | null },
): Promise<PapelTrabajo> {
  const mes = opts.mes;
  const entidadId = opts.entidadId ?? null;
  const anio = mes.slice(0, 4);
  const anual = opts.tipo === 'islr_anual';
  const desde = anual ? `${anio}-01-01` : `${mes}-01`;
  const hasta = anual ? `${anio}-12-31` : `${mes}-31`;
  const notas: string[] = [];

  const acum = new Map<string, Acum>();
  const get = (id: string) => {
    if (!acum.has(id)) {
      acum.set(id, {
        empleado_id: id,
        trabajador: '',
        cedula: '',
        semanas: 0,
        base_ves: 0,
        trabajador_ves: 0,
        patronal_ves: 0,
        total_ves: 0,
        periodos: new Set(),
      });
    }
    return acum.get(id)!;
  };

  if (opts.tipo === 'trabajadores_activos') {
    let q = db.from('ci_empleados').select('id, nombre_completo, cedula, documento, estatus, entidad_id').limit(5000);
    if (entidadId) q = q.eq('entidad_id', entidadId);
    const { data } = await q;
    for (const e of (data ?? []) as Array<Record<string, unknown>>) {
      const st = String(e.estatus ?? '').toLowerCase();
      if (!(st === 'contratado' || st === 'activo' || st === 'en_obra')) continue;
      const a = get(String(e.id));
      a.trabajador = String(e.nombre_completo ?? '');
      a.cedula = String(e.cedula ?? e.documento ?? '');
    }
    notas.push('Trabajadores con ficha en estado contratado, activo o en obra.');
  } else {
    const items = await itemsDelRango(db, desde, hasta, entidadId);
    for (const it of items) {
      const a = get(it.empleado_id);
      a.periodos.add(it.periodo);
      switch (opts.tipo) {
        case 'seguro_social':
          a.base_ves += it.baseIvss;
          a.trabajador_ves += it.ivssT;
          a.patronal_ves += it.ivssP;
          break;
        case 'paro_forzoso':
          a.base_ves += it.baseRpe;
          a.trabajador_ves += it.rpeT;
          a.patronal_ves += it.rpeP;
          break;
        case 'faov':
          a.base_ves += it.baseFaov;
          a.trabajador_ves += it.faovT;
          a.patronal_ves += it.faovP;
          break;
        case 'inces':
          a.base_ves += it.salarioNormal;
          a.patronal_ves += it.incesP;
          break;
        case 'pensiones':
          a.base_ves += it.basePensiones;
          a.patronal_ves += it.pensionesP;
          break;
        case 'islr_sueldos':
        case 'islr_anual':
          a.base_ves += it.salarioNormal;
          a.trabajador_ves += it.islr;
          break;
      }
    }
    if (opts.tipo === 'seguro_social' || opts.tipo === 'paro_forzoso') {
      notas.push(`Lunes del mes: ${lunesDelMes(mes)}. La cotización semanal se calcula por cada lunes del período.`);
    }
    notas.push('Incluye nóminas de obra y de oficina aprobadas o pagadas del período.');
  }

  const ids = Array.from(acum.keys());
  if (ids.length && opts.tipo !== 'trabajadores_activos') {
    for (let i = 0; i < ids.length; i += 200) {
      const { data } = await db.from('ci_empleados').select('id, nombre_completo, cedula, documento').in('id', ids.slice(i, i + 200));
      for (const e of (data ?? []) as Array<Record<string, unknown>>) {
        const a = acum.get(String(e.id));
        if (a) {
          a.trabajador = String(e.nombre_completo ?? '');
          a.cedula = String(e.cedula ?? e.documento ?? '');
        }
      }
    }
  }

  const filas: FilaPapel[] = Array.from(acum.values())
    .map((a) => ({
      empleado_id: a.empleado_id,
      trabajador: a.trabajador,
      cedula: a.cedula,
      semanas: a.periodos.size,
      base_ves: roundHalfUp2(a.base_ves),
      trabajador_ves: roundHalfUp2(a.trabajador_ves),
      patronal_ves: roundHalfUp2(a.patronal_ves),
      total_ves: roundHalfUp2(a.trabajador_ves + a.patronal_ves),
    }))
    .sort((a, b) => a.trabajador.localeCompare(b.trabajador, 'es'));
  const tot = filas.reduce(
    (t, f) => ({
      base_ves: t.base_ves + f.base_ves,
      trabajador_ves: t.trabajador_ves + f.trabajador_ves,
      patronal_ves: t.patronal_ves + f.patronal_ves,
      total_ves: t.total_ves + f.total_ves,
    }),
    { base_ves: 0, trabajador_ves: 0, patronal_ves: 0, total_ves: 0 },
  );

  let pago: Record<string, unknown> | null = null;
  if (!['islr_anual', 'trabajadores_activos'].includes(opts.tipo)) {
    let q = db.from('rrhh_papeles_trabajo_pagos').select('*').eq('mes', mes).eq('tipo', opts.tipo);
    q = entidadId ? q.eq('entidad_id', entidadId) : q.is('entidad_id', null);
    const { data } = await q.maybeSingle();
    pago = (data as Record<string, unknown> | null) ?? null;
  }

  return {
    tipo: opts.tipo,
    mes,
    entidad_id: entidadId,
    filas,
    totales: {
      base_ves: roundHalfUp2(tot.base_ves),
      trabajador_ves: roundHalfUp2(tot.trabajador_ves),
      patronal_ves: roundHalfUp2(tot.patronal_ves),
      total_ves: roundHalfUp2(tot.total_ves),
    },
    notas,
    pago,
  };
}
