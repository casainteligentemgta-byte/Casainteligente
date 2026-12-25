import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { resolverTasaBcvVesPorUsd } from '@/lib/finanzas/bcvTasaPorFecha';
import {
  historialesSemanas,
  guardarPeriodoNomina,
  previewItemsNomina,
  SEMANA_PAGADA_MSG,
  type ItemEntradaNomina,
} from '@/lib/nomina/persistirSemanaObra';
import {
  esClasePagoObra,
  type ClasePagoObra,
  rachaQuintaSemana,
  type RachaQuinta,
  TASA_ANCLA_CESTA_BCV,
} from '@/lib/nomina/reglasPagoObra';
import { domingoDeSemanaIso, esMigracionNomina333Pendiente, lunesDeSemanaIso } from '@/lib/nomina/semanaIsoNomina';
import { cargarArreglosPagoPorEmpleado } from '@/lib/nomina/arreglosPagoContrato';
import { cargarConfigNominaLegal } from '@/lib/nomina/cargarConfigLegal';
import { cargarContextoPatronalProyecto } from '@/lib/nomina/contextoPatronal';
import { configNominaConPoliticaEntidad } from '@/lib/nomina/perfilPoliticaServer';
import { cargarPorcentajesIslr } from '@/lib/nomina/islrServer';
import { cargarConceptosAsignados } from '@/lib/nomina/conceptosAplicados';
import { aplicarTabuladorAItems, cargarTabuladorNomina } from '@/lib/nomina/tabuladorObreroServer';

import { requireAlgunPermisoWeb } from '@/lib/auth/requirePermisoRoute';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

async function exigirSesion() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
}

function parseItems(raw: unknown): ItemEntradaNomina[] {
  if (!Array.isArray(raw)) return [];
  const out: ItemEntradaNomina[] = [];
  for (const r of raw) {
    const o = r as Record<string, unknown>;
    const empleado_id = String(o.empleado_id ?? '').trim();
    const claseRaw = String(o.clase ?? '').trim();
    if (!empleado_id || !esClasePagoObra(claseRaw)) continue;
    out.push({
      empleado_id,
      clase: claseRaw as ClasePagoObra,
      dias_laborados: Number(o.dias_laborados ?? 0),
      cargo_codigo: o.cargo_codigo != null ? String(o.cargo_codigo) : null,
      cargo_nombre: o.cargo_nombre != null ? String(o.cargo_nombre) : null,
      incluir_adelanto: o.incluir_adelanto !== false,
      otorgar_bono: o.otorgar_bono !== false,
      horas_extra: Number(o.horas_extra ?? 0) || 0,
      horas_nocturnas: Number(o.horas_nocturnas ?? 0) || 0,
      dias_feriado_trabajados: Number(o.dias_feriado_trabajados ?? 0) || 0,
      dias_descanso_trabajado: Number(o.dias_descanso_trabajado ?? 0) || 0,
    });
  }
  return out;
}

export async function GET(req: Request) {
  const acceso = await requireAlgunPermisoWeb(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;

  const user = await exigirSesion();
  if (!user) return NextResponse.json({ error: 'Inicia sesión.' }, { status: 401 });

  const url = new URL(req.url);
  const proyectoId = url.searchParams.get('proyecto_id')?.trim() ?? '';
  const semana = lunesDeSemanaIso(url.searchParams.get('semana')?.trim() || new Date().toISOString().slice(0, 10));
  if (!proyectoId) return NextResponse.json({ error: 'Falta proyecto_id.' }, { status: 400 });

  const admin = supabaseAdminForRoute();
  const db = admin.ok ? admin.client : await createClient();

  let { data, error } = await db
    .from('ci_nomina_obra_periodos')
    .select('id, semana_inicio, semana_fin, tasa_bcv_pago, tasa_ancla_cesta_bcv, tasa_bcv_fecha, estado, forma_pago, ci_nomina_obra_items(*)')
    .eq('proyecto_id', proyectoId)
    .eq('semana_inicio', semana)
    .maybeSingle();
  if (error && /tasa_bcv_fecha|forma_pago|schema cache|column/i.test(error.message)) {
    const retry = await db
      .from('ci_nomina_obra_periodos')
      .select('id, semana_inicio, semana_fin, tasa_bcv_pago, tasa_ancla_cesta_bcv, estado, ci_nomina_obra_items(*)')
      .eq('proyecto_id', proyectoId)
      .eq('semana_inicio', semana)
      .maybeSingle();
    data = retry.data as typeof data;
    error = retry.error;
  }
  if (error && esMigracionNomina333Pendiente(error.message)) {
    return NextResponse.json(
      { error: 'Migración 333 pendiente en Supabase (nómina semanal de obra).', code: 'MIGRATION_333' },
      { status: 503 },
    );
  }
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  // Cl. SÉPTIMA: racha de semanas seguidas y quintas acumuladas de cada trabajador de la semana guardada.
  const rachas: Record<string, RachaQuinta> = {};
  const itemsGuardados = ((data as { ci_nomina_obra_items?: { empleado_id: string; tipo: string }[] } | null)
    ?.ci_nomina_obra_items ?? []).filter((it) => it.tipo === 'semanal');
  if (itemsGuardados.length > 0) {
    try {
      const historiales = await historialesSemanas(
        db,
        itemsGuardados.map((it) => String(it.empleado_id)),
        null,
      );
      for (const id of Object.keys(historiales)) rachas[id] = rachaQuintaSemana(historiales[id]!, semana, null);
    } catch {
      /* sin racha: la semana se muestra igual */
    }
  }

  return NextResponse.json({
    semana_inicio: semana,
    semana_fin: domingoDeSemanaIso(semana),
    periodo: data ?? null,
    rachas,
  });
}

export async function POST(req: Request) {
  const acceso = await requireAlgunPermisoWeb(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;

  const user = await exigirSesion();
  if (!user) return NextResponse.json({ error: 'Inicia sesión.' }, { status: 401 });

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }

  const proyectoId = String(body.proyecto_id ?? '').trim();
  const semana = lunesDeSemanaIso(String(body.semana_inicio ?? body.semana ?? '').trim() || new Date().toISOString());
  const items = parseItems(body.items);
  const soloPreview = body.preview === true || body.guardar === false;
  if (!proyectoId) return NextResponse.json({ error: 'Falta proyecto_id.' }, { status: 400 });
  if (!items.length) return NextResponse.json({ error: 'No hay obreros en la semana.' }, { status: 400 });

  let tasaBcv = Number(body.tasa_bcv_pago);
  if (!Number.isFinite(tasaBcv) || tasaBcv <= 0) {
    const r = await resolverTasaBcvVesPorUsd(new Date().toISOString().slice(0, 10));
    tasaBcv = r.tasa_bcv_ves_por_usd;
  }
  // Cesta ticket fijado en dólares en el contrato: siempre la tasa BCV del día de la firma del acuerdo.
  const tasaAncla = TASA_ANCLA_CESTA_BCV;
  const tasaFecha = String(body.tasa_bcv_fecha ?? '').slice(0, 10) || new Date().toISOString().slice(0, 10);

  const admin = supabaseAdminForRoute();
  const db = admin.ok ? admin.client : await createClient();
  const configLegalBase = await cargarConfigNominaLegal(db, tasaFecha);
  const contextoPatronal = await cargarContextoPatronalProyecto(
    db,
    proyectoId,
    items.map((it) => it.empleado_id),
  );

  // Política laboral vigente de la entidad de la obra a la fecha de la semana (migración 460).
  const configLegal = await configNominaConPoliticaEntidad(
    db,
    configLegalBase,
    contextoPatronal.entidadId,
    domingoDeSemanaIso(semana),
  );

  // ISLR: porcentaje de retención de cada trabajador según su AR-I (migración 462).
  // La UT de un período distinto al anual es la vigente al inicio del período (lunes de la semana).
  const islrPorEmpleado = await cargarPorcentajesIslr(db, items.map((it) => it.empleado_id), semana);

  // Etapa 6: salario básico del obrero según el tabulador vigente y su cargo
  // (con override de la ficha). El cargo sale de la ficha si la pantalla no lo envía.
  let itemsTab = items;
  try {
    const tab = await cargarTabuladorNomina(
      db,
      domingoDeSemanaIso(semana),
      items.map((it) => it.empleado_id),
    );
    itemsTab = aplicarTabuladorAItems(items, tab);
  } catch {
    itemsTab = items;
  }

  // El monto de cada trabajador sale de su contrato, no de lo que envíe la pantalla.
  const arreglos = await cargarArreglosPagoPorEmpleado(
    db,
    proyectoId,
    items.map((it) => it.empleado_id),
  );
  for (const it of items) {
    const pactado = arreglos[it.empleado_id];
    it.sobre_usd = pactado?.semanalUsd ?? null;
    it.mensual_usd = pactado?.mensualUsd ?? null;
  }

  try {
    if (soloPreview) {
      const historialPorEmpleado = await historialesSemanas(
        db,
        itemsTab.map((it) => it.empleado_id),
        { proyectoId, semanaInicio: semana },
      );
      const conceptosPorEmpleado = await cargarConceptosAsignados(db, itemsTab.map((it) => it.empleado_id));
      const previews = previewItemsNomina({
        items: itemsTab,
        historialPorEmpleado,
        semanaInicio: semana,
        tasaBcvPago: tasaBcv,
        tasaAnclaCestaBcv: tasaAncla,
        tasaBcvFecha: tasaFecha,
        configLegal,
        contextoPatronal,
        islrPorEmpleado,
        conceptosPorEmpleado,
      });
      return NextResponse.json({
        preview: true,
        semana_inicio: semana,
        semana_fin: domingoDeSemanaIso(semana),
        tasa_bcv_pago: tasaBcv,
        tasa_ancla_cesta_bcv: tasaAncla,
        tasa_bcv_fecha: tasaFecha,
        items: previews,
      });
    }

    const saved = await guardarPeriodoNomina(db, {
      proyectoId,
      semanaInicio: semana,
      tasaBcvPago: tasaBcv,
      tasaAnclaCestaBcv: tasaAncla,
      tasaBcvFecha: tasaFecha,
      items: itemsTab,
      marcarPagado: body.marcar_pagado === true,
      reabrir: body.reabrir === true,
      configLegal,
      contextoPatronal,
      islrPorEmpleado,
    });
    return NextResponse.json({
      ok: true,
      semana_inicio: semana,
      semana_fin: domingoDeSemanaIso(semana),
      tasa_bcv_pago: tasaBcv,
      tasa_ancla_cesta_bcv: tasaAncla,
      tasa_bcv_fecha: tasaFecha,
      ...saved,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'No se pudo calcular la semana.';
    const status = msg.includes('Migración 333') ? 503 : msg === SEMANA_PAGADA_MSG || /congelad/i.test(msg) ? 409 : 400;
    return NextResponse.json(
      { error: msg, code: status === 503 ? 'MIGRATION_333' : undefined },
      { status },
    );
  }
}
