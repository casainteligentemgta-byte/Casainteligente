import { NextResponse } from 'next/server';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { CARGOS_OBREROS } from '@/lib/constants/cargosObreros';
import { tabuladorVigente, type FilaTabuladorNivel } from '@/lib/nomina/tabuladorObrero';
import { cargarFilasTabulador, HINT_MIGRACION_430 } from '@/lib/nomina/tabuladorObreroServer';

export const dynamic = 'force-dynamic';

/** GET ?fecha= — tabulador de obreros por nivel: vigente, historial y cargos por nivel. */
export async function GET(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const fecha = (new URL(req.url).searchParams.get('fecha') ?? new Date().toISOString()).slice(0, 10);
  const todas = await cargarFilasTabulador(admin.client);
  const vig = tabuladorVigente(todas, fecha);
  const { salario_minimo_mensual_ves } = await (async () => {
    const { data } = await admin.client
      .from('ci_config_nomina_legal')
      .select('salario_minimo_mensual_ves')
      .lte('vigencia_desde', fecha)
      .order('vigencia_desde', { ascending: false })
      .limit(1)
      .maybeSingle();
    return { salario_minimo_mensual_ves: Number((data as { salario_minimo_mensual_ves?: number } | null)?.salario_minimo_mensual_ves ?? 130) };
  })();
  return NextResponse.json({
    fecha,
    vigente: vig.filas,
    origen: vig.origen,
    historial: [...todas].sort((a, b) => b.vigencia_desde.localeCompare(a.vigencia_desde) || a.nivel - b.nivel),
    cargos: CARGOS_OBREROS.map((c) => ({ codigo: c.codigo, nombre: c.nombre, nivel: c.nivel })),
    salarioMinimoMensualVes: salario_minimo_mensual_ves,
    migracionPendiente: todas.length === 0,
    hint: todas.length === 0 ? HINT_MIGRACION_430 : undefined,
  });
}

/**
 * POST { vigencia_desde, referencia?, niveles: [{ nivel, salario_diario_ves }] }
 * Guarda (o actualiza) el tabulador de una vigencia.
 */
export async function POST(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  let body: { vigencia_desde?: string; referencia?: string; niveles?: Array<{ nivel: number; salario_diario_ves: number }> };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  const vig = String(body.vigencia_desde ?? '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(vig)) return NextResponse.json({ error: 'Indica la fecha de vigencia.' }, { status: 400 });
  const filas: Array<Record<string, unknown>> = [];
  for (const n of body.niveles ?? []) {
    const nivel = Math.round(Number(n.nivel));
    const v = Number(n.salario_diario_ves);
    if (nivel < 1 || nivel > 9 || !Number.isFinite(v) || v < 0) {
      return NextResponse.json({ error: 'Nivel o salario inválido.' }, { status: 400 });
    }
    filas.push({
      nivel,
      salario_diario_ves: v,
      vigencia_desde: vig,
      referencia: body.referencia ? String(body.referencia).slice(0, 500) : null,
      created_by: acceso.userId ?? null,
    });
  }
  if (filas.length === 0) return NextResponse.json({ error: 'Indica al menos un nivel.' }, { status: 400 });
  const { error } = await admin.client
    .from('rrhh_tabulador_niveles')
    .upsert(filas as never, { onConflict: 'nivel,vigencia_desde' });
  if (error) return NextResponse.json({ error: error.message, hint: HINT_MIGRACION_430 }, { status: 500 });
  return NextResponse.json({ ok: true });
}

export type { FilaTabuladorNivel };
