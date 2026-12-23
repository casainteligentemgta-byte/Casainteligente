import { randomUUID } from 'crypto';
import { NextResponse } from 'next/server';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import {
  calcularParaTrabajador,
  esFaltaMigracion,
  HINT_MIGRACION_429,
  TOKEN_LIQUIDACION_TTL_MS,
  type SolicitudCalculo,
} from '@/lib/nomina/liquidacionServer';

export const dynamic = 'force-dynamic';

/**
 * POST { empleado_id, guardar?: boolean, ...SolicitudCalculo }
 * guardar=false → solo vista previa. guardar=true → guarda la liquidación calculada con token de firma.
 */
export async function POST(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  let body: SolicitudCalculo & { empleado_id?: string; guardar?: boolean };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  const empleadoId = String(body.empleado_id ?? '').trim();
  if (!empleadoId) return NextResponse.json({ error: 'Falta el trabajador' }, { status: 400 });
  if (!/^\d{4}-\d{2}-\d{2}/.test(String(body.fecha_inicio ?? '')) || !/^\d{4}-\d{2}-\d{2}/.test(String(body.fecha_fin ?? ''))) {
    return NextResponse.json({ error: 'Indica fecha de ingreso y fecha de egreso / corte.' }, { status: 400 });
  }
  if (!(Number(body.salario_diario_usd) > 0)) {
    return NextResponse.json({ error: 'Indica el salario diario en USD.' }, { status: 400 });
  }
  try {
    const c = await calcularParaTrabajador(admin.client, empleadoId, body);
    if (!body.guardar) return NextResponse.json({ ...c, guardada: null });
    const { data, error } = await admin.client
      .from('rrhh_liquidaciones')
      .insert({
        empleado_id: empleadoId,
        entidad_id: c.entidadId,
        modalidad: c.modalidad,
        prorrateo_ultimo_mes: c.prorrateo,
        origen_modalidad: c.origenModalidad,
        fecha_inicio: c.entrada.fechaInicio,
        fecha_fin: c.entrada.fechaFin,
        salario_diario_usd: c.entrada.salarioDiarioUsd,
        tasa_bcv: c.resultado.tasaBcv,
        tasa_bcv_fecha: c.resultado.tasaBcvFecha,
        total_usd: c.resultado.totalUsd,
        total_ves: c.resultado.totalVes,
        detalle: c.resultado,
        entrada: c.entrada,
        estado: 'calculada',
        estado_firma: 'generado',
        token: randomUUID(),
        token_expires_at: new Date(Date.now() + TOKEN_LIQUIDACION_TTL_MS).toISOString(),
        creado_por: acceso.userId ?? null,
      } as never)
      .select('*')
      .single();
    if (error) {
      return NextResponse.json(
        { error: error.message, hint: esFaltaMigracion(error.message) ? HINT_MIGRACION_429 : undefined },
        { status: 500 },
      );
    }
    return NextResponse.json({ ...c, guardada: data });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Error al calcular' }, { status: 400 });
  }
}
