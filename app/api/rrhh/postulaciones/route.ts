import { randomBytes } from 'crypto';
import { NextResponse } from 'next/server';
import { refFotoHojaVida } from '@/lib/rrhh/captacion/documentosHojaVida';
import { resolverSrcMediaRrhh } from '@/lib/storage/signedUrlRrhh';
import { WORKER_DOCS_BUCKET } from '@/lib/reclutamiento/personCandidateDocuments';
import { digitosCedula, solicitudAResumen, type EmpleadoSolicitud } from '@/lib/rrhh/postulaciones/solicitudComoPostulacion';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { CARGOS_POSTULACION, FAMILIAS_TEST, cargoPostulacionPorCodigo } from '@/lib/rrhh/postulaciones/cargosPostulacion';
import {
  basePublica,
  enlaceVencido,
  esErrorMigracion435,
  HINT_MIGRACION_435,
  HINT_MIGRACION_438,
  type EnlaceRow,
} from '@/lib/rrhh/postulaciones/postulacionesServer';
import { esCategoria, nombreCategoria, type CategoriaReclutamiento } from '@/lib/rrhh/postulaciones/categoriasReclutamiento';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

function conUrl(e: EnlaceRow, base: string) {
  const c = cargoPostulacionPorCodigo(e.cargo_codigo);
  return {
    ...e,
    url: base + '/postulacion/' + e.token,
    cargo_nombre: c?.nombre ?? null,
    vencido: enlaceVencido(e),
    tipo_personal_nombre: nombreCategoria(e.categoria ?? e.tipo_personal) || null,
  };
}

const UUID = /^[0-9a-f-]{36}$/i;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** GET — enlaces, postulaciones (resumen), conteo de preguntas por familia, catálogo de cargos y entidades. */
export async function GET(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const db = admin.client;
  const base = basePublica(req);

  const [enl, pos, preg, ents] = await Promise.all([
    db.from('rrhh_postulacion_enlaces').select('*').order('created_at', { ascending: true }),
    db.from('rrhh_postulaciones').select('*').order('created_at', { ascending: false }).limit(1000),
    db.from('rrhh_test_preguntas').select('familia,activa').limit(5000),
    db.from('ci_entidades').select('id,nombre').order('nombre').limit(300),
  ]);
  const proy = await db.from('ci_proyectos').select('id,nombre,entidad_id').order('nombre').limit(500);
  const err = enl.error ?? pos.error ?? preg.error;
  if (err) {
    return NextResponse.json(
      { error: err.message, hint: esErrorMigracion435(err.message) ? HINT_MIGRACION_435 : undefined },
      { status: 500 },
    );
  }
  const conteo: Record<string, { activas: number; total: number }> = {};
  for (const f of FAMILIAS_TEST) conteo[f.familia] = { activas: 0, total: 0 };
  for (const p of (preg.data ?? []) as Array<{ familia: string; activa: boolean }>) {
    conteo[p.familia] ??= { activas: 0, total: 0 };
    conteo[p.familia].total++;
    if (p.activa) conteo[p.familia].activas++;
  }
  const entidades = ((ents.data ?? []) as Array<{ id: string; nombre: string }>).map((e) => ({ id: e.id, nombre: e.nombre }));
  const nomEnt = new Map(entidades.map((e) => [e.id, e.nombre]));
  const postulaciones = ((pos.data ?? []) as Array<Record<string, unknown>>).map((p) => ({
    id: p.id,
    cedula: p.cedula,
    nombre_completo: p.nombre_completo,
    telefono: p.telefono,
    email: p.email,
    cargo_codigo: p.cargo_codigo,
    cargo_nombre: p.cargo_nombre,
    familia: p.familia,
    puntaje: p.puntaje,
    puntaje_max: p.puntaje_max,
    porcentaje: p.porcentaje,
    estado: p.estado,
    empleado_id: p.empleado_id,
    empleado_existente_id: p.empleado_existente_id,
    created_at: p.created_at,
    entidad_id: p.entidad_id ?? null,
    entidad_nombre: p.entidad_id ? nomEnt.get(String(p.entidad_id)) ?? null : null,
    tipo_personal: p.tipo_personal ?? null,
    formato: p.formato ?? null,
    categoria: p.categoria ?? p.tipo_personal ?? null,
    proyecto_id: p.proyecto_id ?? null,
    colores_dominante: p.colores_dominante ?? null,
    motivo_rechazo: p.motivo_rechazo ?? null,
  }));
  const proyectos = ((proy.data ?? []) as Array<{ id: string; nombre: string | null; entidad_id: string | null }>).map((x) => ({ id: x.id, nombre: x.nombre ?? 'Obra', entidad_id: x.entidad_id }));
  const nomProy = new Map(proyectos.map((x) => [x.id, x.nombre]));

  // Unión de lectura: quienes respondieron por Solicitud de personal (/registro) viven en ci_empleados.
  const { data: empSol } = await db
    .from('ci_empleados')
    .select('id,nombre_completo,cedula,documento,celular,telefono,email,cargo_codigo,cargo_nombre,estado_proceso,estado,estatus,estatus_evaluacion,semaforo,semaforo_riesgo,perfil_color,puntaje_total,entidad_id,proyecto_modulo_id,recruitment_need_id,hoja_vida_obrero,foto_perfil_url,created_at')
    .not('recruitment_need_id', 'is', null)
    .order('created_at', { ascending: false })
    .limit(1000);
  const cedulasPost = new Set<string>();
  for (const p of postulaciones) {
    const d = digitosCedula(String(p.cedula ?? ''));
    if (d) cedulasPost.add(d);
  }
  const empleadosSol = ((empSol ?? []) as EmpleadoSolicitud[]).filter((e) => {
    const d = digitosCedula(e.cedula ?? e.documento);
    if (d && cedulasPost.has(d)) return false;
    if (d) cedulasPost.add(d);
    return true;
  });
  const etapasSol = new Map<string, string>();
  if (empleadosSol.length) {
    const { data: et } = await db
      .from('rrhh_candidato_etapas')
      .select('empleado_id,etapa,created_at')
      .in('empleado_id', empleadosSol.map((e) => e.id))
      .order('created_at', { ascending: false });
    for (const r of (et ?? []) as Array<{ empleado_id: string; etapa: string }>) {
      if (!etapasSol.has(r.empleado_id)) etapasSol.set(r.empleado_id, r.etapa);
    }
  }
  const desdeSolicitud = empleadosSol.map((e) =>
    solicitudAResumen(e, {
      entidadNombre: e.entidad_id ? nomEnt.get(e.entidad_id) ?? null : null,
      obraNombre: e.proyecto_modulo_id ? nomProy.get(e.proyecto_modulo_id) ?? null : null,
      etapaCaptacion: etapasSol.get(e.id) ?? null,
    }),
  );
  const fotoSol = new Map<string, string>();
  for (const e of empleadosSol) {
    const ref = refFotoHojaVida(e as unknown as Record<string, unknown>);
    if (ref) fotoSol.set(e.id, ref);
  }
  const desdeSolicitudConFoto = [];
  for (const r of desdeSolicitud) {
    const ref = fotoSol.get(r.empleado_solicitud_id);
    desdeSolicitudConFoto.push({ ...r, foto_url: ref ? await resolverSrcMediaRrhh(db, ref) : null });
  }
  const postulacionesConFoto = [];
  const archivosDe = new Map<string, Array<{ tipo: string; path: string }>>();
  for (const p of (pos.data ?? []) as Array<{ id: string; archivos?: Array<{ tipo: string; path: string }> }>) {
    archivosDe.set(p.id, Array.isArray(p.archivos) ? p.archivos : []);
  }
  for (const p of postulaciones) {
    const arr = archivosDe.get(String(p.id)) ?? [];
    const f = arr.find((a) => a.tipo === 'selfie') ?? arr.find((a) => a.tipo === 'foto');
    let foto_url: string | null = null;
    if (f?.path) {
      const { data: sg } = await db.storage.from(WORKER_DOCS_BUCKET).createSignedUrl(f.path, 15 * 60);
      foto_url = sg?.signedUrl ?? null;
    }
    postulacionesConFoto.push({ ...p, foto_url });
  }
  const todas = [...postulacionesConFoto, ...desdeSolicitudConFoto].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  return NextResponse.json({
    enlaces: ((enl.data ?? []) as EnlaceRow[]).map((e) => ({
      ...conUrl(e, base),
      entidad_nombre: e.entidad_id ? nomEnt.get(e.entidad_id) ?? null : null,
      obra_nombre: e.proyecto_id ? nomProy.get(e.proyecto_id) ?? null : null,
    })),
    entidades,
    proyectos,
    postulaciones: todas,
    preguntas_por_familia: conteo,
    familias: FAMILIAS_TEST,
    cargos: CARGOS_POSTULACION.map((c) => ({ codigo: c.codigo, nombre: c.nombre, grupo: c.grupo, familia: c.familia })),
  });
}

/**
 * POST — crea un enlace.
 *  { tipo: 'general' }                                   enlace general (la persona elige el cargo)
 *  { tipo: 'cargo', cargo_codigo }                       enlace fijado a un cargo
 *  { tipo: 'entidad_tipo', entidad_id, tipo_personal, vence_el?, etiqueta? }
 *                                                        enlace por empresa y tipo (obrero | tecnico | oficina)
 */
export async function POST(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  let b: { tipo?: string; cargo_codigo?: string; etiqueta?: string; entidad_id?: string; tipo_personal?: string; categoria?: string; proyecto_id?: string; vence_el?: string | null };
  try {
    b = await req.json();
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  const vence = String(b.vence_el ?? '').trim();
  if (vence && !FECHA.test(vence)) return NextResponse.json({ error: 'La fecha de vencimiento no es válida.' }, { status: 400 });

  if (b.tipo === 'entidad_tipo') {
    let entidadId = String(b.entidad_id ?? '').trim();
    const proyectoId = String(b.proyecto_id ?? '').trim();
    const categoria = String(b.categoria ?? b.tipo_personal ?? '').trim();
    let nombreObra = '';
    if (proyectoId) {
      if (!UUID.test(proyectoId)) return NextResponse.json({ error: 'La obra elegida no es válida.' }, { status: 400 });
      const { data: pr } = await admin.client.from('ci_proyectos').select('id,nombre,entidad_id').eq('id', proyectoId).maybeSingle();
      if (!pr) return NextResponse.json({ error: 'La obra elegida no existe.' }, { status: 400 });
      const p = pr as { nombre: string | null; entidad_id: string | null };
      nombreObra = p.nombre ?? '';
      if (!entidadId && p.entidad_id) entidadId = p.entidad_id;
    }
    if (!UUID.test(entidadId)) return NextResponse.json({ error: 'Elige la empresa (entidad) o una obra que tenga empresa.' }, { status: 400 });
    if (!esCategoria(categoria)) return NextResponse.json({ error: 'Elige la categoría: obreros, obreros de confianza, empleados, técnicos u oficina.' }, { status: 400 });
    const { data: ent } = await admin.client.from('ci_entidades').select('id,nombre').eq('id', entidadId).maybeSingle();
    if (!ent) return NextResponse.json({ error: 'La empresa elegida no existe.' }, { status: 400 });
    const nombreEnt = (ent as { nombre: string }).nombre;
    const { data, error } = await admin.client
      .from('rrhh_postulacion_enlaces')
      .insert({
        token: randomBytes(18).toString('base64url'),
        tipo: 'entidad_tipo',
        entidad_id: entidadId,
        tipo_personal: categoria as CategoriaReclutamiento,
        categoria,
        proyecto_id: proyectoId || null,
        vence_el: vence || null,
        etiqueta: String(b.etiqueta ?? '').trim().slice(0, 120) || [nombreEnt, nombreObra, nombreCategoria(categoria)].filter(Boolean).join(' – '),
        created_by: (acceso as { userId?: string | null }).userId ?? null,
      } as never)
      .select('*')
      .single();
    if (error || !data) {
      const falta = /entidad_id|tipo_personal|vence_el|tipo_chk|check|schema cache/i.test(error?.message ?? '');
      return NextResponse.json(
        { error: error?.message ?? 'No se pudo crear el enlace.', hint: falta ? HINT_MIGRACION_438 : undefined },
        { status: 500 },
      );
    }
    return NextResponse.json({ ok: true, enlace: conUrl(data as EnlaceRow, basePublica(req)) });
  }

  const tipo = b.tipo === 'cargo' ? 'cargo' : 'general';
  const cargo = tipo === 'cargo' ? cargoPostulacionPorCodigo(b.cargo_codigo) : null;
  if (tipo === 'cargo' && !cargo) return NextResponse.json({ error: 'Elige un cargo válido para el enlace.' }, { status: 400 });
  const token = randomBytes(18).toString('base64url');
  const { data, error } = await admin.client
    .from('rrhh_postulacion_enlaces')
    .insert({
      token,
      tipo,
      cargo_codigo: cargo?.codigo ?? null,
      etiqueta: String(b.etiqueta ?? '').trim().slice(0, 120) || (cargo ? 'Cargo ' + cargo.codigo + ' ' + cargo.nombre : 'Enlace general'),
      created_by: (acceso as { userId?: string | null }).userId ?? null,
    } as never)
    .select('*')
    .single();
  if (error || !data) return NextResponse.json({ error: error?.message ?? 'No se pudo crear el enlace.' }, { status: 500 });
  return NextResponse.json({ ok: true, enlace: conUrl(data as EnlaceRow, basePublica(req)) });
}

/** PATCH { id, activo?, vence_el? } — activa o desactiva un enlace y/o cambia su vencimiento. */
export async function PATCH(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  let b: { id?: string; activo?: boolean; vence_el?: string | null };
  try {
    b = await req.json();
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  if (!b.id) return NextResponse.json({ error: 'Falta el enlace.' }, { status: 400 });
  const cambios: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (typeof b.activo === 'boolean') cambios.activo = b.activo;
  if ('vence_el' in b) {
    const v = String(b.vence_el ?? '').trim();
    if (v && !FECHA.test(v)) return NextResponse.json({ error: 'La fecha de vencimiento no es válida.' }, { status: 400 });
    cambios.vence_el = v || null;
  }
  const { error } = await admin.client.from('rrhh_postulacion_enlaces').update(cambios as never).eq('id', b.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
