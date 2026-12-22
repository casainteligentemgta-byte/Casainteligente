import { NextResponse } from 'next/server';
import { requireAlgunPermisoWeb } from '@/lib/auth/requirePermisoRoute';
import { actorPuedeAprobarContratacion } from '@/lib/rrhh/captacion/aprobacion';
import { esEtapaCandidato, puedeTransicionarEtapa } from '@/lib/rrhh/captacion/etapas';
import {
  esErrorTablaCaptacion,
  HINT_MIGRACION_425,
  registrarEtapa,
  ultimaEtapaEmpleado,
} from '@/lib/rrhh/captacion/server';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';

export const dynamic = 'force-dynamic';

type Ctx = { params: { id: string } };

export async function POST(req: Request, ctx: Ctx) {
  const acceso = await requireAlgunPermisoWeb(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const id = (ctx.params.id ?? '').trim();
  if (!id) return NextResponse.json({ error: 'Falta el candidato' }, { status: 400 });

  let body: { etapa?: string; nota?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  const hacia = (body.etapa ?? '').trim();
  if (!esEtapaCandidato(hacia)) {
    return NextResponse.json({ error: 'Etapa no válida' }, { status: 400 });
  }
  if (hacia === 'aprobado' || hacia === 'contratado') {
    return NextResponse.json(
      { error: 'La aprobación y el contrato se hacen desde el botón Aprobar (solo administrador).' },
      { status: 400 },
    );
  }

  const { data: emp } = await admin.client.from('ci_empleados').select('id,estado_proceso').eq('id', id).maybeSingle();
  if (!emp) return NextResponse.json({ error: 'Candidato no encontrado' }, { status: 404 });

  const actual = await ultimaEtapaEmpleado(admin.client, id, (emp as { estado_proceso?: string }).estado_proceso);
  const esAdmin = actorPuedeAprobarContratacion(acceso.actor);
  if (!puedeTransicionarEtapa(actual, hacia, { esAdmin })) {
    return NextResponse.json({ error: `No se puede pasar de ${actual} a ${hacia}` }, { status: 409 });
  }

  const out = await registrarEtapa(admin.client, {
    empleadoId: id,
    etapa: hacia,
    actorId: acceso.userId,
    nota: body.nota,
  });
  if (out.error) {
    const status = esErrorTablaCaptacion(out.error) ? 503 : 500;
    return NextResponse.json(
      { error: out.error, hint: status === 503 ? HINT_MIGRACION_425 : undefined },
      { status },
    );
  }

  if (hacia === 'rechazado') {
    await admin.client.from('ci_empleados').update({ estado_proceso: 'descartado' } as never).eq('id', id);
  }

  return NextResponse.json({ ok: true, etapa: hacia });
}
