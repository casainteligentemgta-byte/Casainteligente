import { NextResponse } from 'next/server';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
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
    return NextResponse.json({ modalidades, config, entidades: ents ?? [], legales: legales ?? [] });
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
