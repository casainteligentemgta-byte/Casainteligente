import type { SupabaseClient } from '@supabase/supabase-js';
import { calcularParaTrabajador } from '@/lib/nomina/liquidacionServer';
import { roundHalfUp2 } from '@/lib/nomina/redondeoBcv';

export type TipoReporte =
  | 'nomina'
  | 'ivss'
  | 'faov'
  | 'inces'
  | 'costo_obra'
  | 'acumulados'
  | 'liquidaciones';

export const TIPOS_REPORTE: ReadonlyArray<{ valor: TipoReporte; etiqueta: string }> = [
  { valor: 'nomina', etiqueta: 'Nómina por período' },
  { valor: 'ivss', etiqueta: 'IVSS y RPE (Seguro Social y paro forzoso)' },
  { valor: 'faov', etiqueta: 'FAOV (BANAVIH)' },
  { valor: 'inces', etiqueta: 'INCES' },
  { valor: 'costo_obra', etiqueta: 'Costo laboral por obra' },
  { valor: 'acumulados', etiqueta: 'Prestaciones y vacaciones acumuladas' },
  { valor: 'liquidaciones', etiqueta: 'Liquidaciones pagadas' },
];

export function esTipoReporte(v: unknown): v is TipoReporte {
  return TIPOS_REPORTE.some((t) => t.valor === v);
}

export type FiltrosReporte = {
  tipo: TipoReporte;
  entidadId?: string | null;
  proyectoId?: string | null;
  desde?: string | null;
  hasta?: string | null;
  /** Lunes de la semana (período) exacto, opcional. */
  periodo?: string | null;
};

export type Columna = { clave: string; titulo: string; tipo?: 'num' | 'texto' };
export type Reporte = {
  tipo: TipoReporte;
  titulo: string;
  columnas: Columna[];
  filas: Array<Record<string, string | number | null>>;
  totales: Record<string, number>;
  notas: string[];
};

type Periodo = {
  id: string;
  proyecto_id: string;
  semana_inicio: string;
  semana_fin: string;
  tasa_bcv_pago: number;
  estado: string;
};
type Item = Record<string, unknown> & {
  id: string;
  periodo_id: string;
  empleado_id: string;
  tipo: string;
  snapshot?: Record<string, unknown> | null;
};

const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const r2 = (v: number) => roundHalfUp2(v);

async function mapaProyectos(db: SupabaseClient) {
  const { data } = await db.from('ci_proyectos').select('id, nombre, entidad_id');
  const m = new Map<string, { nombre: string; entidad_id: string | null }>();
  for (const p of (data ?? []) as Array<{ id: string; nombre: string; entidad_id: string | null }>) {
    m.set(p.id, { nombre: p.nombre, entidad_id: p.entidad_id });
  }
  return m;
}

async function mapaEmpleados(db: SupabaseClient, ids: string[]) {
  const m = new Map<string, Record<string, unknown>>();
  const unicos = Array.from(new Set(ids.filter(Boolean)));
  for (let i = 0; i < unicos.length; i += 200) {
    const { data } = await db
      .from('ci_empleados')
      .select('id, nombre_completo, cedula, documento, cargo_codigo, cargo_nombre, entidad_id, estatus')
      .in('id', unicos.slice(i, i + 200));
    for (const e of (data ?? []) as Array<Record<string, unknown>>) m.set(String(e.id), e);
  }
  return m;
}

async function cargarNomina(db: SupabaseClient, f: FiltrosReporte) {
  let q = db
    .from('ci_nomina_obra_periodos')
    .select('id, proyecto_id, semana_inicio, semana_fin, tasa_bcv_pago, estado')
    .order('semana_inicio', { ascending: true })
    .limit(2000);
  if (f.periodo) q = q.eq('semana_inicio', f.periodo);
  if (f.desde) q = q.gte('semana_fin', f.desde);
  if (f.hasta) q = q.lte('semana_inicio', f.hasta);
  if (f.proyectoId) q = q.eq('proyecto_id', f.proyectoId);
  const { data: per, error } = await q;
  if (error) throw new Error(error.message);
  const proyectos = await mapaProyectos(db);
  let periodos = (per ?? []) as Periodo[];
  if (f.entidadId) periodos = periodos.filter((p) => proyectos.get(p.proyecto_id)?.entidad_id === f.entidadId);
  const items: Item[] = [];
  const ids = periodos.map((p) => p.id);
  for (let i = 0; i < ids.length; i += 100) {
    const { data } = await db.from('ci_nomina_obra_items').select('*').in('periodo_id', ids.slice(i, i + 100));
    items.push(...((data ?? []) as Item[]));
  }
  return { periodos, items, proyectos };
}

function ded(it: Item) {
  const s = (it.snapshot ?? {}) as Record<string, unknown>;
  const d = (s.deducciones ?? {}) as Record<string, unknown>;
  const p = (d.aportesPatronales ?? {}) as Record<string, unknown>;
  return {
    salarioNormalVes: n(d.salarioNormalVes),
    baseIvssVes: n(d.baseIvssVes),
    baseFaovVes: n(d.baseFaovVes),
    ivssT: n(d.ivssVes),
    rpeT: n(d.rpeVes),
    faovT: n(d.faovVes),
    ivssP: n(p.ivssVes),
    rpeP: n(p.rpeVes),
    faovP: n(p.faovVes),
    incesP: n(p.incesVes),
    pensionesP: n(p.pensionesVes),
    lopcymatP: n(p.lopcymatVes),
    basePensiones: n(d.basePensionesVes),
    patronalVes: n(p.totalVes),
    patronalUsd: n(p.totalUsd),
  };
}

function nombreEmp(e: Record<string, unknown> | undefined) {
  return String(e?.nombre_completo ?? '');
}
function cedulaEmp(e: Record<string, unknown> | undefined) {
  return String(e?.cedula ?? e?.documento ?? '');
}

function totalesDe(filas: Reporte['filas'], columnas: Columna[]) {
  const t: Record<string, number> = {};
  for (const c of columnas) {
    if (c.tipo !== 'num') continue;
    t[c.clave] = r2(filas.reduce((a, f) => a + n(f[c.clave]), 0));
  }
  return t;
}

async function generarReporteBase(db: SupabaseClient, f: FiltrosReporte): Promise<Reporte> {
  if (f.tipo === 'acumulados') return reporteAcumulados(db, f);
  if (f.tipo === 'liquidaciones') return reporteLiquidaciones(db, f);

  const { periodos, items, proyectos } = await cargarNomina(db, f);
  const perPorId = new Map(periodos.map((p) => [p.id, p]));
  const emps = await mapaEmpleados(db, items.map((i) => i.empleado_id));
  const semanales = items.filter((i) => i.tipo === 'semanal');
  const obra = (pid: string) => proyectos.get(pid)?.nombre ?? '';

  if (f.tipo === 'nomina') {
    const columnas: Columna[] = [
      { clave: 'semana', titulo: 'Semana' },
      { clave: 'obra', titulo: 'Obra' },
      { clave: 'estado', titulo: 'Estado' },
      { clave: 'trabajador', titulo: 'Trabajador' },
      { clave: 'cedula', titulo: 'Cédula' },
      { clave: 'oficio', titulo: 'Oficio' },
      { clave: 'dias_laborados', titulo: 'Días laborados', tipo: 'num' },
      { clave: 'dias_pagados', titulo: 'Días pagados', tipo: 'num' },
      { clave: 'diario_ves', titulo: 'Salario diario tabulador (Bs.)', tipo: 'num' },
      { clave: 'salario_basico_ves', titulo: 'Salario básico (Bs.)', tipo: 'num' },
      { clave: 'bruto_usd', titulo: 'Bruto USD', tipo: 'num' },
      { clave: 'deducciones_usd', titulo: 'Deducciones USD', tipo: 'num' },
      { clave: 'neto_usd', titulo: 'Neto USD', tipo: 'num' },
      { clave: 'neto_ves', titulo: 'Neto Bs.', tipo: 'num' },
    ];
    const filas = semanales.map((it) => {
      const p = perPorId.get(it.periodo_id)!;
      const e = emps.get(it.empleado_id);
      const s = (it.snapshot ?? {}) as Record<string, unknown>;
      const d = (s.deducciones ?? {}) as Record<string, unknown>;
      return {
        semana: `${p.semana_inicio} — ${p.semana_fin}`,
        obra: obra(p.proyecto_id),
        estado: p.estado,
        trabajador: nombreEmp(e),
        cedula: cedulaEmp(e),
        oficio: [it.oficio_codigo, it.oficio_denominacion].filter(Boolean).join(' '),
        dias_laborados: n(it.dias_laborados),
        dias_pagados: n(it.dias_pagados),
        diario_ves: n(it.diario_ves),
        salario_basico_ves: n(it.salario_basico_ves),
        bruto_usd: n(it.bruto_usd ?? it.total_usd),
        deducciones_usd: n(d.totalTrabajadorUsd),
        neto_usd: n(it.neto_usd ?? it.total_usd),
        neto_ves: n(it.neto_ves ?? it.total_ves),
      };
    });
    return {
      tipo: f.tipo,
      titulo: 'Nómina por período',
      columnas,
      filas,
      totales: totalesDe(filas, columnas),
      notas: ['Una fila por trabajador y semana. El salario diario es el del tabulador según el cargo.'],
    };
  }

  if (f.tipo === 'ivss' || f.tipo === 'faov' || f.tipo === 'inces') {
    // Acumulado por trabajador en el rango (los portales TIUNA / BANAVIH se cargan por trabajador y mes).
    type Acc = Record<string, number> & { semanas: number };
    const acc = new Map<string, Acc>();
    for (const it of semanales) {
      const a =
        acc.get(it.empleado_id) ??
        ({
          semanas: 0,
          salarioNormalVes: 0,
          baseIvssVes: 0,
          baseFaovVes: 0,
          ivssT: 0,
          rpeT: 0,
          faovT: 0,
          ivssP: 0,
          rpeP: 0,
          faovP: 0,
          incesP: 0,
          pensionesP: 0,
          lopcymatP: 0,
          basePensiones: 0,
        } as unknown as Acc);
      const d = ded(it);
      a.semanas += 1;
      for (const k of ['salarioNormalVes', 'baseIvssVes', 'baseFaovVes', 'ivssT', 'rpeT', 'faovT', 'ivssP', 'rpeP', 'faovP', 'incesP', 'pensionesP', 'lopcymatP', 'basePensiones'] as const) {
        a[k] = n(a[k]) + d[k];
      }
      acc.set(it.empleado_id, a);
    }
    const base: Columna[] = [
      { clave: 'cedula', titulo: 'Cédula' },
      { clave: 'trabajador', titulo: 'Trabajador' },
      { clave: 'semanas', titulo: 'Semanas', tipo: 'num' },
    ];
    let columnas: Columna[];
    let titulo: string;
    let notas: string[];
    if (f.tipo === 'ivss') {
      titulo = 'Aportes IVSS y RPE por trabajador';
      columnas = [
        ...base,
        { clave: 'salario_normal_ves', titulo: 'Salario normal (Bs.)', tipo: 'num' },
        { clave: 'base_ivss_ves', titulo: 'Salario cotizable (Bs.)', tipo: 'num' },
        { clave: 'ivss_trabajador', titulo: 'IVSS trabajador (Bs.)', tipo: 'num' },
        { clave: 'ivss_patronal', titulo: 'IVSS patrono (Bs.)', tipo: 'num' },
        { clave: 'rpe_trabajador', titulo: 'RPE trabajador (Bs.)', tipo: 'num' },
        { clave: 'rpe_patronal', titulo: 'RPE patrono (Bs.)', tipo: 'num' },
        { clave: 'total', titulo: 'Total IVSS + RPE (Bs.)', tipo: 'num' },
      ];
      notas = [
        'Resumen para preparar la facturación del TIUNA: un renglón por trabajador con el salario cotizable acumulado del rango.',
        'Topes semanales: IVSS 5 salarios mínimos × 12 ÷ 52 y RPE 10 salarios mínimos × 12 ÷ 52, por cada semana (lunes) del período.',
      ];
    } else if (f.tipo === 'faov') {
      titulo = 'Aportes FAOV por trabajador';
      columnas = [
        ...base,
        { clave: 'base_faov_ves', titulo: 'Salario base FAOV (Bs.)', tipo: 'num' },
        { clave: 'faov_trabajador', titulo: 'FAOV trabajador 1% (Bs.)', tipo: 'num' },
        { clave: 'faov_patronal', titulo: 'FAOV patrono 2% (Bs.)', tipo: 'num' },
        { clave: 'total', titulo: 'Total FAOV (Bs.)', tipo: 'num' },
      ];
      notas = ['Resumen para preparar la declaración en el portal del BANAVIH: un renglón por trabajador.', 'Base FAOV: salario integral (salario normal + alícuotas de utilidades y bono vacacional), sin tope.'];
    } else {
      titulo = 'Aporte INCES por trabajador';
      columnas = [
        ...base,
        { clave: 'salario_normal_ves', titulo: 'Salario normal (Bs.)', tipo: 'num' },
        { clave: 'inces_patronal', titulo: 'INCES patrono 2% (Bs.)', tipo: 'num' },
        { clave: 'pensiones_base', titulo: 'Base contribución pensiones (Bs.)', tipo: 'num' },
        { clave: 'pensiones_patronal', titulo: 'Contribución pensiones 9% patrono (Bs.)', tipo: 'num' },
        { clave: 'lopcymat_patronal', titulo: 'LOPCYMAT patrono (Bs.)', tipo: 'num' },
      ];
      notas = [
        'INCES patronal: 2% del salario normal pagado, si la entidad empleadora tiene el mínimo de trabajadores configurado (5). La retención de 0,5% al trabajador se aplica al pagar utilidades.',
        'Contribución especial de pensiones: 9% patronal sobre salario + bonos no salariales (cesta ticket y complemento), con mínimo por trabajador igual al ingreso mínimo integral. No se descuenta al trabajador.',
      ];
    }
    const filas = Array.from(acc.entries()).map(([id, a]) => {
      const e = emps.get(id);
      const fila: Record<string, string | number | null> = {
        cedula: cedulaEmp(e),
        trabajador: nombreEmp(e),
        semanas: a.semanas,
        salario_normal_ves: r2(a.salarioNormalVes),
        base_ivss_ves: r2(a.baseIvssVes),
        base_faov_ves: r2(a.baseFaovVes),
        ivss_trabajador: r2(a.ivssT),
        ivss_patronal: r2(a.ivssP),
        rpe_trabajador: r2(a.rpeT),
        rpe_patronal: r2(a.rpeP),
        faov_trabajador: r2(a.faovT),
        faov_patronal: r2(a.faovP),
        inces_patronal: r2(a.incesP),
        pensiones_base: r2(a.basePensiones),
        pensiones_patronal: r2(a.pensionesP),
        lopcymat_patronal: r2(a.lopcymatP),
      };
      fila.total =
        f.tipo === 'ivss'
          ? r2(a.ivssT + a.ivssP + a.rpeT + a.rpeP)
          : r2(a.faovT + a.faovP);
      return fila;
    });
    filas.sort((a, b) => String(a.trabajador).localeCompare(String(b.trabajador)));
    return { tipo: f.tipo, titulo, columnas, filas, totales: totalesDe(filas, columnas), notas };
  }

  // costo_obra
  const columnas: Columna[] = [
    { clave: 'obra', titulo: 'Obra' },
    { clave: 'semanas', titulo: 'Semanas', tipo: 'num' },
    { clave: 'trabajadores', titulo: 'Trabajadores', tipo: 'num' },
    { clave: 'bruto_usd', titulo: 'Bruto USD', tipo: 'num' },
    { clave: 'neto_usd', titulo: 'Neto USD', tipo: 'num' },
    { clave: 'aportes_patronales_usd', titulo: 'Aportes patronales USD', tipo: 'num' },
    { clave: 'costo_usd', titulo: 'Costo laboral USD', tipo: 'num' },
    { clave: 'costo_ves', titulo: 'Costo laboral Bs.', tipo: 'num' },
    { clave: 'liquidaciones_usd', titulo: 'Liquidaciones pagadas USD', tipo: 'num' },
  ];
  type C = { semanas: Set<string>; trabajadores: Set<string>; bruto: number; neto: number; patUsd: number; costoVes: number; liq: number };
  const porObra = new Map<string, C>();
  for (const it of items) {
    const p = perPorId.get(it.periodo_id);
    if (!p) continue;
    const c = porObra.get(p.proyecto_id) ?? { semanas: new Set(), trabajadores: new Set(), bruto: 0, neto: 0, patUsd: 0, costoVes: 0, liq: 0 };
    c.semanas.add(p.id);
    c.trabajadores.add(it.empleado_id);
    const d = ded(it);
    const bruto = n(it.bruto_usd ?? it.total_usd);
    c.bruto += bruto;
    c.neto += n(it.neto_usd ?? it.total_usd);
    c.patUsd += d.patronalUsd;
    c.costoVes += n(it.bruto_ves ?? it.total_ves) + d.patronalVes;
    porObra.set(p.proyecto_id, c);
  }
  const liqs = await liquidacionesPagadas(db, f);
  for (const l of liqs) {
    const pid = String(l.proyecto_id ?? '');
    if (!pid) continue;
    const c = porObra.get(pid) ?? { semanas: new Set(), trabajadores: new Set(), bruto: 0, neto: 0, patUsd: 0, costoVes: 0, liq: 0 };
    c.liq += n(l.total_usd);
    porObra.set(pid, c);
  }
  const filas = Array.from(porObra.entries())
    .filter(([pid]) => !f.proyectoId || pid === f.proyectoId)
    .map(([pid, c]) => ({
      obra: obra(pid) || 'Sin obra',
      semanas: c.semanas.size,
      trabajadores: c.trabajadores.size,
      bruto_usd: r2(c.bruto),
      neto_usd: r2(c.neto),
      aportes_patronales_usd: r2(c.patUsd),
      costo_usd: r2(c.bruto + c.patUsd),
      costo_ves: r2(c.costoVes),
      liquidaciones_usd: r2(c.liq),
    }));
  return {
    tipo: f.tipo,
    titulo: 'Costo laboral por obra',
    columnas,
    filas,
    totales: totalesDe(filas, columnas.filter((c) => c.clave !== 'trabajadores')),
    notas: [
      'Costo laboral = bruto de nómina (salario, recargos, cesta ticket y complemento) + aportes patronales (IVSS, RPE, FAOV, INCES, contribución de pensiones y LOPCYMAT).',
      'Las liquidaciones pagadas solo se asignan a una obra cuando la liquidación final tiene obra registrada.',
    ],
  };
}

async function liquidacionesPagadas(db: SupabaseClient, f: FiltrosReporte) {
  let q = db.from('rrhh_liquidaciones').select('*').eq('estado', 'pagada').limit(5000);
  if (f.entidadId) q = q.eq('entidad_id', f.entidadId);
  if (f.desde) q = q.gte('pagado_at', f.desde);
  if (f.hasta) q = q.lte('pagado_at', f.hasta + 'T23:59:59');
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  let rows = (data ?? []) as Array<Record<string, unknown>>;
  if (f.proyectoId) rows = rows.filter((r) => String(r.proyecto_id ?? '') === f.proyectoId);
  return rows;
}

async function reporteLiquidaciones(db: SupabaseClient, f: FiltrosReporte): Promise<Reporte> {
  const rows = await liquidacionesPagadas(db, f);
  const emps = await mapaEmpleados(db, rows.map((r) => String(r.empleado_id)));
  const { data: ents } = await db.from('ci_entidades').select('id, nombre');
  const entNombre = new Map(((ents ?? []) as Array<{ id: string; nombre: string }>).map((e) => [e.id, e.nombre]));
  const columnas: Columna[] = [
    { clave: 'pagado', titulo: 'Fecha de pago' },
    { clave: 'trabajador', titulo: 'Trabajador' },
    { clave: 'cedula', titulo: 'Cédula' },
    { clave: 'empresa', titulo: 'Empresa' },
    { clave: 'tipo', titulo: 'Tipo' },
    { clave: 'modalidad', titulo: 'Forma de cobro' },
    { clave: 'motivo', titulo: 'Motivo de egreso' },
    { clave: 'desde', titulo: 'Desde' },
    { clave: 'hasta', titulo: 'Hasta' },
    { clave: 'firma', titulo: 'Firma' },
    { clave: 'total_usd', titulo: 'Total USD', tipo: 'num' },
    { clave: 'total_ves', titulo: 'Total Bs.', tipo: 'num' },
  ];
  const filas = rows.map((l) => {
    const e = emps.get(String(l.empleado_id));
    return {
      pagado: String(l.pagado_at ?? '').slice(0, 10),
      trabajador: nombreEmp(e),
      cedula: cedulaEmp(e),
      empresa: l.entidad_id ? entNombre.get(String(l.entidad_id)) ?? '' : '',
      tipo: l.tipo === 'final' ? 'Liquidación final' : 'Beneficios',
      modalidad: String(l.modalidad ?? ''),
      motivo: String(l.motivo_egreso ?? ''),
      desde: String(l.fecha_inicio ?? ''),
      hasta: String(l.fecha_fin ?? ''),
      firma: String(l.estado_firma ?? ''),
      total_usd: r2(n(l.total_usd)),
      total_ves: r2(n(l.total_ves)),
    };
  });
  return {
    tipo: 'liquidaciones',
    titulo: 'Liquidaciones pagadas',
    columnas,
    filas,
    totales: totalesDe(filas, columnas),
    notas: ['Incluye liquidaciones de beneficios (Etapa 5) y liquidaciones finales por egreso marcadas como pagadas.'],
  };
}

async function reporteAcumulados(db: SupabaseClient, f: FiltrosReporte): Promise<Reporte> {
  const columnas: Columna[] = [
    { clave: 'trabajador', titulo: 'Trabajador' },
    { clave: 'cedula', titulo: 'Cédula' },
    { clave: 'oficio', titulo: 'Oficio' },
    { clave: 'empresa', titulo: 'Empresa' },
    { clave: 'ingreso', titulo: 'Ingreso' },
    { clave: 'corte', titulo: 'Corte' },
    { clave: 'forma_cobro', titulo: 'Forma de cobro' },
    { clave: 'salario_diario_usd', titulo: 'Salario diario USD', tipo: 'num' },
    { clave: 'paquete_usd', titulo: 'Paquete USD', tipo: 'num' },
    { clave: 'convencion_usd', titulo: 'Convención USD', tipo: 'num' },
    { clave: 'aplicado_usd', titulo: 'Según forma de cobro USD', tipo: 'num' },
    { clave: 'aplicado_ves', titulo: 'Según forma de cobro Bs.', tipo: 'num' },
    { clave: 'nota', titulo: 'Observación' },
  ];
  const { data: empData } = await db
    .from('ci_empleados')
    .select('id, nombre_completo, cedula, documento, cargo_codigo, cargo_nombre, entidad_id, estatus')
    .limit(2000);
  const { data: fichas } = await db.from('rrhh_liquidacion_trabajador').select('*');
  const fichaPor = new Map(((fichas ?? []) as Array<Record<string, unknown>>).map((x) => [String(x.empleado_id), x]));
  const { data: ents } = await db.from('ci_entidades').select('id, nombre');
  const entNombre = new Map(((ents ?? []) as Array<{ id: string; nombre: string }>).map((e) => [e.id, e.nombre]));
  const corte = (f.hasta ?? new Date().toISOString()).slice(0, 10);
  const { cargarContextoTrabajador } = await import('@/lib/nomina/liquidacionServer');
  const filas: Reporte['filas'] = [];
  for (const e of (empData ?? []) as Array<Record<string, unknown>>) {
    const fi = fichaPor.get(String(e.id));
    const entidad = (fi?.entidad_id as string | null) ?? (e.entidad_id as string | null) ?? null;
    if (f.entidadId && entidad !== f.entidadId) continue;
    const egreso = fi?.fecha_egreso ? String(fi.fecha_egreso).slice(0, 10) : null;
    const estatus = String(e.estatus ?? '');
    if (egreso && f.desde && egreso < f.desde) continue;
    if (!egreso && ['egresado', 'retirado', 'baja'].includes(estatus)) continue;
    const fila: Record<string, string | number | null> = {
      trabajador: nombreEmp(e),
      cedula: cedulaEmp(e),
      oficio: [e.cargo_codigo, e.cargo_nombre].filter(Boolean).join(' '),
      empresa: entidad ? entNombre.get(entidad) ?? '' : '',
      corte: egreso && egreso < corte ? egreso : corte,
      nota: '',
    };
    try {
      const ctx = await cargarContextoTrabajador(db, String(e.id));
      const inicio = ctx?.ficha?.fecha_ingreso ?? ctx?.fechaIngresoSugerida ?? null;
      const salario = ctx?.salarioDiarioSugeridoUsd ?? null;
      fila.ingreso = inicio ? String(inicio).slice(0, 10) : null;
      fila.salario_diario_usd = salario;
      if (f.proyectoId && ctx) {
        // filtro por obra: solo trabajadores cuya obra actual coincide
        const { data: pn } = await db
          .from('ci_proyecto_nomina')
          .select('proyecto_id')
          .eq('empleado_id', String(e.id))
          .eq('proyecto_id', f.proyectoId)
          .limit(1);
        if (!pn || pn.length === 0) continue;
      }
      if (!inicio) {
        fila.nota = 'Sin fecha de ingreso';
      } else if (!salario) {
        fila.nota = 'Sin salario (sin cargo del tabulador ni salario en la ficha)';
      } else {
        const c = await calcularParaTrabajador(db, String(e.id), {
          fecha_inicio: String(inicio).slice(0, 10),
          fecha_fin: String(fila.corte),
          salario_diario_usd: salario,
        });
        fila.forma_cobro = c.modalidad;
        fila.paquete_usd = c.comparacion.paquete ? r2(c.comparacion.paquete.totalUsd) : null;
        fila.convencion_usd = c.comparacion.convencion
          ? r2(c.comparacion.convencion.totalUsd)
          : r2(c.comparacion.ley?.totalUsd ?? 0);
        fila.aplicado_usd = r2(c.resultado.totalUsd);
        fila.aplicado_ves = r2(c.resultado.totalVes);
      }
    } catch (err) {
      fila.nota = err instanceof Error ? err.message : 'No se pudo calcular';
    }
    filas.push(fila);
  }
  filas.sort((a, b) => String(a.trabajador).localeCompare(String(b.trabajador)));
  return {
    tipo: 'acumulados',
    titulo: 'Prestaciones, vacaciones y demás beneficios acumulados',
    columnas,
    filas,
    totales: totalesDe(filas, columnas.filter((c) => c.clave !== 'salario_diario_usd')),
    notas: [
      'Acumulado desde el ingreso hasta la fecha de corte (fin del rango) o hasta el egreso.',
      'El salario diario sale de la ficha o, si no hay, del tabulador según el cargo a la tasa BCV del día.',
    ],
  };
}

/**
 * Reporte con los registros del patrono (perfil laboral de la entidad filtrada) al inicio de las notas,
 * que en CSV/XLSX salen como encabezado.
 */
export async function generarReporte(db: SupabaseClient, f: FiltrosReporte): Promise<Reporte> {
  const rep = await generarReporteBase(db, f);
  if (!f.entidadId) return rep;
  try {
    const { cargarPerfilLaboralEntidad } = await import('@/lib/nomina/perfilPoliticaServer');
    const { lineaRegistrosPatrono } = await import('@/lib/nomina/perfilLaboral');
    const linea = lineaRegistrosPatrono(await cargarPerfilLaboralEntidad(db, f.entidadId));
    if (linea) return { ...rep, notas: [linea, ...rep.notas] };
  } catch {
    /* sin perfil: reporte igual que antes */
  }
  return rep;
}
