import { NextResponse } from 'next/server';
import { requireAlgunPermisoWeb } from '@/lib/auth/requirePermisoRoute';
import { checklistCompleto, type ItemChecklistCaptacion } from '@/lib/rrhh/captacion/checklist';
import { categoriaDesdeCargo } from '@/lib/rrhh/captacion/mapEmpleadoContrato';
import { esErrorTablaCaptacion, HINT_MIGRACION_425, registrarEtapa, sembrarChecklistSiFalta } from '@/lib/rrhh/captacion/server';
import type { CategoriaContratoObra } from '@/lib/contratos-obra/tipos';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';

export const dynamic = 'force-dynamic';

type Ctx = { params: { id: string } };

export async function POST(req: Request, ctx: Ctx) {
  const acceso = await requireAlgunPermisoWeb(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const empleadoId = (ctx.params.id ?? '').trim();
  if (!empleadoId) return NextResponse.json({ error: 'Falta el candidato' }, { status: 400 });

  let body: {
    proyecto_id?: string;
    entidad_id?: string;
    categoria?: string;
    fecha_inicio?: string;
    recruitment_need_id?: string;
    nota?: string;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }

  const { data: emp, error: eEmp } = await admin.client.from('ci_empleados').select('*').eq('id', empleadoId).maybeSingle();
  if (eEmp) return NextResponse.json({ error: eEmp.message }, { status: 500 });
  if (!emp) return NextResponse.json({ error: 'Candidato no encontrado' }, { status: 404 });
  const row = emp as Record<string, unknown>;

  await sembrarChecklistSiFalta(admin.client, empleadoId);
  const { data: docs, error: eDocs } = await admin.client
    .from('rrhh_candidato_documentos_check')
    .select('tipo,estado')
    .eq('empleado_id', empleadoId);
  if (eDocs) {
    const status = esErrorTablaCaptacion(eDocs.message) ? 503 : 500;
    return NextResponse.json(
      { error: eDocs.message, hint: status === 503 ? HINT_MIGRACION_425 : undefined },
      { status },
    );
  }
  if (!checklistCompleto((docs ?? []) as ItemChecklistCaptacion[])) {
    return NextResponse.json(
      { error: 'El checklist de documentos debe estar validado (cédula, RIF, certificados, antecedentes y examen) antes de proponer la contratación.' },
      { status: 409 },
    );
  }

  const proyectoId = (body.proyecto_id ?? String(row.proyecto_modulo_id ?? '')).trim();
  if (!proyectoId) return NextResponse.json({ error: 'Indica la obra' }, { status: 400 });

  const { data: obra } = await admin.client
    .from('ci_proyectos')
    .select('id,entidad_id,nombre')
    .eq('id', proyectoId)
    .maybeSingle();
  if (!obra) return NextResponse.json({ error: 'Obra no encontrada' }, { status: 404 });
  const entidadId =
    (body.entidad_id ?? String((obra as { entidad_id?: string }).entidad_id ?? row.entidad_id ?? '')).trim() || null;
  if (!entidadId) {
    return NextResponse.json({ error: 'La obra no tiene empresa (entidad) asignada' }, { status: 400 });
  }

  const catRaw = String(body.categoria ?? '').toUpperCase();
  const categoria: CategoriaContratoObra = categoriaDesdeCargo(
    String(row.cargo_codigo ?? ''),
    typeof row.cargo_nivel === 'number' ? row.cargo_nivel : null,
    catRaw === 'CALIFICADO' || catRaw === 'AYUDANTE' ? catRaw : null,
  );
  const fechaInicio = (body.fecha_inicio ?? '').trim() || new Date().toISOString().slice(0, 10);

  const { data: ins, error: eIns } = await admin.client
    .from('rrhh_contrataciones')
    .insert({
      empleado_id: empleadoId,
      recruitment_need_id: (body.recruitment_need_id ?? String(row.recruitment_need_id ?? '')).trim() || null,
      proyecto_id: proyectoId,
      entidad_id: entidadId,
      categoria,
      fecha_inicio: fechaInicio,
      estado: 'propuesto',
    } as never)
    .select('id')
    .single();
  if (eIns || !ins) {
    const status = eIns && esErrorTablaCaptacion(eIns.message) ? 503 : 500;
    return NextResponse.json(
      { error: eIns?.message ?? 'No se creó la propuesta', hint: status === 503 ? HINT_MIGRACION_425 : undefined },
      { status },
    );
  }

  await registrarEtapa(admin.client, {
    empleadoId,
    etapa: 'propuesto',
    actorId: acceso.userId,
    nota: body.nota ?? 'Propuesto a contratación. Pendiente de aprobación del administrador.',
  });

  return NextResponse.json({
    ok: true,
    contratacion_id: (ins as { id: string }).id,
    aviso: 'La propuesta quedó lista. Un administrador debe aprobarla para generar el contrato. No se envía mensaje automático.',
  });
}
