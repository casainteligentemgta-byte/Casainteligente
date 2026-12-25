import { NextResponse } from 'next/server';
import { requireAlgunPermisoWeb } from '@/lib/auth/requirePermisoRoute';
import { etapaDesdeEstadoProceso, esEtapaCandidato, type EtapaCandidato } from '@/lib/rrhh/captacion/etapas';
import { claveDedupeCedula } from '@/lib/rrhh/captacion/dedupeCedula';
import { esErrorTablaCaptacion, HINT_MIGRACION_425, ordenarEntidadesDimaquinasPrimero } from '@/lib/rrhh/captacion/server';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { resolverSrcMediaRrhh } from '@/lib/storage/signedUrlRrhh';
import { refCedulaHojaVida, refFotoHojaVida } from '@/lib/rrhh/captacion/documentosHojaVida';

export const dynamic = 'force-dynamic';

const EMP_SELECT =
  'id,nombre_completo,cedula,documento,celular,telefono,cargo_codigo,cargo_nombre,estado_proceso,estado,estatus_evaluacion,semaforo,perfil_color,entidad_id,proyecto_modulo_id,recruitment_need_id,token_registro,foto_perfil_url,cedula_foto_url,hoja_vida_obrero,created_at';

type Emp = {
  id: string;
  nombre_completo: string | null;
  cedula: string | null;
  documento: string | null;
  celular: string | null;
  telefono: string | null;
  cargo_codigo: string | null;
  cargo_nombre: string | null;
  estado_proceso: string | null;
  estado: string | null;
  estatus_evaluacion: string | null;
  semaforo: string | null;
  perfil_color: string | null;
  entidad_id: string | null;
  proyecto_modulo_id: string | null;
  recruitment_need_id: string | null;
  token_registro: string | null;
  foto_perfil_url?: string | null;
  cedula_foto_url?: string | null;
  hoja_vida_obrero?: unknown;
  created_at: string;
};

export async function GET(req: Request) {
  const acceso = await requireAlgunPermisoWeb(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const db = admin.client;

  const q = new URL(req.url).searchParams;
  const entidadId = (q.get('entidad_id') ?? '').trim();
  const proyectoId = (q.get('proyecto_id') ?? q.get('proyecto_modulo') ?? '').trim();
  const oficio = (q.get('oficio') ?? '').trim();
  const etapaFiltro = (q.get('etapa') ?? '').trim();
  const texto = (q.get('q') ?? '').trim().toLowerCase();

  let query = db.from('ci_empleados').select(EMP_SELECT).order('created_at', { ascending: false }).limit(800);
  if (entidadId) query = query.eq('entidad_id', entidadId);
  if (proyectoId) query = query.eq('proyecto_modulo_id', proyectoId);

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const empleados = (data ?? []) as Emp[];
  const ids = empleados.map((e) => e.id);

  const etapasMap = new Map<string, EtapaCandidato>();
  if (ids.length) {
    const { data: etapas, error: eEt } = await db
      .from('rrhh_candidato_etapas')
      .select('empleado_id,etapa,created_at')
      .in('empleado_id', ids)
      .order('created_at', { ascending: false });
    if (eEt && esErrorTablaCaptacion(eEt.message)) {
      return NextResponse.json({ error: eEt.message, hint: HINT_MIGRACION_425 }, { status: 503 });
    }
    for (const r of (etapas ?? []) as Array<{ empleado_id: string; etapa: string }>) {
      if (!etapasMap.has(r.empleado_id) && esEtapaCandidato(r.etapa)) {
        etapasMap.set(r.empleado_id, r.etapa);
      }
    }
  }

  const grupos = new Map<string, Emp[]>();
  for (const e of empleados) {
    const k = claveDedupeCedula(e);
    const arr = grupos.get(k);
    if (arr) arr.push(e);
    else grupos.set(k, [e]);
  }

  const candidatos = [];
  const gruposList: Emp[][] = Array.from(grupos.values());
  for (let i = 0; i < gruposList.length; i++) {
    const grupo = gruposList[i]!;
    const principal = grupo[0]!;
    const etapa = etapasMap.get(principal.id) ?? etapaDesdeEstadoProceso(principal.estado_proceso);
    if (etapaFiltro && etapa !== etapaFiltro) continue;
    if (oficio) {
      const needle = oficio.replace(',', '.').toLowerCase();
      const blob = `${principal.cargo_codigo ?? ''} ${principal.cargo_nombre ?? ''}`.toLowerCase();
      if (!blob.includes(needle)) continue;
    }
    if (texto) {
      const blob = `${principal.nombre_completo ?? ''} ${principal.cedula ?? ''} ${principal.cargo_nombre ?? ''}`.toLowerCase();
      if (!blob.includes(texto)) continue;
    }
    const idsObras: string[] = [];
    const obras: string[] = [];
    for (let j = 0; j < grupo.length; j++) {
      idsObras.push(grupo[j]!.id);
      const pid = grupo[j]!.proyecto_modulo_id;
      if (pid) obras.push(pid);
    }
    const principalRec = principal as unknown as Record<string, unknown>;
    const fotoRef = refFotoHojaVida(principalRec);
    const cedRef = refCedulaHojaVida(principalRec);
    const [fotoUrl, cedulaUrl] = await Promise.all([
      fotoRef ? resolverSrcMediaRrhh(db, fotoRef) : Promise.resolve(null),
      cedRef ? resolverSrcMediaRrhh(db, cedRef) : Promise.resolve(null),
    ]);
    candidatos.push({
      foto_url: fotoUrl,
      cedula_foto_url: cedulaUrl,
      id: principal.id,
      ids_obras: idsObras,
      nombre: principal.nombre_completo ?? '',
      cedula: principal.cedula ?? principal.documento ?? '',
      oficio: [principal.cargo_codigo, principal.cargo_nombre].filter(Boolean).join(' '),
      cargo_codigo: principal.cargo_codigo,
      etapa,
      evaluacion: principal.estatus_evaluacion === 'completado' ? 'hecha' : principal.semaforo ?? '',
      perfil_color: principal.perfil_color,
      semaforo: principal.semaforo,
      hoja_lista: principal.estado_proceso === 'cv_completado',
      solicitud_personal: Boolean(principal.recruitment_need_id),
      entidad_id: principal.entidad_id,
      obras,
      whatsapp: principal.celular && !/pendiente/i.test(principal.celular) ? principal.celular : principal.telefono,
      created_at: principal.created_at,
    });
  }

  const obraIds = Array.from(new Set(candidatos.flatMap((c) => c.obras)));
  const nomObra = new Map<string, string>();
  if (obraIds.length) {
    const { data: prs } = await db.from('ci_proyectos').select('id,nombre').in('id', obraIds);
    for (const pr of (prs ?? []) as Array<{ id: string; nombre: string | null }>) nomObra.set(pr.id, pr.nombre ?? '');
  }
  for (const c of candidatos) {
    (c as { obra_nombres?: string[] }).obra_nombres = c.obras.map((id) => nomObra.get(id) ?? '').filter(Boolean);
  }

  const [{ data: ents }, { data: allPrs }] = await Promise.all([
    db.from('ci_entidades').select('id,nombre').limit(200),
    db.from('ci_proyectos').select('id,nombre,entidad_id').order('nombre', { ascending: true }).limit(300),
  ]);
  const entidades = ordenarEntidadesDimaquinasPrimero(
    ((ents ?? []) as Array<{ id: string; nombre: string | null }>).map((e) => ({
      id: e.id,
      nombre: e.nombre,
    })),
  );
  const proyectos = ((allPrs ?? []) as Array<{ id: string; nombre: string | null; entidad_id: string | null }>).map((pr) => ({
    id: pr.id,
    nombre: pr.nombre ?? 'Obra',
    entidad_id: pr.entidad_id ?? null,
  }));

  return NextResponse.json({ candidatos, entidades, proyectos });
}
