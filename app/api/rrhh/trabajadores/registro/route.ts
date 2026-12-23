import { NextResponse } from 'next/server';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { ordenarEntidadesDimaquinasPrimero } from '@/lib/rrhh/captacion/server';
import { CARGOS_OBREROS } from '@/lib/constants/cargosObreros';
import { cargarFilasTabulador } from '@/lib/nomina/tabuladorObreroServer';
import { tabuladorVigente } from '@/lib/nomina/tabuladorObrero';
import { digitosCedula, validarRegistro, type EntradaRegistro } from '@/lib/rrhh/registroTrabajadores';
import {
  cargarCatalogosRegistro,
  crearTrabajadorRegistrado,
  indiceCedulasExistentes,
} from '@/lib/rrhh/registroTrabajadoresServer';

export const dynamic = 'force-dynamic';

/** GET — catálogos para el formulario: entidades, obras, cargos con nivel y salario diario vigente. */
export async function GET(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const db = admin.client;
  const cat = await cargarCatalogosRegistro(db);
  const fecha = (new URL(req.url).searchParams.get('fecha') ?? new Date().toISOString()).slice(0, 10);
  const filas = await cargarFilasTabulador(db);
  const vig = tabuladorVigente(filas, fecha);
  const salarioPorNivel = new Map<number, number>();
  for (const f of vig.filas as Array<{ nivel: number; salario_diario_ves: number }>) {
    salarioPorNivel.set(Number(f.nivel), Number(f.salario_diario_ves));
  }
  const { data: legal } = await db
    .from('ci_config_nomina_legal')
    .select('salario_minimo_mensual_ves')
    .lte('vigencia_desde', fecha)
    .order('vigencia_desde', { ascending: false })
    .limit(1)
    .maybeSingle();
  return NextResponse.json({
    entidades: ordenarEntidadesDimaquinasPrimero(cat.entidades),
    proyectos: cat.proyectos,
    cargos: CARGOS_OBREROS.map((c) => ({
      codigo: c.codigo,
      nombre: c.nombre,
      nivel: c.nivel,
      salario_diario_ves: salarioPorNivel.get(c.nivel) ?? null,
    })),
    tabulador_vigencia: vig.filas[0]?.vigencia_desde ?? null,
    salario_minimo_mensual_ves: Number((legal as { salario_minimo_mensual_ves?: number } | null)?.salario_minimo_mensual_ves ?? 130),
  });
}

/** POST — registra un trabajador real. Body: EntradaRegistro. ?verificar=1 solo valida. */
export async function POST(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const db = admin.client;
  let body: EntradaRegistro;
  try {
    body = (await req.json()) as EntradaRegistro;
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  const cat = await cargarCatalogosRegistro(db);
  const v = validarRegistro(body, cat);
  const existentes = await indiceCedulasExistentes(db);
  const dup = v.cedula ? existentes.get(digitosCedula(v.cedula)) : undefined;
  if (dup) v.errores.push(`Ya existe un trabajador con la cédula ${v.cedula}: ${dup.nombre || dup.id}`);

  const soloVerificar = new URL(req.url).searchParams.get('verificar') === '1';
  if (soloVerificar || v.errores.length) {
    return NextResponse.json(
      { ok: v.errores.length === 0, errores: v.errores, avisos: v.avisos, duplicado: dup ?? null, validado: v },
      { status: v.errores.length && !soloVerificar ? 400 : 200 },
    );
  }
  const creado = await crearTrabajadorRegistrado(db, v, {
    actorId: (acceso as { userId?: string | null }).userId ?? null,
    origen: 'formulario',
  });
  if ('error' in creado) return NextResponse.json({ error: creado.error }, { status: 500 });
  return NextResponse.json({ ok: true, id: creado.id, avisos: v.avisos });
}
