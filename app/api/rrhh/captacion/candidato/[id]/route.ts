import { NextResponse } from 'next/server';
import { requireAlgunPermisoWeb } from '@/lib/auth/requirePermisoRoute';
import { actorPuedeAprobarContratacion } from '@/lib/rrhh/captacion/aprobacion';
import { resumenChecklist } from '@/lib/rrhh/captacion/checklist';
import { transicionesDisponibles } from '@/lib/rrhh/captacion/etapas';
import {
  esErrorTablaCaptacion,
  HINT_MIGRACION_425,
  sembrarChecklistSiFalta,
  ultimaEtapaEmpleado,
} from '@/lib/rrhh/captacion/server';
import { resolverSrcMediaRrhh } from '@/lib/storage/signedUrlRrhh';
import { completarChecklistConHojaVida, refCedulaHojaVida, refFotoHojaVida } from '@/lib/rrhh/captacion/documentosHojaVida';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';

export const dynamic = 'force-dynamic';

type Ctx = { params: { id: string } };

export async function GET(_req: Request, ctx: Ctx) {
  const acceso = await requireAlgunPermisoWeb(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const db = admin.client;
  const id = (ctx.params.id ?? '').trim();
  if (!id) return NextResponse.json({ error: 'Falta el candidato' }, { status: 400 });

  const { data: emp, error } = await db.from('ci_empleados').select('*').eq('id', id).maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!emp) return NextResponse.json({ error: 'Candidato no encontrado' }, { status: 404 });
  const row = emp as Record<string, unknown>;

  const seed = await sembrarChecklistSiFalta(db, id);
  if (seed.error && esErrorTablaCaptacion(seed.error)) {
    return NextResponse.json({ error: seed.error, hint: HINT_MIGRACION_425 }, { status: 503 });
  }

  const etapa = await ultimaEtapaEmpleado(db, id, String(row.estado_proceso ?? ''));
  const esAdmin = actorPuedeAprobarContratacion(acceso.actor);

  const [{ data: docs }, { data: hist }, { data: contrs }, { data: paraf }, { data: examenes }] = await Promise.all([
    db.from('rrhh_candidato_documentos_check').select('*').eq('empleado_id', id),
    db.from('rrhh_candidato_etapas').select('id,etapa,nota,actor_id,created_at').eq('empleado_id', id).order('created_at', { ascending: false }).limit(40),
    db.from('rrhh_contrataciones').select('*').eq('empleado_id', id).order('created_at', { ascending: false }).limit(5),
    db.from('rrhh_inscripciones_parafiscales').select('*').eq('empleado_id', id),
    db.from('ci_examenes').select('id,usado_at,completado,created_at').eq('empleado_id', id).order('created_at', { ascending: false }).limit(3),
  ]);

  const items = await completarChecklistConHojaVida(
    db,
    row,
    (docs ?? []) as Array<{ tipo: string; estado: string; storage_path?: string | null }>,
  );
  const checklist = resumenChecklist(items as never);
  const fotoRaw = refFotoHojaVida(row);
  const fotoUrl = await resolverSrcMediaRrhh(db, fotoRaw);
  const cedulaFoto = await resolverSrcMediaRrhh(db, refCedulaHojaVida(row));

  let obraNombre: string | null = null;
  let entidadNombre: string | null = null;
  const proyectoId = String(row.proyecto_modulo_id ?? '').trim();
  const entidadId = String(row.entidad_id ?? '').trim();
  if (proyectoId) {
    const { data: pr } = await db.from('ci_proyectos').select('nombre,entidad_id').eq('id', proyectoId).maybeSingle();
    obraNombre = (pr as { nombre?: string } | null)?.nombre ?? null;
  }
  if (entidadId) {
    const { data: en } = await db.from('ci_entidades').select('nombre').eq('id', entidadId).maybeSingle();
    entidadNombre = (en as { nombre?: string } | null)?.nombre ?? null;
  }

  return NextResponse.json({
    candidato: {
      id,
      nombre: String(row.nombre_completo ?? ''),
      cedula: String(row.cedula ?? row.documento ?? ''),
      whatsapp: String(row.celular ?? row.telefono ?? ''),
      email: String(row.email ?? ''),
      oficio: [row.cargo_codigo, row.cargo_nombre].filter(Boolean).join(' '),
      cargo_codigo: row.cargo_codigo,
      cargo_nivel: row.cargo_nivel,
      entidad_id: entidadId || null,
      entidad_nombre: entidadNombre,
      proyecto_id: proyectoId || null,
      obra_nombre: obraNombre,
      recruitment_need_id: row.recruitment_need_id,
      estado_proceso: row.estado_proceso,
      estatus_evaluacion: row.estatus_evaluacion,
      semaforo: row.semaforo,
      perfil_color: row.perfil_color ?? null,
      token_registro: row.token_registro,
      foto_url: fotoUrl,
      cedula_foto_url: cedulaFoto,
    },
    etapa,
    transiciones: transicionesDisponibles(etapa, { esAdmin }),
    puede_aprobar: esAdmin,
    checklist,
    documentos: items,
    historial: hist ?? [],
    contrataciones: contrs ?? [],
    parafiscales: paraf ?? [],
    evaluaciones: examenes ?? [],
  });
}
