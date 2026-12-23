import { randomUUID } from 'crypto';
import { NextResponse } from 'next/server';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { TOKEN_LIQUIDACION_TTL_MS } from '@/lib/nomina/liquidacionServer';
import {
  calcularFinalParaEgreso,
  esFaltaMigracion430,
  HINT_MIGRACION_430,
  type EgresoFila,
  type SolicitudFinal,
} from '@/lib/nomina/egresoServer';

export const dynamic = 'force-dynamic';
type Ctx = { params: { id: string } };

/** POST SolicitudFinal & { guardar?: boolean } — calcula (y guarda) la liquidación final del egreso. */
export async function POST(req: Request, ctx: Ctx) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const db = admin.client;
  let body: SolicitudFinal & { guardar?: boolean };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  const { data } = await db.from('rrhh_egresos').select('*').eq('id', ctx.params.id).maybeSingle();
  if (!data) return NextResponse.json({ error: 'Egreso no encontrado' }, { status: 404 });
  const egreso = data as EgresoFila;
  if (egreso.estado === 'anulado') return NextResponse.json({ error: 'El egreso está anulado.' }, { status: 409 });
  try {
    const c = await calcularFinalParaEgreso(db, egreso, body);
    const salida = {
      fechaIngreso: c.fechaIngreso,
      salarioDiarioUsd: c.salarioDiarioUsd,
      origenSalario: c.origenSalario,
      pendientes: c.pendientes,
      anticipos: c.anticipos,
      modalidad: c.etapa5.modalidad,
      prorrateo: c.etapa5.prorrateo,
      beneficios: c.etapa5.resultado,
      comparacion: c.etapa5.comparacion,
      final: c.final,
    };
    if (!body.guardar) return NextResponse.json({ ...salida, guardada: null });

    const { data: existentes } = await db
      .from('rrhh_liquidaciones')
      .select('id, estado')
      .eq('egreso_id', egreso.id)
      .in('estado', ['aprobada', 'pagada']);
    if ((existentes ?? []).length > 0) {
      return NextResponse.json(
        { error: 'Ya hay una liquidación final aprobada o pagada para este egreso.' },
        { status: 409 },
      );
    }
    // Las versiones calculadas anteriores quedan anuladas.
    await db
      .from('rrhh_liquidaciones')
      .update({ estado: 'anulada' } as never)
      .eq('egreso_id', egreso.id)
      .eq('estado', 'calculada');

    const { data: g, error } = await db
      .from('rrhh_liquidaciones')
      .insert({
        empleado_id: egreso.empleado_id,
        entidad_id: c.etapa5.entidadId,
        modalidad: c.etapa5.modalidad,
        prorrateo_ultimo_mes: c.etapa5.prorrateo,
        origen_modalidad: c.etapa5.origenModalidad,
        fecha_inicio: c.fechaIngreso,
        fecha_fin: c.fechaEgreso,
        salario_diario_usd: c.salarioDiarioUsd,
        tasa_bcv: c.final.resultado.tasaBcv,
        tasa_bcv_fecha: c.final.resultado.tasaBcvFecha,
        total_usd: c.final.resultado.totalUsd,
        total_ves: c.final.resultado.totalVes,
        detalle: c.final.resultado,
        entrada: { solicitud: body, etapa5: c.etapa5.entrada },
        estado: 'calculada',
        estado_firma: 'generado',
        token: randomUUID(),
        token_expires_at: new Date(Date.now() + TOKEN_LIQUIDACION_TTL_MS).toISOString(),
        creado_por: acceso.userId ?? null,
        tipo: 'final',
        egreso_id: egreso.id,
        proyecto_id: egreso.proyecto_id,
        motivo_egreso: egreso.motivo,
        resumen_final: c.final.resumen,
      } as never)
      .select('*')
      .single();
    if (error) {
      return NextResponse.json(
        { error: error.message, hint: esFaltaMigracion430(error.message) ? HINT_MIGRACION_430 : undefined },
        { status: 500 },
      );
    }
    await db
      .from('rrhh_egresos')
      .update({ liquidacion_id: (g as { id: string }).id } as never)
      .eq('id', egreso.id);
    return NextResponse.json({ ...salida, guardada: g });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Error al calcular' }, { status: 400 });
  }
}
