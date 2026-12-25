import type { SupabaseClient } from '@supabase/supabase-js';
import { type ResultadoSemanaObra } from '@/lib/nomina/calcularSemanaObra';
import {
  calcularNominaCompleta,
  type ResultadoNominaCompleta,
} from '@/lib/nomina/calcularNominaCompleta';
import {
  estadoAlGuardarCalculo,
  MENSAJE_PERIODO_CONGELADO,
  periodoCongelado,
} from '@/lib/nomina/cicloPeriodoNomina';
import { type ConfigNominaLegal, CONFIG_NOMINA_LEGAL_2026 } from '@/lib/nomina/configNominaLegal';
import type { ContextoPatronal } from '@/lib/nomina/calcularDeducciones';
import {
  type ClasePagoObra,
  esClasePagoObra,
  SOLICITUD_ANTICIPO_SEPTIMA_TEXTO,
  rachaQuintaSemana,
  semanaCuentaComoTrabajada,
  SEMANAS_TRABAJADAS_PARA_ADELANTO,
  type SemanaDelTrabajador,
} from '@/lib/nomina/reglasPagoObra';
import { domingoDeSemanaIso, esMigracionNomina333Pendiente, lunesDeSemanaIso } from '@/lib/nomina/semanaIsoNomina';

export type ItemEntradaNomina = {
  empleado_id: string;
  clase: ClasePagoObra;
  dias_laborados: number;
  cargo_codigo?: string | null;
  cargo_nombre?: string | null;
  incluir_adelanto?: boolean;
  /** Cl. SEXTA c): el complemento de alimentación es potestativo; `false` = no se otorga esta semana. */
  otorgar_bono?: boolean;
  /** Arreglo semanal histórico; la Cl. SEXTA ya no usa un sobre semanal. */
  sobre_usd?: number | null;
  /** Reservado. La Cl. SÉPTIMA es monto fijo y se paga al finiquito, no en la semana. */
  mensual_usd?: number | null;
  horas_extra?: number;
  horas_nocturnas?: number;
  dias_feriado_trabajados?: number;
  dias_descanso_trabajado?: number;
  adelantos_ves?: number;
  /** Etapa 6: override del salario básico diario (Bs.) de la ficha del trabajador. */
  diario_tabulador_ves?: number | null;
  /** Etapa 6: tabulador vigente por nivel 1–9 (Bs./día). */
  tabulador_por_nivel?: readonly number[] | null;
};

export const SEMANA_PAGADA_MSG =
  'Esta semana ya está marcada como pagada. Para corregirla, confirme que desea volver a guardarla.';

export type PreviewItemNomina = {
  empleado_id: string;
  /** Semanas seguidas trabajadas antes de esta (la racha que trae). */
  semanas_trabajadas_previas: number;
  /** Esta semana completa 4 seguidas: se causa una quinta (Cl. SÉPTIMA, se paga al finiquito). */
  toca_adelanto: boolean;
  /** Semanas seguidas que lleva contando esta. */
  racha?: number;
  /** Semanas que le faltan para la próxima quinta. */
  faltan_para_quinta?: number;
  /** Quintas causadas hasta esta semana (incluida), pendientes de pago al finiquito. */
  quintas_acumuladas?: number;
  semanal: ResultadoNominaCompleta;
  adelanto: ResultadoSemanaObra | null;
};

function errMigracion(e: { message?: string } | null): Error | null {
  if (!e?.message) return null;
  if (esMigracionNomina333Pendiente(e.message)) {
    return new Error('Migración 333 pendiente en Supabase (nómina semanal de obra).');
  }
  return new Error(e.message);
}

/**
 * Semanas ya guardadas de un trabajador en cualquier obra (para la racha de la Cl. SÉPTIMA).
 * `excluir` deja fuera la semana que se está recalculando en esa obra: sus días vienen de la pantalla.
 */
export async function historialSemanasTrabajador(
  db: SupabaseClient,
  empleadoId: string,
  excluir: { proyectoId: string; semanaInicio: string } | null,
): Promise<SemanaDelTrabajador[]> {
  const { data, error } = await db
    .from('ci_nomina_obra_items')
    .select('id, dias_laborados, tipo, periodo:ci_nomina_obra_periodos!inner(proyecto_id, semana_inicio)')
    .eq('empleado_id', empleadoId)
    .eq('tipo', 'semanal');
  const mig = errMigracion(error);
  if (mig) throw mig;
  if (error) throw new Error(error.message);
  const out: SemanaDelTrabajador[] = [];
  for (const row of data ?? []) {
    const p = (row as { periodo?: { proyecto_id?: string; semana_inicio?: string } }).periodo;
    const semana = String(p?.semana_inicio ?? '').slice(0, 10);
    if (!semana) continue;
    if (excluir && p?.proyecto_id === excluir.proyectoId && semana === lunesDeSemanaIso(excluir.semanaInicio)) continue;
    out.push({ semanaInicio: semana, dias: Number((row as { dias_laborados?: number }).dias_laborados) || 0 });
  }
  return out;
}

/** Historial de varios trabajadores; si falta la migración, sin historial (la racha arranca esta semana). */
export async function historialesSemanas(
  db: SupabaseClient,
  empleadoIds: string[],
  excluir: { proyectoId: string; semanaInicio: string } | null,
): Promise<Record<string, SemanaDelTrabajador[]>> {
  const out: Record<string, SemanaDelTrabajador[]> = {};
  for (const id of empleadoIds) {
    try {
      out[id] = await historialSemanasTrabajador(db, id, excluir);
    } catch (e) {
      if (e instanceof Error && e.message.includes('Migración 333')) out[id] = [];
      else throw e;
    }
  }
  return out;
}

import { aplicarConceptosObra, cargarConceptosAsignados, type ConceptoAplicado } from '@/lib/nomina/conceptosAplicados';

export function previewItemsNomina(args: {
  items: ItemEntradaNomina[];
  /** Sin historial: semanas seguidas trabajadas que trae cada uno antes de esta. */
  previasPorEmpleado?: Record<string, number>;
  /** Con historial (todas sus semanas guardadas) se calcula la racha real y lo acumulado. */
  historialPorEmpleado?: Record<string, SemanaDelTrabajador[]>;
  semanaInicio?: string;
  tasaBcvPago: number;
  tasaAnclaCestaBcv: number;
  tasaBcvFecha?: string | null;
  configLegal?: ConfigNominaLegal;
  /** Semanas (lunes) del período; nómina semanal = 1. */
  semanasPeriodo?: number;
  /** Trabajadores de la entidad y tasa LOPCYMAT (INCES / LOPCYMAT patronales). */
  contextoPatronal?: ContextoPatronal;
  /** ISLR: porcentaje de retención por trabajador (AR-I del año). */
  islrPorEmpleado?: Record<string, number>;
  /** Conceptos propios asignados a cada trabajador. */
  conceptosPorEmpleado?: Record<string, ConceptoAplicado[]>;
}): PreviewItemNomina[] {
  const cfg = args.configLegal ?? CONFIG_NOMINA_LEGAL_2026;
  return args.items.map((it) => {
    if (!esClasePagoObra(it.clase)) {
      throw new Error('Clase de pago inválida (ayudante o clasificado).');
    }
    const cuenta = semanaCuentaComoTrabajada(it.dias_laborados);
    const historial = args.historialPorEmpleado?.[it.empleado_id];
    let racha: number;
    let quintas: number;
    if (historial && args.semanaInicio) {
      const r = rachaQuintaSemana(historial, args.semanaInicio, it.dias_laborados);
      racha = r.racha;
      quintas = r.quintasAcumuladas;
    } else {
      const previas = Math.max(0, Math.floor(args.previasPorEmpleado?.[it.empleado_id] ?? 0));
      racha = cuenta ? previas + 1 : 0;
      quintas = Math.floor(racha / SEMANAS_TRABAJADAS_PARA_ADELANTO);
    }
    const prev = racha > 0 ? racha - 1 : 0;
    const toca = racha > 0 && racha % SEMANAS_TRABAJADAS_PARA_ADELANTO === 0;
    const semanal = calcularNominaCompleta({
      clase: it.clase,
      tipo: 'semanal',
      diasLaborados: it.dias_laborados,
      tasaBcvPago: args.tasaBcvPago,
      tasaAnclaCestaBcv: args.tasaAnclaCestaBcv,
      tasaBcvFecha: args.tasaBcvFecha ?? null,
      cargoCodigo: it.cargo_codigo,
      cargoNombre: it.cargo_nombre,
      diarioTabuladorVes: it.diario_tabulador_ves ?? null,
      tabuladorDiarioPorNivel: it.tabulador_por_nivel ?? null,
      sobreUsd: it.sobre_usd,
      otorgarBono: it.otorgar_bono,
      horasExtra: it.horas_extra,
      horasNocturnas: it.horas_nocturnas,
      diasFeriadoTrabajados: it.dias_feriado_trabajados,
      diasDescansoTrabajado: it.dias_descanso_trabajado,
      adelantosVes: it.adelantos_ves,
      configLegal: cfg,
      semanasPeriodo: args.semanasPeriodo ?? 1,
      contextoPatronal: args.contextoPatronal,
      islrPorcentaje: args.islrPorEmpleado?.[it.empleado_id] ?? null,
    });
    /** Cl. SÉPTIMA: el derecho nace cada 4 semanas, pero el pago es al finiquito. */
    const adelanto = null;
    const semanalConConceptos = aplicarConceptosObra(semanal, args.conceptosPorEmpleado?.[it.empleado_id] ?? []);
    return {
      empleado_id: it.empleado_id,
      semanas_trabajadas_previas: prev,
      toca_adelanto: toca,
      racha,
      faltan_para_quinta: SEMANAS_TRABAJADAS_PARA_ADELANTO - (racha % SEMANAS_TRABAJADAS_PARA_ADELANTO),
      quintas_acumuladas: quintas,
      semanal: semanalConConceptos,
      adelanto,
    };
  });
}

function filaItem(
  periodoId: string,
  empleadoId: string,
  calc: ResultadoNominaCompleta,
  entrada?: ItemEntradaNomina,
): Record<string, unknown> {
  return {
    periodo_id: periodoId,
    empleado_id: empleadoId,
    tipo: calc.tipo,
    clase: calc.clase,
    oficio_codigo: calc.oficio.codigo,
    oficio_denominacion: calc.oficio.denominacion,
    oficio_nivel: calc.oficio.nivel,
    diario_ves: calc.oficio.diarioVes,
    dias_laborados: calc.diasLaborados,
    dias_pagados: calc.diasPagados,
    sobre_usd: calc.sobreUsdPactado,
    salario_basico_ves: calc.salarioBasicoVes,
    cesta_usd: calc.cestaUsdAnclada,
    cesta_ves: calc.cestaVesDelDia,
    complemento_usd: calc.complementoUsd,
    total_usd: calc.netoUsd,
    total_ves: calc.netoVes,
    horas_extra: entrada?.horas_extra ?? calc.recargos.lineas.find((l) => l.codigo === 'HE')?.horasODias ?? 0,
    horas_nocturnas: entrada?.horas_nocturnas ?? 0,
    dias_feriado_trabajados: entrada?.dias_feriado_trabajados ?? 0,
    dias_descanso_trabajado: entrada?.dias_descanso_trabajado ?? 0,
    bruto_usd: calc.brutoUsd,
    bruto_ves: calc.brutoVes,
    neto_usd: calc.netoUsd,
    neto_ves: calc.netoVes,
    snapshot: calc,
  };
}

export async function guardarPeriodoNomina(
  db: SupabaseClient,
  args: {
    proyectoId: string;
    semanaInicio: string;
    tasaBcvPago: number;
    tasaAnclaCestaBcv: number;
    tasaBcvFecha?: string | null;
    items: ItemEntradaNomina[];
    marcarPagado?: boolean;
    /** Volver a guardar una semana ya marcada como pagada (lo confirma quien la edita). */
    reabrir?: boolean;
    configLegal?: ConfigNominaLegal;
    contextoPatronal?: ContextoPatronal;
  /** ISLR: porcentaje de retención por trabajador (AR-I del año). */
  islrPorEmpleado?: Record<string, number>;
    formaPago?: string;
  },
): Promise<{ periodo_id: string; previews: PreviewItemNomina[]; item_ids: Record<string, string> }> {
  const lunes = lunesDeSemanaIso(args.semanaInicio);
  const domingo = domingoDeSemanaIso(lunes);
  const tasaFecha = (args.tasaBcvFecha ?? new Date().toISOString()).slice(0, 10);
  const cfg = args.configLegal ?? CONFIG_NOMINA_LEGAL_2026;

  const historialPorEmpleado = await historialesSemanas(
    db,
    args.items.map((it) => it.empleado_id),
    { proyectoId: args.proyectoId, semanaInicio: lunes },
  );
  const conceptosPorEmpleado = await cargarConceptosAsignados(db, args.items.map((it) => it.empleado_id));
  const previews = previewItemsNomina({
    items: args.items,
    historialPorEmpleado,
    conceptosPorEmpleado,
    semanaInicio: lunes,
    tasaBcvPago: args.tasaBcvPago,
    tasaAnclaCestaBcv: args.tasaAnclaCestaBcv,
    tasaBcvFecha: tasaFecha,
    configLegal: cfg,
    contextoPatronal: args.contextoPatronal,
    islrPorEmpleado: args.islrPorEmpleado,
  });

  const { data: existente, error: eExist } = await db
    .from('ci_nomina_obra_periodos')
    .select('id, estado')
    .eq('proyecto_id', args.proyectoId)
    .eq('semana_inicio', lunes)
    .maybeSingle();
  const migExist = errMigracion(eExist);
  if (migExist) throw migExist;
  const estadoActual = String((existente as { estado?: string } | null)?.estado ?? 'borrador');
  if (estadoActual === 'aprobado') {
    throw new Error(MENSAJE_PERIODO_CONGELADO);
  }
  if (estadoActual === 'pagado' && !args.reabrir && !args.marcarPagado) {
    throw new Error(SEMANA_PAGADA_MSG);
  }

  const estadoNuevo = estadoAlGuardarCalculo(estadoActual, Boolean(args.marcarPagado) || estadoActual === 'pagado');
  const congelarTasa = periodoCongelado(estadoNuevo);
  const basePeriodo = {
    proyecto_id: args.proyectoId,
    semana_inicio: lunes,
    semana_fin: domingo,
    tasa_bcv_pago: args.tasaBcvPago,
    tasa_ancla_cesta_bcv: args.tasaAnclaCestaBcv,
  };
  let periodoRes = await db
    .from('ci_nomina_obra_periodos')
    .upsert(
      {
        ...basePeriodo,
        tasa_bcv_fecha: tasaFecha,
        tasa_congelada: congelarTasa,
        config_legal_snapshot: cfg,
        forma_pago: args.formaPago ?? 'transferencia_bs',
        estado: estadoNuevo,
      },
      { onConflict: 'proyecto_id,semana_inicio' },
    )
    .select('id')
    .single();
  if (periodoRes.error) {
    const legadoEstado = estadoNuevo === 'pagado' ? 'pagado' : 'abierto';
    periodoRes = await db
      .from('ci_nomina_obra_periodos')
      .upsert({ ...basePeriodo, estado: legadoEstado }, { onConflict: 'proyecto_id,semana_inicio' })
      .select('id')
      .single();
  }
  const ePer = periodoRes.error;
  const periodo = periodoRes.data;
  const mig = errMigracion(ePer);
  if (mig) throw mig;
  if (ePer || !periodo) throw new Error(ePer?.message ?? 'No se pudo guardar el periodo.');
  const periodoId = String((periodo as { id: string }).id);

  // Volver a guardar una semana no debe borrar lo ya firmado: los ítems se
  // actualizan en su sitio (conservan su id y, con él, el adelanto registrado).
  const { data: previos, error: ePrev } = await db
    .from('ci_nomina_obra_items')
    .select('id, tipo')
    .eq('periodo_id', periodoId);
  if (ePrev) throw errMigracion(ePrev) ?? new Error(ePrev.message);

  const filas: Record<string, unknown>[] = [];
  const entradaPorEmp = new Map(args.items.map((it) => [it.empleado_id, it]));
  for (const p of previews) {
    filas.push(filaItem(periodoId, p.empleado_id, p.semanal, entradaPorEmp.get(p.empleado_id)));
  }
  let savedRes = await db
    .from('ci_nomina_obra_items')
    .upsert(filas, { onConflict: 'periodo_id,empleado_id,tipo' })
    .select('id, empleado_id, tipo');
  if (savedRes.error) {
    const filas333 = filas.map((f) => {
      const {
        horas_extra: _he,
        horas_nocturnas: _hn,
        dias_feriado_trabajados: _df,
        dias_descanso_trabajado: _dd,
        bruto_usd: _bu,
        bruto_ves: _bv,
        neto_usd: _nu,
        neto_ves: _nv,
        ...rest
      } = f;
      return rest;
    });
    savedRes = await db
      .from('ci_nomina_obra_items')
      .upsert(filas333, { onConflict: 'periodo_id,empleado_id,tipo' })
      .select('id, empleado_id, tipo');
  }
  const saved = savedRes.data;
  const eIt = savedRes.error;
  if (eIt) throw errMigracion(eIt) ?? new Error(eIt.message);

  // Lo que ya no está en la semana se quita. La semana adicional (Cl. SÉPTIMA) no se paga
  // en la nómina semanal; si quedó un ítem histórico, no se borra.
  const vigentes: Record<string, true> = {};
  for (const row of saved ?? []) vigentes[String((row as { id: string }).id)] = true;
  const tipoPorId: Record<string, string> = {};
  for (const row of previos ?? []) {
    tipoPorId[String((row as { id: string }).id)] = String((row as { tipo?: string }).tipo ?? '');
  }
  const sobrantes = (previos ?? []).map((r) => String((r as { id: string }).id)).filter((id) => !vigentes[id]);
  if (sobrantes.length > 0) {
    const { data: conAdelanto, error: eAdel } = await db
      .from('ci_nomina_obra_adelantos')
      .select('item_id')
      .in('item_id', sobrantes);
    if (eAdel) throw errMigracion(eAdel) ?? new Error(eAdel.message);
    const protegidos: Record<string, true> = {};
    for (const row of conAdelanto ?? []) protegidos[String((row as { item_id: string }).item_id)] = true;
    const borrar = sobrantes.filter(
      (id) => !protegidos[id] && tipoPorId[id] !== 'adelanto_prestaciones',
    );
    if (borrar.length > 0) {
      const { error: eDel } = await db.from('ci_nomina_obra_items').delete().in('id', borrar);
      if (eDel) throw new Error(eDel.message);
    }
  }

  const itemIds: Record<string, string> = {};
  for (const row of saved ?? []) {
    const eid = String((row as { empleado_id: string }).empleado_id);
    const tipo = String((row as { tipo: string }).tipo);
    itemIds[`${eid}:${tipo}`] = String((row as { id: string }).id);
  }

  return { periodo_id: periodoId, previews, item_ids: itemIds };
}

export async function registrarAdelantoPrestaciones(
  db: SupabaseClient,
  args: {
    itemId: string;
    solicitudTexto: string;
    firmanteNombre?: string | null;
    firmar: boolean;
  },
): Promise<{ adelanto_id: string }> {
  const { data: item, error: eItem } = await db
    .from('ci_nomina_obra_items')
    .select('id, empleado_id, tipo, total_usd, total_ves, snapshot, periodo_id')
    .eq('id', args.itemId)
    .maybeSingle();
  const mig = errMigracion(eItem);
  if (mig) throw mig;
  if (eItem || !item) throw new Error(eItem?.message ?? 'Ítem de adelanto no encontrado.');
  if (String((item as { tipo: string }).tipo) !== 'adelanto_prestaciones') {
    throw new Error('Este ítem no es un adelanto de prestaciones.');
  }

  const { data: per, error: ePer } = await db
    .from('ci_nomina_obra_periodos')
    .select('proyecto_id')
    .eq('id', (item as { periodo_id: string }).periodo_id)
    .maybeSingle();
  if (ePer || !per) throw new Error(ePer?.message ?? 'Periodo no encontrado.');

  const snap = (item as { snapshot?: { montoGarantiaPrestacionesVes?: number; anticipoPrestacionesVes?: number } })
    .snapshot;
  const garantia = Number(snap?.montoGarantiaPrestacionesVes ?? 0);
  /** Lo que se anticipa (máx. 75%); recibos viejos sin el dato: la garantía completa. */
  const anticipo = Number(snap?.anticipoPrestacionesVes ?? garantia);
  const empleadoId = String((item as { empleado_id: string }).empleado_id);
  const proyectoId = String((per as { proyecto_id: string }).proyecto_id);

  const { data: previo } = await db
    .from('ci_nomina_obra_adelantos')
    .select('id')
    .eq('item_id', args.itemId)
    .maybeSingle();
  const yaRegistrado = Boolean(previo);

  const { data: adelanto, error: eAd } = await db
    .from('ci_nomina_obra_adelantos')
    .upsert(
      {
        item_id: args.itemId,
        empleado_id: empleadoId,
        proyecto_id: proyectoId,
        solicitud_texto: args.solicitudTexto.trim() || SOLICITUD_ANTICIPO_SEPTIMA_TEXTO,
        firmante_nombre: args.firmanteNombre?.trim() || null,
        firmado_at: args.firmar ? new Date().toISOString() : null,
        monto_usd: (item as { total_usd: number }).total_usd,
        monto_ves: (item as { total_ves: number }).total_ves,
        garantia_ves: garantia,
      },
      { onConflict: 'item_id' },
    )
    .select('id')
    .single();
  if (eAd || !adelanto) throw errMigracion(eAd) ?? new Error(eAd?.message ?? 'No se pudo registrar el adelanto.');

  if (!yaRegistrado) {
    const { data: saldo } = await db
      .from('ci_prestaciones_saldo')
      .select('acumulado_ves, adelantado_ves')
      .eq('empleado_id', empleadoId)
      .eq('proyecto_id', proyectoId)
      .maybeSingle();
    const acum = Number((saldo as { acumulado_ves?: number } | null)?.acumulado_ves ?? 0) + garantia;
    const adel = Number((saldo as { adelantado_ves?: number } | null)?.adelantado_ves ?? 0) + anticipo;
    await db.from('ci_prestaciones_saldo').upsert(
      {
        empleado_id: empleadoId,
        proyecto_id: proyectoId,
        acumulado_ves: acum,
        adelantado_ves: adel,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'empleado_id,proyecto_id' },
    );
  }

  return { adelanto_id: String((adelanto as { id: string }).id) };
}
