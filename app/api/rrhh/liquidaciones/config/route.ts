import { NextResponse } from 'next/server';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { contarTrabajadoresEntidad } from '@/lib/nomina/contextoPatronal';
import {
  esModalidad,
  cargarConfigLiquidacion,
  esFaltaMigracion,
  HINT_MIGRACION_429,
  listarModalidades,
} from '@/lib/nomina/liquidacionServer';

export const dynamic = 'force-dynamic';

export async function GET() {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  try {
    const [modalidades, config] = await Promise.all([
      listarModalidades(admin.client),
      cargarConfigLiquidacion(admin.client),
    ]);
    const { data: ents } = await admin.client.from('ci_entidades').select('id, nombre, rif, tipo').order('nombre');
    const { data: legales } = await admin.client
      .from('ci_config_nomina_legal')
      .select('*')
      .order('vigencia_desde', { ascending: false });
    const { data: params } = await admin.client
      .from('rrhh_nomina_parametros_entidad')
      .select('entidad_id, lopcymat_tasa, trabajadores_declarados, notas');
    const porEntidad = new Map(
      ((params ?? []) as Array<{ entidad_id: string }>).map((p) => [String(p.entidad_id), p]),
    );
    const entidadesNomina = await Promise.all(
      ((ents ?? []) as Array<{ id: string; nombre: string }>).map(async (e) => ({
        ...e,
        ...(porEntidad.get(String(e.id)) ?? { lopcymat_tasa: null, trabajadores_declarados: null }),
        trabajadores_sistema: await contarTrabajadoresEntidad(admin.client, String(e.id)).catch(() => null),
      })),
    );
    return NextResponse.json({
      modalidades,
      config,
      entidades: ents ?? [],
      legales: legales ?? [],
      entidades_nomina: entidadesNomina,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Error';
    return NextResponse.json({ error: msg, hint: esFaltaMigracion(msg) ? HINT_MIGRACION_429 : undefined }, { status: 500 });
  }
}

/**
 * POST { id?, entidad_id?, nombre_empresa, modalidad, prorrateo_ultimo_mes, vigencia_desde }
 * Crea o actualiza la modalidad de una empresa. Si la empresa no está en ci_entidades se guarda por nombre;
 * si luego se indica entidad_id, queda enlazada.
 */
export async function POST(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  let b: Record<string, unknown>;
  try {
    b = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  const modalidad = esModalidad(b.modalidad) ? b.modalidad : null;
  if (!modalidad) return NextResponse.json({ error: 'Modalidad debe ser «paquete», «convencion» o «ley».' }, { status: 400 });
  let nombre = String(b.nombre_empresa ?? '').trim();
  const entidadId = b.entidad_id ? String(b.entidad_id) : null;
  if (entidadId && !nombre) {
    const { data: en } = await admin.client.from('ci_entidades').select('nombre').eq('id', entidadId).maybeSingle();
    nombre = String((en as { nombre?: string } | null)?.nombre ?? '');
  }
  if (!nombre) return NextResponse.json({ error: 'Indica la empresa.' }, { status: 400 });
  const vigencia = /^\d{4}-\d{2}-\d{2}$/.test(String(b.vigencia_desde ?? ''))
    ? String(b.vigencia_desde)
    : new Date().toISOString().slice(0, 10);
  const fila = {
    entidad_id: entidadId,
    nombre_empresa: nombre.slice(0, 200),
    modalidad,
    prorrateo_ultimo_mes: b.prorrateo_ultimo_mes === true,
    vigencia_desde: vigencia,
    notas: b.notas ? String(b.notas).slice(0, 1000) : null,
  };
  const q = b.id
    ? admin.client.from('rrhh_liquidacion_modalidad_entidad').update(fila as never).eq('id', String(b.id))
    : admin.client.from('rrhh_liquidacion_modalidad_entidad').insert(fila as never);
  const { error } = await q;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

const CAMPOS_LEGALES = [
  'vacaciones_dias_base',
  'vacaciones_dias_adicionales_por_anio',
  'vacaciones_dias_adicionales_max',
  'bono_vacacional_dias_base',
  'bono_vacacional_dias_adicionales_por_anio',
  'bono_vacacional_dias_max',
  'utilidades_dias_anuales',
  'dias_anio_alicuota',
  'prestaciones_dias_por_trimestre',
  'prestaciones_dias_adicionales_por_anio',
  'prestaciones_dias_adicionales_max',
  'prestaciones_dias_por_mes_menos_3_meses',
  'prestaciones_dias_retroactivo_por_anio',
  'prestaciones_tasa_interes_anual',
  'paquete_dias_por_mes',
  'cct_vacaciones_bono_dias_anuales',
  'cct_vacaciones_dias_disfrute',
  'cct_utilidades_dias_anuales',
  'cct_fraccion_dias_minimos',
  'cct_prestaciones_dias_por_mes',
  'cct_bono_vacacional_dias_alicuota',
  // Correcciones legales (migración 433)
  'ivss_trabajador',
  'rpe_trabajador',
  'faov_trabajador',
  'ivss_patronal',
  'rpe_patronal',
  'faov_patronal',
  'inces_patronal',
  'ivss_tope_salarios_minimos',
  'salario_minimo_mensual_ves',
  'rpe_tope_salarios_minimos',
  'semanas_por_anio_tope',
  'pensiones_patronal',
  'ingreso_minimo_integral_usd',
  'cestaticket_oficina_mensual_usd',
  'inces_min_trabajadores',
  'lopcymat_patronal',
] as const;

const BOOLEANOS_LEGALES = [
  'faov_base_integral',
  'pensiones_aplica',
  'oficina_garantiza_ingreso_minimo',
] as const;

/** PUT { vigencia_desde, ...parámetros } — crea una nueva vigencia o actualiza la existente. */
export async function PUT(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  let b: Record<string, unknown>;
  try {
    b = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  const vigencia = String(b.vigencia_desde ?? '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(vigencia)) {
    return NextResponse.json({ error: 'Indica la vigencia (AAAA-MM-DD).' }, { status: 400 });
  }
  const patch: Record<string, unknown> = {};
  for (const k of CAMPOS_LEGALES) {
    if (b[k] !== undefined && b[k] !== null && b[k] !== '' && Number.isFinite(Number(b[k]))) patch[k] = Number(b[k]);
  }
  if (b.prestaciones_anticipar_trimestre_iniciado !== undefined) {
    patch.prestaciones_anticipar_trimestre_iniciado = b.prestaciones_anticipar_trimestre_iniciado === true;
  }
  for (const k of BOOLEANOS_LEGALES) {
    if (typeof b[k] === 'boolean') patch[k] = b[k];
  }
  if (patch.inces_min_trabajadores !== undefined) {
    patch.inces_min_trabajadores = Math.max(0, Math.round(Number(patch.inces_min_trabajadores)));
  }
  const { data: existe } = await admin.client
    .from('ci_config_nomina_legal')
    .select('id')
    .eq('vigencia_desde', vigencia)
    .maybeSingle();
  const { error } = existe
    ? await admin.client.from('ci_config_nomina_legal').update(patch as never).eq('vigencia_desde', vigencia)
    : await admin.client.from('ci_config_nomina_legal').insert({ vigencia_desde: vigencia, ...patch } as never);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

/**
 * PATCH { entidad_id, lopcymat_tasa?: number | null (fracción, 0 a 0,10), trabajadores_declarados?: number | null }
 * Parámetros de nómina de una entidad empleadora: tasa LOPCYMAT propia y número de trabajadores declarado (INCES).
 */
export async function PATCH(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  let b: Record<string, unknown>;
  try {
    b = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  const entidadId = String(b.entidad_id ?? '').trim();
  if (!entidadId) return NextResponse.json({ error: 'Falta la entidad.' }, { status: 400 });
  const fila: Record<string, unknown> = { entidad_id: entidadId, updated_at: new Date().toISOString() };
  if ('lopcymat_tasa' in b) {
    if (b.lopcymat_tasa === null || b.lopcymat_tasa === '') fila.lopcymat_tasa = null;
    else {
      const t = Number(b.lopcymat_tasa);
      if (!Number.isFinite(t) || t < 0 || t > 0.1) {
        return NextResponse.json({ error: 'La tasa LOPCYMAT debe estar entre 0 y 0,10 (0 % a 10 %).' }, { status: 400 });
      }
      fila.lopcymat_tasa = t;
    }
  }
  if ('trabajadores_declarados' in b) {
    if (b.trabajadores_declarados === null || b.trabajadores_declarados === '') fila.trabajadores_declarados = null;
    else {
      const n = Number(b.trabajadores_declarados);
      if (!Number.isFinite(n) || n < 0) return NextResponse.json({ error: 'Número de trabajadores inválido.' }, { status: 400 });
      fila.trabajadores_declarados = Math.round(n);
    }
  }
  const { error } = await admin.client
    .from('rrhh_nomina_parametros_entidad')
    .upsert(fila as never, { onConflict: 'entidad_id' });
  if (error) {
    const falta = /rrhh_nomina_parametros_entidad/.test(error.message);
    return NextResponse.json(
      { error: error.message, hint: falta ? 'Falta aplicar la migración 433.' : undefined },
      { status: falta ? 503 : 500 },
    );
  }
  return NextResponse.json({ ok: true });
}
