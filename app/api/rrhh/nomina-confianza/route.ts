import { NextResponse } from 'next/server';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { calcularNominaCompleta } from '@/lib/nomina/calcularNominaCompleta';
import { inferirClasePagoObra } from '@/lib/nomina/reglasPagoObra';
import { salarioTabuladorTrabajador } from '@/lib/nomina/tabuladorObreroServer';
import { obtenerTasaBcvVesPorUsd } from '@/lib/finanzas/bcvTasaPorFecha';
import { calcularBeneficios, combinarBeneficios, normalizarBeneficios, type Beneficios } from '@/lib/rrhh/beneficiosConfianza';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const HINT_440 = 'Falta aplicar la migración 440_rrhh_obreros_confianza_entidad_beneficios.sql en Supabase.';
const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * GET ?entidad_id=&fecha= — nómina semanal de la entidad para obreros de confianza,
 * con sus beneficios adicionales. Semana completa (5 días laborados) por defecto.
 */
export async function GET(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const db = admin.client;
  const q = new URL(req.url).searchParams;
  const entidadId = (q.get('entidad_id') ?? '').trim();
  const fecha = (q.get('fecha') ?? '').slice(0, 10) || new Date().toISOString().slice(0, 10);

  const { data: ents } = await db.from('ci_entidades').select('id,nombre').order('nombre').limit(300);
  const entidades = ((ents ?? []) as Array<{ id: string; nombre: string | null }>).map((e) => ({ id: e.id, nombre: e.nombre ?? '' }));

  const { data: fichas, error } = await db
    .from('rrhh_liquidacion_trabajador')
    .select('*')
    .eq('nomina_ambito', 'entidad')
    .limit(2000);
  if (error) return NextResponse.json({ error: error.message, hint: HINT_440, entidades, filas: [] });

  const fichasArr = (fichas ?? []) as Array<Record<string, unknown>>;
  const ids = fichasArr.map((f) => String(f.empleado_id));
  const fichaDe = new Map(fichasArr.map((f) => [String(f.empleado_id), f]));

  let empleados: Array<Record<string, unknown>> = [];
  if (ids.length) {
    let eq = db.from('ci_empleados').select('id,nombre_completo,cedula,documento,cargo_codigo,cargo_nombre,entidad_id,estado,estatus').in('id', ids).limit(2000);
    const { data } = await eq;
    empleados = (data ?? []) as Array<Record<string, unknown>>;
  }
  if (entidadId) {
    empleados = empleados.filter((e) => String(e.entidad_id ?? fichaDe.get(String(e.id))?.entidad_id ?? '') === entidadId);
  }

  const tasa = await obtenerTasaBcvVesPorUsd(fecha, { supabase: db });
  const tasaBcv = Number(tasa.tasa_bcv_ves_por_usd) || 0;

  const [{ data: benEnt }, { data: benTrab }] = await Promise.all([
    db.from('rrhh_beneficios_entidad').select('entidad_id,beneficios').limit(300),
    ids.length ? db.from('rrhh_beneficios_trabajador').select('empleado_id,beneficios').in('empleado_id', ids) : Promise.resolve({ data: [] }),
  ]);
  const benEntDe = new Map(((benEnt ?? []) as Array<{ entidad_id: string; beneficios: unknown }>).map((b) => [b.entidad_id, normalizarBeneficios(b.beneficios)]));
  const benTrabDe = new Map(((benTrab ?? []) as Array<{ empleado_id: string; beneficios: unknown }>).map((b) => [b.empleado_id, normalizarBeneficios(b.beneficios)]));
  const nomEnt = new Map(entidades.map((e) => [e.id, e.nombre]));

  const filas = [];
  for (const e of empleados) {
    const id = String(e.id);
    const f = fichaDe.get(id) ?? {};
    const entId = String(e.entidad_id ?? f.entidad_id ?? '') || null;
    const tab = await salarioTabuladorTrabajador(db, id, { fecha, tasaBcv }).catch(() => null);
    const diario = tab?.salarioDiarioVes != null ? Number(tab.salarioDiarioVes) : null;
    const base = calcularNominaCompleta({
      clase: inferirClasePagoObra(e.cargo_codigo as string | null, e.cargo_nombre as string | null),
      tipo: 'semanal',
      diasLaborados: 5,
      tasaBcvPago: tasaBcv,
      tasaAnclaCestaBcv: tasaBcv,
      cargoCodigo: (e.cargo_codigo as string | null) ?? null,
      cargoNombre: (e.cargo_nombre as string | null) ?? null,
      diarioTabuladorVes: diario,
    });
    const semanalTab = tab?.salarioSemanalVes != null ? Number(tab.salarioSemanalVes) : r2((diario ?? 0) * 7);
    const beneficios: Beneficios = combinarBeneficios(entId ? benEntDe.get(entId) ?? {} : {}, benTrabDe.get(id) ?? {});
    const ben = calcularBeneficios(beneficios, semanalTab, tasaBcv);
    const tasaOk = tasaBcv > 0;
    // Beneficios salariales entran a la base de deducciones; se recalculan las deducciones sobre esa base.
    let dedExtraVes = 0;
    if (ben.salarialVes > 0) {
      const conBen = calcularNominaCompleta({
        clase: inferirClasePagoObra(e.cargo_codigo as string | null, e.cargo_nombre as string | null),
        tipo: 'semanal',
        diasLaborados: 5,
        tasaBcvPago: tasaBcv,
        tasaAnclaCestaBcv: tasaBcv,
        cargoCodigo: (e.cargo_codigo as string | null) ?? null,
        cargoNombre: (e.cargo_nombre as string | null) ?? null,
        diarioTabuladorVes: diario != null ? diario + ben.salarialVes / 7 : null,
      });
      dedExtraVes = Math.max(0, r2(conBen.deducciones.totalTrabajadorVes - base.deducciones.totalTrabajadorVes));
    }
    const netoVes = r2(base.netoVes + ben.salarialVes + ben.noSalarialVes - dedExtraVes);
    filas.push({
      empleado_id: id,
      nombre: String(e.nombre_completo ?? ''),
      cedula: String(e.cedula ?? e.documento ?? ''),
      cargo: [e.cargo_codigo, e.cargo_nombre].filter(Boolean).join(' '),
      entidad_id: entId,
      entidad_nombre: entId ? nomEnt.get(entId) ?? null : null,
      modalidad: f.modalidad_override ?? null,
      salario_diario_ves: diario,
      salario_semanal_tabulador_ves: semanalTab,
      base_neto_ves: base.netoVes,
      base_neto_usd: base.netoUsd,
      beneficios: ben.lineas,
      beneficios_salarial_ves: ben.salarialVes,
      beneficios_no_salarial_ves: ben.noSalarialVes,
      deducciones_beneficios_ves: dedExtraVes,
      neto_ves: netoVes,
      neto_usd: tasaOk ? r2(netoVes / tasaBcv) : null,
      beneficios_trabajador: benTrabDe.get(id) ?? {},
      beneficios_entidad: entId ? benEntDe.get(entId) ?? {} : {},
    });
  }

  return NextResponse.json({
    entidades,
    fecha,
    tasa_bcv: tasaBcv,
    filas,
    beneficios_entidad: entidadId ? benEntDe.get(entidadId) ?? {} : {},
    nota: 'Cálculo semanal con semana completa (5 días laborados). Los beneficios marcados como salariales aumentan la base de deducciones; los no salariales se suman al neto sin deducciones.',
  });
}

/** PUT { ambito: 'entidad' | 'trabajador', id, beneficios } — guarda beneficios por entidad (defecto) o por trabajador. */
export async function PUT(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const b = (await req.json().catch(() => ({}))) as { ambito?: string; id?: string; beneficios?: unknown };
  const id = String(b.id ?? '').trim();
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'Falta la entidad o el trabajador.' }, { status: 400 });
  const beneficios = normalizarBeneficios(b.beneficios);
  const actor = (acceso as { userId?: string | null }).userId ?? null;
  const tabla = b.ambito === 'entidad' ? 'rrhh_beneficios_entidad' : 'rrhh_beneficios_trabajador';
  const clave = b.ambito === 'entidad' ? 'entidad_id' : 'empleado_id';
  const { error } = await admin.client
    .from(tabla)
    .upsert({ [clave]: id, beneficios, updated_by: actor, updated_at: new Date().toISOString() } as never, { onConflict: clave });
  if (error) return NextResponse.json({ error: error.message, hint: HINT_440 }, { status: 500 });
  return NextResponse.json({ ok: true, beneficios });
}
