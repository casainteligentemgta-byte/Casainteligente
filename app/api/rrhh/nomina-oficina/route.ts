import { NextResponse } from 'next/server';
import { requireAlgunPermisoWeb } from '@/lib/auth/requirePermisoRoute';
import { actorPuedeAprobarContratacion } from '@/lib/rrhh/captacion/aprobacion';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { bufferExcelNominaOficina, calcularNominaOficina } from '@/lib/nomina/nominaOficinaServer';
import {
  buscarPeriodoGuardado,
  esMigracion434Pendiente,
  guardarNominaOficina,
  leerNominaGuardada,
  MIGRACION_434_MSG,
  periodoGuardadoPorId,
} from '@/lib/nomina/nominaOficinaGuardar';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Nómina del personal de oficina (LOTTT), semanal con pago los viernes por defecto.
 * GET ?frecuencia=semanal|quincenal|mensual&fecha=AAAA-MM-DD&entidad_id=...[&formato=excel][&periodo_id=...]
 *   Si el período está guardado y aprobado/pagado, devuelve lo guardado (congelado).
 * POST { frecuencia, fecha, entidad_id, borrador } → guarda la nómina del período con su detalle.
 */
export async function GET(req: Request) {
  const acceso = await requireAlgunPermisoWeb(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;

  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const db = admin.client;

  const q = new URL(req.url).searchParams;
  try {
    const esAdmin = actorPuedeAprobarContratacion(acceso.actor);
    let guardado = null;
    let r;
    const periodoId = (q.get('periodo_id') ?? '').trim();
    if (periodoId) {
      guardado = await periodoGuardadoPorId(db, periodoId);
      if (!guardado) return NextResponse.json({ error: 'Nómina guardada no encontrada.' }, { status: 404 });
      r = await leerNominaGuardada(db, guardado);
      if (!r) return NextResponse.json({ error: 'La nómina guardada no tiene detalle.' }, { status: 404 });
    } else {
      r = await calcularNominaOficina(db, {
        frecuencia: q.get('frecuencia'),
        fecha: q.get('fecha'),
        entidadId: q.get('entidad_id'),
        grupoId: q.get('grupo_id'),
      });
      guardado = await buscarPeriodoGuardado(db, {
        entidadId: r.entidad_id,
        frecuencia: r.periodo.frecuencia,
        inicio: r.periodo.inicio,
      });
      if (guardado && (guardado.estado === 'aprobado' || guardado.estado === 'pagado')) {
        r = (await leerNominaGuardada(db, guardado)) ?? r;
      }
    }
    if (q.get('formato') === 'excel') {
      const buf = bufferExcelNominaOficina(r);
      const nombre = `nomina-oficina-${r.periodo.clave}.xlsx`;
      return new NextResponse(new Uint8Array(buf), {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="${nombre}"`,
          'Cache-Control': 'no-store',
        },
      });
    }
    return NextResponse.json({ ...r, guardado, es_admin: esAdmin }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'No se pudo calcular la nómina de oficina.';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function POST(req: Request) {
  const acceso = await requireAlgunPermisoWeb(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;

  let body: { frecuencia?: string; fecha?: string; entidad_id?: string | null; borrador?: boolean; grupo_id?: string | null };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  try {
    let frecuencia = body.frecuencia;
    if (body.grupo_id) {
      const { data: g } = await admin.client.from('rrhh_grupos_nomina').select('frecuencia').eq('id', body.grupo_id).maybeSingle();
      if (g && (g as { frecuencia?: string }).frecuencia) frecuencia = String((g as { frecuencia: string }).frecuencia);
    }
    const out = await guardarNominaOficina(admin.client, {
      frecuencia,
      fecha: body.fecha,
      entidadId: body.entidad_id,
      borrador: body.borrador === true,
      actorId: acceso.userId ?? null,
    });
    const periodoGuardadoId = (out as { periodo?: { id?: string }; periodo_id?: string }).periodo?.id ?? (out as { periodo_id?: string }).periodo_id;
    if (body.grupo_id && periodoGuardadoId) {
      await admin.client.from('rrhh_nomina_oficina_periodos').update({ grupo_id: body.grupo_id } as never).eq('id', periodoGuardadoId);
    }
    return NextResponse.json({ ok: true, ...out });
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'No se pudo guardar la nómina.';
    const status = msg === MIGRACION_434_MSG || esMigracion434Pendiente(msg) ? 503 : /congelad/i.test(msg) ? 409 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
