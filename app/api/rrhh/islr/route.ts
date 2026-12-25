import { NextResponse } from 'next/server';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { ariDesdeFila, cargarParametrosIslr, listarParametrosIslr } from '@/lib/nomina/islrServer';
import { calcularPorcentajeAri, tarifaDesdeJson } from '@/lib/nomina/islr';

export const dynamic = 'force-dynamic';

const HINT = 'Falta aplicar la migración 462_rrhh_islr_retencion.sql.';
const falta = (m: string) => /(rrhh_islr_|schema cache|does not exist|42P01)/i.test(m);

/** GET ?anio= — parámetros ISLR (vigencias) y AR-I de los trabajadores del año. */
export async function GET(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const db = admin.client;
  const anio = Number(new URL(req.url).searchParams.get('anio')) || new Date().getFullYear();
  const parametros = await listarParametrosIslr(db);
  const vigentes = await cargarParametrosIslr(db);
  const { data: aris, error } = await db.from('rrhh_islr_ari_trabajador').select('*').eq('anio', anio);
  const { data: emps } = await db
    .from('ci_empleados')
    .select('id, nombre_completo, cedula, documento, cargo_nombre, entidad_id, estatus')
    .order('nombre_completo')
    .limit(3000);
  const { data: ents } = await db.from('ci_entidades').select('id, nombre');
  return NextResponse.json({
    anio,
    parametros,
    vigentes,
    aris: ((aris ?? []) as Array<Record<string, unknown>>).map(ariDesdeFila),
    trabajadores: emps ?? [],
    entidades: ents ?? [],
    migracion_pendiente: Boolean(error && falta(error.message)),
  });
}

/**
 * POST — guarda datos.
 * { tipo: 'parametros', vigente_desde, unidad_tributaria_ves, tarifa?, deduccion_unica_ut?, ... }
 * { tipo: 'ari', empleado_id, anio, remuneracion_anual_estimada_ves, tipo_desgravamen, desgravamen_detallado_ves, cargas_familiares, porcentaje_manual?, porcentaje_retencion? }
 */
export async function POST(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const db = admin.client;
  let b: Record<string, unknown>;
  try {
    b = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  const numONull = (v: unknown) => {
    if (v == null || v === '') return null;
    const x = Number(String(v).replace(',', '.'));
    return Number.isFinite(x) ? x : null;
  };

  if (b.tipo === 'parametros') {
    const vigente = String(b.vigente_desde ?? '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(vigente)) return NextResponse.json({ error: 'Indica la vigencia (AAAA-MM-DD).' }, { status: 400 });
    const ut = numONull(b.unidad_tributaria_ves);
    if (ut != null && ut <= 0) return NextResponse.json({ error: 'La unidad tributaria debe ser mayor que cero.' }, { status: 400 });
    const modo = b.ut_modo === 'tasa_bcv_moneda_mayor' ? 'tasa_bcv_moneda_mayor' : 'fijo';
    const tasaMayor = numONull(b.ut_tasa_bcv_moneda_mayor_ves);
    if (tasaMayor != null && tasaMayor <= 0) {
      return NextResponse.json({ error: 'La tasa BCV de la moneda de mayor valor debe ser mayor que cero.' }, { status: 400 });
    }
    if (modo === 'fijo' && ut == null) return NextResponse.json({ error: 'Indica el valor fijo de la unidad tributaria.' }, { status: 400 });
    if (modo === 'tasa_bcv_moneda_mayor' && tasaMayor == null) {
      return NextResponse.json({ error: 'Indica la tasa BCV del euro (moneda de mayor valor).' }, { status: 400 });
    }
    const fila: Record<string, unknown> = {
      vigente_desde: vigente,
      unidad_tributaria_ves: ut,
      ut_modo: modo,
      ut_tasa_bcv_moneda_mayor_ves: tasaMayor,
      updated_at: new Date().toISOString(),
    };
    if (b.tarifa !== undefined) fila.tarifa = tarifaDesdeJson(b.tarifa);
    for (const k of ['deduccion_unica_ut', 'rebaja_personal_ut', 'rebaja_carga_familiar_ut', 'minimo_estimado_ut']) {
      const v = numONull(b[k]);
      if (v != null && v >= 0) fila[k] = v;
    }
    if (b.notas !== undefined) fila.notas = b.notas ? String(b.notas).slice(0, 1000) : null;
    const { error } = await db.from('rrhh_islr_parametros').upsert(fila as never, { onConflict: 'vigente_desde' });
    if (error) return NextResponse.json({ error: error.message, hint: falta(error.message) ? HINT : undefined }, { status: falta(error.message) ? 503 : 500 });
    return NextResponse.json({ ok: true });
  }

  if (b.tipo === 'ari') {
    const empleadoId = String(b.empleado_id ?? '').trim();
    const anio = Number(b.anio);
    if (!empleadoId || !(anio >= 2000 && anio <= 2100)) return NextResponse.json({ error: 'Falta el trabajador o el año.' }, { status: 400 });
    const ari = {
      remuneracion_anual_estimada_ves: numONull(b.remuneracion_anual_estimada_ves),
      tipo_desgravamen: (b.tipo_desgravamen === 'detallado' ? 'detallado' : 'unica') as 'unica' | 'detallado',
      desgravamen_detallado_ves: numONull(b.desgravamen_detallado_ves),
      cargas_familiares: Math.max(0, Math.round(Number(b.cargas_familiares) || 0)),
    };
    const params = await cargarParametrosIslr(db, `${anio}-12-31`);
    const r = calcularPorcentajeAri(ari, params);
    const manual = b.porcentaje_manual === true;
    const pctManual = numONull(b.porcentaje_retencion);
    if (manual && (pctManual == null || pctManual < 0 || pctManual > 34)) {
      return NextResponse.json({ error: 'El porcentaje manual debe estar entre 0 y 34.' }, { status: 400 });
    }
    const fila = {
      empleado_id: empleadoId,
      anio,
      ...ari,
      porcentaje_manual: manual,
      porcentaje_retencion: manual ? pctManual : r.ok ? r.porcentaje : null,
      detalle: { ...r },
      fecha_presentacion: /^\d{4}-\d{2}-\d{2}$/.test(String(b.fecha_presentacion ?? '')) ? String(b.fecha_presentacion) : null,
      notas: b.notas ? String(b.notas).slice(0, 1000) : null,
      updated_at: new Date().toISOString(),
    };
    const { data, error } = await db
      .from('rrhh_islr_ari_trabajador')
      .upsert(fila as never, { onConflict: 'empleado_id,anio' })
      .select('*')
      .maybeSingle();
    if (error) return NextResponse.json({ error: error.message, hint: falta(error.message) ? HINT : undefined }, { status: falta(error.message) ? 503 : 500 });
    return NextResponse.json({ ok: true, ari: ariDesdeFila((data ?? fila) as Record<string, unknown>), calculo: r });
  }

  return NextResponse.json({ error: 'Tipo inválido.' }, { status: 400 });
}
