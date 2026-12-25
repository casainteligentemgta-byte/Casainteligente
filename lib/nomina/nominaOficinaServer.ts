import type { SupabaseClient } from '@supabase/supabase-js';
import * as XLSX from 'xlsx';
import { cargarConfigNominaLegal } from '@/lib/nomina/cargarConfigLegal';
import { aplicarPerfilAlContexto, contarTrabajadoresEntidad, type DetalleContextoPatronal } from '@/lib/nomina/contextoPatronal';
import { configNominaConPoliticaEntidad } from '@/lib/nomina/perfilPoliticaServer';
import type { ConfigNominaConPolitica } from '@/lib/nomina/politicaLaboral';
import { lineaRegistrosPatrono } from '@/lib/nomina/perfilLaboral';
import { cargarPorcentajesIslr } from '@/lib/nomina/islrServer';
import { aplicarConceptosOficina, cargarConceptosAsignados } from '@/lib/nomina/conceptosAplicados';
import { obtenerTasaBcvVesPorUsd } from '@/lib/finanzas/bcvTasaPorFecha';
import { roundHalfUp2, vesAUsd } from '@/lib/nomina/redondeoBcv';
import { clasificarEstadoFicha } from '@/lib/rrhh/asistencia/clasificarEstado';
import { esOficinaRegistrado, leerRegistroNomina } from '@/lib/rrhh/registroTrabajadores';
import { ordenarEntidadesDimaquinasPrimero } from '@/lib/rrhh/captacion/server';
import {
  calcularNominaOficinaPeriodo,
  esFrecuenciaOficina,
  periodoOficina,
  salarioMensualFichaOficina,
  type FrecuenciaNominaOficina,
  type PeriodoOficina,
  type ResultadoNominaOficinaPeriodo,
} from '@/lib/nomina/nominaOficinaPeriodo';

export type FilaNominaOficina = {
  id: string;
  nombre: string;
  cedula: string;
  cargo: string;
  entidad_id: string | null;
  entidad_nombre: string | null;
  frecuencia_pago: string | null;
  salario_mensual_ficha: number | null;
  salario_mensual_moneda: 'VES' | 'USD';
  salario_mensual_ves: number | null;
  salario_mensual_usd: number | null;
  sin_salario: boolean;
  calculo: ResultadoNominaOficinaPeriodo | null;
};

export type TotalesNominaOficina = {
  trabajadores: number;
  sin_salario: number;
  salario_ves: number;
  salario_usd: number;
  cestaticket_ves: number;
  cestaticket_usd: number;
  complemento_ves: number;
  complemento_usd: number;
  bruto_ves: number;
  bruto_usd: number;
  ivss_trabajador_ves: number;
  rpe_trabajador_ves: number;
  faov_trabajador_ves: number;
  deducciones_ves: number;
  deducciones_usd: number;
  neto_ves: number;
  neto_usd: number;
  patronal_ivss_ves: number;
  patronal_rpe_ves: number;
  patronal_faov_ves: number;
  patronal_inces_ves: number;
  patronal_pensiones_ves: number;
  patronal_lopcymat_ves: number;
  patronal_total_ves: number;
  patronal_total_usd: number;
  costo_empresa_ves: number;
  costo_empresa_usd: number;
};

export type NominaOficinaRespuesta = {
  grupo?: { id: string; nombre: string; frecuencia: string; moneda: string; cuenta_nomina_por_pagar: string } | null;
  periodo: PeriodoOficina;
  entidad_id: string | null;
  entidades: Array<{ id: string; nombre: string }>;
  tasa_bcv: number;
  tasa_bcv_fecha: string;
  tasa_bcv_fuente: string;
  tasa_bcv_estado: string;
  config: {
    cestaticket_oficina_mensual_usd: number;
    ingreso_minimo_integral_usd: number;
    oficina_garantiza_ingreso_minimo: boolean;
    inces_min_trabajadores: number;
  };
  contexto_patronal: {
    trabajadores_entidad: number | null;
    fuente_trabajadores: string;
    lopcymat_tasa: number | null;
    inces_aplica: boolean | null;
  };
  filas: FilaNominaOficina[];
  totales: TotalesNominaOficina;
  /** Registros del patrono (perfil laboral) de la entidad elegida, para encabezados. */
  registros_patrono?: string | null;
};

async function contextoPatronalEntidad(
  db: SupabaseClient,
  entidadId: string | null,
): Promise<DetalleContextoPatronal> {
  const vacio: DetalleContextoPatronal = {
    entidadId,
    trabajadoresEntidad: null,
    lopcymatTasa: null,
    fuenteTrabajadores: 'sin_datos',
    trabajadoresSistema: 0,
  };
  if (!entidadId) return vacio;
  try {
    let lopcymatTasa: number | null = null;
    let declarados: number | null = null;
    // select('*'): incluye el perfil laboral (migración 460) y funciona aunque aún no esté aplicada.
    const { data: par } = await db
      .from('rrhh_nomina_parametros_entidad')
      .select('*')
      .eq('entidad_id', entidadId)
      .maybeSingle();
    const filaPar = (par ?? null) as Record<string, unknown> | null;
    if (par) {
      const p = par as { lopcymat_tasa: unknown; trabajadores_declarados: unknown };
      if (p.lopcymat_tasa != null && Number.isFinite(Number(p.lopcymat_tasa))) lopcymatTasa = Number(p.lopcymat_tasa);
      if (p.trabajadores_declarados != null && Number.isFinite(Number(p.trabajadores_declarados))) {
        declarados = Number(p.trabajadores_declarados);
      }
    }
    const sistema = await contarTrabajadoresEntidad(db, entidadId);
    if (declarados != null) {
      return aplicarPerfilAlContexto(
        { entidadId, lopcymatTasa, trabajadoresEntidad: declarados, fuenteTrabajadores: 'declarado', trabajadoresSistema: sistema },
        filaPar,
      );
    }
    if (sistema === 0) return aplicarPerfilAlContexto({ ...vacio, lopcymatTasa }, filaPar);
    return aplicarPerfilAlContexto(
      { entidadId, lopcymatTasa, trabajadoresEntidad: sistema, fuenteTrabajadores: 'sistema', trabajadoresSistema: sistema },
      filaPar,
    );
  } catch {
    return vacio;
  }
}

const EMP_SELECT =
  'id,nombre_completo,cedula,documento,cargo_codigo,cargo_nombre,estado_proceso,estado,estatus,entidad_id,hoja_vida_obrero';

export async function calcularNominaOficina(
  db: SupabaseClient,
  opts: { frecuencia?: string | null; fecha?: string | null; entidadId?: string | null; grupoId?: string | null },
): Promise<NominaOficinaRespuesta> {
  let frecuenciaPedida = opts.frecuencia;
  let grupo: { id: string; nombre: string; frecuencia: string; moneda: string; cuenta_nomina_por_pagar: string } | null = null as { id: string; nombre: string; frecuencia: string; moneda: string; cuenta_nomina_por_pagar: string } | null;
  let miembrosGrupo: Set<string> | null = null;
  if (opts.grupoId) {
    const { data: g } = await db.from('rrhh_grupos_nomina').select('id, nombre, frecuencia, moneda, cuenta_nomina_por_pagar').eq('id', opts.grupoId).maybeSingle();
    if (g) {
      grupo = g as unknown as typeof grupo;
      frecuenciaPedida = String((g as { frecuencia: string }).frecuencia);
      const { data: m } = await db.from('rrhh_grupo_nomina_trabajadores').select('empleado_id').eq('grupo_id', opts.grupoId);
      const ids = ((m ?? []) as Array<{ empleado_id: string }>).map((x) => String(x.empleado_id));
      if (ids.length) miembrosGrupo = new Set(ids);
    }
  }
  const frecuencia: FrecuenciaNominaOficina = esFrecuenciaOficina(frecuenciaPedida) ? frecuenciaPedida : 'semanal';
  const fecha = (opts.fecha ?? '').slice(0, 10) || new Date().toISOString().slice(0, 10);
  const entidadId = (opts.entidadId ?? '').trim() || null;

  const config = await cargarConfigNominaLegal(db, fecha);
  const periodo = periodoOficina(frecuencia, fecha, Number(config.semanas_por_anio_tope));

  // Tasa BCV vigente a la fecha de fin del período (día de pago).
  const hoy = new Date().toISOString().slice(0, 10);
  const fechaTasa = periodo.fin < hoy ? periodo.fin : hoy;
  const tasa = await obtenerTasaBcvVesPorUsd(fechaTasa, { supabase: db });
  const tasaBcv = Number(tasa.tasa_bcv_ves_por_usd) || 0;

  const { data: entidadesRaw } = await db.from('ci_entidades').select('id,nombre').limit(200);
  const entidades = ordenarEntidadesDimaquinasPrimero(
    ((entidadesRaw ?? []) as Array<{ id: string; nombre: string | null }>).map((e) => ({ id: e.id, nombre: e.nombre ?? '' })),
  );
  const entById = new Map(entidades.map((e) => [e.id, e.nombre]));

  let q = db.from('ci_empleados').select(EMP_SELECT).order('nombre_completo', { ascending: true }).limit(3000);
  if (entidadId) q = q.eq('entidad_id', entidadId);
  const { data: emps, error } = await q;
  if (error) throw new Error(error.message);
  const oficina = ((emps ?? []) as Array<Record<string, unknown>>).filter((e) =>
    esOficinaRegistrado({ cargo_codigo: e.cargo_codigo as string | null, hoja_vida_obrero: e.hoja_vida_obrero }),
  );

  const ids = oficina.map((e) => String(e.id));
  const egresados = new Set<string>();
  if (ids.length) {
    const { data: egr } = await db.from('rrhh_egresos').select('empleado_id, estado').in('empleado_id', ids);
    for (const e of (egr ?? []) as Array<{ empleado_id: string; estado: string }>) {
      if (e.estado !== 'anulado') egresados.add(String(e.empleado_id));
    }
  }
  const activosTodos = oficina.filter((e) => {
    if (egresados.has(String(e.id))) return false;
    const st = clasificarEstadoFicha({
      estado: e.estado as string | null,
      estatus: e.estatus as string | null,
      estado_proceso: e.estado_proceso as string | null,
    });
    return st !== 'inactivo' && st !== 'candidato';
  });
  const activos = miembrosGrupo ? activosTodos.filter((e) => miembrosGrupo!.has(String(e.id))) : activosTodos;

  // Contexto patronal: por entidad elegida; sin entidad, se calcula por la entidad de cada trabajador.
  const ctxCache = new Map<string, DetalleContextoPatronal>();
  const ctxDe = async (eid: string | null) => {
    const k = eid ?? '';
    if (!ctxCache.has(k)) ctxCache.set(k, await contextoPatronalEntidad(db, eid));
    return ctxCache.get(k)!;
  };

  // Política laboral vigente de cada entidad a la fecha de fin del período.
  const cfgCache = new Map<string, ConfigNominaConPolitica>();
  const cfgDe = async (eid: string | null): Promise<ConfigNominaConPolitica> => {
    const k = eid ?? '';
    if (!cfgCache.has(k)) cfgCache.set(k, await configNominaConPoliticaEntidad(db, config, eid, periodo.fin));
    return cfgCache.get(k)!;
  };

  // ISLR: porcentaje de retención de cada trabajador según su AR-I (migración 462).
  const islrPorEmpleado = await cargarPorcentajesIslr(db, activos.map((e) => String(e.id)), periodo.inicio);
  const conceptosPorEmpleado = await cargarConceptosAsignados(db, activos.map((e) => String(e.id)), entidadId);
  const diasPeriodoOficina = Math.max(1, Math.round((Date.parse(periodo.fin) - Date.parse(periodo.inicio)) / 86400000) + 1);

  const filas: FilaNominaOficina[] = [];
  for (const e of activos) {
    const sal = salarioMensualFichaOficina(e.hoja_vida_obrero);
    const salarioVes =
      sal.monto == null ? null : sal.moneda === 'USD' ? roundHalfUp2(sal.monto * tasaBcv) : roundHalfUp2(sal.monto);
    const eid = (e.entidad_id as string | null) ?? null;
    const ctx = await ctxDe(entidadId ?? eid);
    const calculo =
      salarioVes == null
        ? null
        : calcularNominaOficinaPeriodo({
            salarioMensualVes: salarioVes,
            fraccionMes: periodo.fraccionMes,
            semanasPeriodo: periodo.semanas,
            tasaBcvPago: tasaBcv,
            config: await cfgDe(entidadId ?? eid),
            contextoPatronal: ctx,
            islrPorcentaje: islrPorEmpleado[String(e.id)] ?? null,
          });
    const calculoConConceptos =
      calculo == null
        ? null
        : aplicarConceptosOficina(calculo, conceptosPorEmpleado[String(e.id)] ?? [], {
            diasLaborados: diasPeriodoOficina,
            tasa: tasaBcv,
            semanas: periodo.semanas,
            config: await cfgDe(entidadId ?? eid),
            contextoPatronal: ctx,
            islrPorcentaje: islrPorEmpleado[String(e.id)] ?? null,
          });
    filas.push({
      id: String(e.id),
      nombre: String(e.nombre_completo ?? '').trim() || 'Sin nombre',
      cedula: String(e.cedula ?? e.documento ?? '').trim(),
      cargo: String(e.cargo_nombre ?? '').trim(),
      entidad_id: eid,
      entidad_nombre: eid ? entById.get(eid) ?? null : null,
      frecuencia_pago: leerRegistroNomina(e.hoja_vida_obrero)?.frecuencia_pago ?? null,
      salario_mensual_ficha: sal.monto,
      salario_mensual_moneda: sal.moneda,
      salario_mensual_ves: salarioVes,
      salario_mensual_usd: salarioVes == null ? null : vesAUsd(salarioVes, tasaBcv),
      sin_salario: salarioVes == null,
      calculo: calculoConConceptos,
    });
  }

  const t: TotalesNominaOficina = {
    trabajadores: filas.length,
    sin_salario: filas.filter((f) => f.sin_salario).length,
    salario_ves: 0, salario_usd: 0, cestaticket_ves: 0, cestaticket_usd: 0, complemento_ves: 0, complemento_usd: 0,
    bruto_ves: 0, bruto_usd: 0, ivss_trabajador_ves: 0, rpe_trabajador_ves: 0, faov_trabajador_ves: 0,
    deducciones_ves: 0, deducciones_usd: 0, neto_ves: 0, neto_usd: 0,
    patronal_ivss_ves: 0, patronal_rpe_ves: 0, patronal_faov_ves: 0, patronal_inces_ves: 0,
    patronal_pensiones_ves: 0, patronal_lopcymat_ves: 0, patronal_total_ves: 0, patronal_total_usd: 0,
    costo_empresa_ves: 0, costo_empresa_usd: 0,
  };
  for (const f of filas) {
    const c = f.calculo;
    if (!c) continue;
    const d = c.deducciones;
    t.salario_ves += c.salarioPeriodoVes;
    t.cestaticket_ves += c.cestaticketVes;
    t.cestaticket_usd += c.cestaticketUsd;
    t.complemento_ves += c.complementoGarantiaVes;
    t.complemento_usd += c.complementoGarantiaUsd;
    t.bruto_ves += c.brutoVes;
    t.ivss_trabajador_ves += d.ivssVes;
    t.rpe_trabajador_ves += d.rpeVes;
    t.faov_trabajador_ves += d.faovVes;
    t.deducciones_ves += d.totalTrabajadorVes;
    t.neto_ves += c.netoVes;
    const p = d.aportesPatronales;
    t.patronal_ivss_ves += p.ivssVes;
    t.patronal_rpe_ves += p.rpeVes;
    t.patronal_faov_ves += p.faovVes;
    t.patronal_inces_ves += p.incesVes;
    t.patronal_pensiones_ves += p.pensionesVes;
    t.patronal_lopcymat_ves += p.lopcymatVes;
    t.patronal_total_ves += p.totalVes;
  }
  for (const k of Object.keys(t) as Array<keyof TotalesNominaOficina>) {
    if (typeof t[k] === 'number') t[k] = roundHalfUp2(t[k] as number);
  }
  t.salario_usd = vesAUsd(t.salario_ves, tasaBcv);
  t.bruto_usd = vesAUsd(t.bruto_ves, tasaBcv);
  t.deducciones_usd = vesAUsd(t.deducciones_ves, tasaBcv);
  t.neto_usd = vesAUsd(t.neto_ves, tasaBcv);
  t.patronal_total_usd = vesAUsd(t.patronal_total_ves, tasaBcv);
  t.costo_empresa_ves = roundHalfUp2(t.bruto_ves + t.patronal_total_ves);
  t.costo_empresa_usd = vesAUsd(t.costo_empresa_ves, tasaBcv);

  const ctxSel = entidadId ? await ctxDe(entidadId) : null;
  const incesAplica = filas.find((f) => f.calculo)?.calculo?.deducciones.incesAplica ?? null;

  return {
    grupo,
    periodo,
    entidad_id: entidadId,
    entidades,
    tasa_bcv: tasaBcv,
    tasa_bcv_fecha: tasa.fecha_valor ?? tasa.fecha,
    tasa_bcv_fuente: String(tasa.fuente),
    tasa_bcv_estado: tasa.estado,
    config: {
      cestaticket_oficina_mensual_usd: Number(config.cestaticket_oficina_mensual_usd),
      ingreso_minimo_integral_usd: Number(config.ingreso_minimo_integral_usd),
      oficina_garantiza_ingreso_minimo: Boolean(config.oficina_garantiza_ingreso_minimo),
      inces_min_trabajadores: Number(config.inces_min_trabajadores),
    },
    contexto_patronal: {
      trabajadores_entidad: ctxSel?.trabajadoresEntidad ?? null,
      fuente_trabajadores: ctxSel?.fuenteTrabajadores ?? (entidadId ? 'sin_datos' : 'por_trabajador'),
      lopcymat_tasa: ctxSel?.lopcymatTasa ?? null,
      inces_aplica: incesAplica,
    },
    filas,
    totales: t,
    registros_patrono: ctxSel?.perfil ? lineaRegistrosPatrono(ctxSel.perfil) || null : null,
  };
}

export function bufferExcelNominaOficina(r: NominaOficinaRespuesta): Buffer {
  const wb = XLSX.utils.book_new();
  const entidad = r.entidad_id ? r.entidades.find((e) => e.id === r.entidad_id)?.nombre ?? '' : 'Todas';
  const t = r.totales;
  const resumen = [
    ['Nómina del personal de oficina (LOTTT)'],
    ['Período', r.periodo.etiqueta],
    ['Fecha de pago', r.periodo.fechaPago],
    ['Entidad', entidad],
    ...(r.registros_patrono ? [['Registros del patrono', r.registros_patrono]] : []),
    ['Tasa BCV (Bs/USD)', r.tasa_bcv, r.tasa_bcv_fecha],
    [],
    ['Concepto', 'Bs', 'USD'],
    ['Trabajadores', t.trabajadores, ''],
    ['Salario del período', t.salario_ves, t.salario_usd],
    ['Cestaticket', t.cestaticket_ves, t.cestaticket_usd],
    ['Complemento hasta ingreso mínimo integral', t.complemento_ves, t.complemento_usd],
    ['Total asignaciones', t.bruto_ves, t.bruto_usd],
    ['Deducciones trabajador (IVSS, RPE, FAOV)', t.deducciones_ves, t.deducciones_usd],
    ['Neto a pagar', t.neto_ves, t.neto_usd],
    ['Aportes patronales', t.patronal_total_ves, t.patronal_total_usd],
    ['  IVSS patronal', t.patronal_ivss_ves, vesAUsd(t.patronal_ivss_ves, r.tasa_bcv)],
    ['  RPE patronal', t.patronal_rpe_ves, vesAUsd(t.patronal_rpe_ves, r.tasa_bcv)],
    ['  FAOV patronal', t.patronal_faov_ves, vesAUsd(t.patronal_faov_ves, r.tasa_bcv)],
    ['  INCES patronal', t.patronal_inces_ves, vesAUsd(t.patronal_inces_ves, r.tasa_bcv)],
    ['  Pensiones 9 %', t.patronal_pensiones_ves, vesAUsd(t.patronal_pensiones_ves, r.tasa_bcv)],
    ['  LOPCYMAT', t.patronal_lopcymat_ves, vesAUsd(t.patronal_lopcymat_ves, r.tasa_bcv)],
    ['Costo total empresa', t.costo_empresa_ves, t.costo_empresa_usd],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(resumen), 'Resumen');

  const det: Array<Array<string | number>> = [
    [
      'Trabajador', 'Cédula', 'Cargo', 'Entidad', 'Salario mensual ficha', 'Moneda ficha', 'Salario mensual Bs',
      'Salario período Bs', 'Salario período USD', 'Cestaticket Bs', 'Cestaticket USD',
      'Complemento Bs', 'Complemento USD', 'Total asignaciones Bs',
      'IVSS Bs', 'RPE Bs', 'FAOV Bs', 'Deducciones Bs', 'Neto Bs', 'Neto USD',
      'IVSS patronal Bs', 'RPE patronal Bs', 'FAOV patronal Bs', 'INCES Bs', 'Pensiones 9 % Bs', 'LOPCYMAT Bs',
      'Aportes patronales Bs', 'Observación',
    ],
  ];
  for (const f of r.filas) {
    const c = f.calculo;
    const d = c?.deducciones;
    const p = d?.aportesPatronales;
    det.push([
      f.nombre, f.cedula, f.cargo, f.entidad_nombre ?? '',
      f.salario_mensual_ficha ?? '', f.salario_mensual_moneda, f.salario_mensual_ves ?? '',
      c?.salarioPeriodoVes ?? '', c?.salarioPeriodoUsd ?? '', c?.cestaticketVes ?? '', c?.cestaticketUsd ?? '',
      c?.complementoGarantiaVes ?? '', c?.complementoGarantiaUsd ?? '', c?.brutoVes ?? '',
      d?.ivssVes ?? '', d?.rpeVes ?? '', d?.faovVes ?? '', d?.totalTrabajadorVes ?? '', c?.netoVes ?? '', c?.netoUsd ?? '',
      p?.ivssVes ?? '', p?.rpeVes ?? '', p?.faovVes ?? '', p?.incesVes ?? '', p?.pensionesVes ?? '', p?.lopcymatVes ?? '',
      p?.totalVes ?? '', f.sin_salario ? 'Sin salario mensual en la ficha' : '',
    ]);
  }
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(det), 'Trabajadores');
  return Buffer.from(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as ArrayBuffer);
}
