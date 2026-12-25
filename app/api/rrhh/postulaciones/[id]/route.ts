import { randomUUID } from 'crypto';
import { NextResponse } from 'next/server';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { WORKER_DOCS_BUCKET } from '@/lib/reclutamiento/personCandidateDocuments';
import { celularParaInserto } from '@/lib/registro/ciEmpleadosCelular';
import { nombresLegadoDesdeTextoLibre } from '@/lib/registro/ciEmpleadosNombresLegado';
import { tipoVacantePorNivel } from '@/lib/constants/cargosObreros';
import { registrarEtapa } from '@/lib/rrhh/captacion/server';
import { cargoPostulacionPorCodigo } from '@/lib/rrhh/postulaciones/cargosPostulacion';
import type { HojaVidaPostulacion } from '@/lib/rrhh/postulaciones/postulacionesLogica';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type Post = Record<string, unknown> & {
  id: string;
  estado: string;
  cedula: string;
  cedula_digitos: string;
  nombre_completo: string;
  telefono: string | null;
  email: string | null;
  cargo_codigo: string;
  cargo_nombre: string;
  hoja_vida: HojaVidaPostulacion;
  archivos: Array<{ tipo: string; path: string; nombre: string; mime: string }>;
  empleado_id: string | null;
  empleado_existente_id: string | null;
  puntaje: number;
  puntaje_max: number;
  porcentaje: number;
};

/** GET — detalle de una postulación con hoja de vida, respuestas y enlaces firmados a los archivos. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const { id } = await ctx.params;
  const { data, error } = await admin.client.from('rrhh_postulaciones').select('*').eq('id', id).maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: 'Postulación no encontrada' }, { status: 404 });
  const p = data as Post;
  const archivos = [];
  for (const a of p.archivos ?? []) {
    const { data: s } = await admin.client.storage.from(WORKER_DOCS_BUCKET).createSignedUrl(a.path, 15 * 60);
    archivos.push({ ...a, url: s?.signedUrl ?? null });
  }
  let existente: { id: string; nombre_completo: string | null; cargo_codigo: string | null; estado: string | null } | null = null;
  const empId = p.empleado_id ?? p.empleado_existente_id;
  if (empId) {
    const { data: e } = await admin.client.from('ci_empleados').select('id,nombre_completo,cargo_codigo,estado').eq('id', empId).maybeSingle();
    existente = (e as typeof existente) ?? null;
  }
  let entidadNombre: string | null = null;
  const entId = (p as { entidad_id?: string | null }).entidad_id;
  if (entId) {
    const { data: en } = await admin.client.from('ci_entidades').select('nombre').eq('id', entId).maybeSingle();
    entidadNombre = (en as { nombre?: string } | null)?.nombre ?? null;
  }
  return NextResponse.json({ postulacion: { ...p, archivos, entidad_nombre: entidadNombre }, empleado: existente });
}

function hojaParaEmpleado(p: Post, previa: unknown): Record<string, unknown> {
  const base = previa && typeof previa === 'object' && !Array.isArray(previa) ? { ...(previa as Record<string, unknown>) } : {};
  const hv = p.hoja_vida;
  const dpPrev = (base.datosPersonales && typeof base.datosPersonales === 'object' ? base.datosPersonales : {}) as Record<string, unknown>;
  const foto = (p.archivos ?? []).find((a) => a.tipo === 'foto');
  const fotoCed = (p.archivos ?? []).find((a) => a.tipo === 'cedula');
  return {
    ...base,
    datosPersonales: {
      ...dpPrev,
      primerNombre: dpPrev.primerNombre || hv.datosPersonales?.nombres || '',
      primerApellido: dpPrev.primerApellido || hv.datosPersonales?.apellidos || '',
      cedulaIdentidad: dpPrev.cedulaIdentidad || p.cedula,
      fechaNacimiento: dpPrev.fechaNacimiento || hv.datosPersonales?.fechaNacimiento || '',
      estadoCivil: dpPrev.estadoCivil || hv.datosPersonales?.estadoCivil || '',
      nacionalidad: dpPrev.nacionalidad || hv.datosPersonales?.nacionalidad || '',
      celular: dpPrev.celular || p.telefono || '',
      correoElectronico: dpPrev.correoElectronico || p.email || '',
      direccionDomicilio: dpPrev.direccionDomicilio || hv.datosPersonales?.direccion || '',
    },
    postulacion: {
      id: p.id,
      cargo_codigo: p.cargo_codigo,
      cargo_nombre: p.cargo_nombre,
      puntaje: p.puntaje,
      puntaje_max: p.puntaje_max,
      porcentaje: p.porcentaje,
      hoja_vida: hv,
      foto_path: foto?.path ?? null,
      cedula_path: fotoCed?.path ?? null,
      vinculada_at: new Date().toISOString(),
    },
  };
}

/**
 * POST { accion, ... }
 *  - aprobar / rechazar / recibida: cambia el estado
 *  - nota: guarda nota_rrhh
 *  - vincular { empleado_id? }: copia la hoja de vida al trabajador existente (por id o por cédula)
 *  - registrar { cargo_codigo?, cargo_oficina?, entidad_id? }: crea el trabajador en ci_empleados.
 *    Crea la ficha de liquidación con la entidad y la modalidad (obrero: paquete o convención, obligatorias; oficina/técnico: ley = LOTTT). La fecha de ingreso y el salario se completan luego en la ficha.
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const db = admin.client;
  const actorId = (acceso as { userId?: string | null }).userId ?? null;
  const { id } = await ctx.params;

  let b: { accion?: string; empleado_id?: string; cargo_codigo?: string; cargo_oficina?: string; entidad_id?: string; modalidad?: string; nota?: string };
  try {
    b = await req.json();
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }

  const { data } = await db.from('rrhh_postulaciones').select('*').eq('id', id).maybeSingle();
  if (!data) return NextResponse.json({ error: 'Postulación no encontrada' }, { status: 404 });
  const p = data as Post;
  const ahora = new Date().toISOString();
  const revision = { revisado_por: actorId, revisado_at: ahora, updated_at: ahora };

  const accion = String(b.accion ?? '');
  if (accion === 'aprobar' || accion === 'rechazar' || accion === 'recibida') {
    const estado = accion === 'aprobar' ? 'aprobada' : accion === 'rechazar' ? 'rechazada' : 'recibida';
    const { error } = await db.from('rrhh_postulaciones').update({ estado, ...revision } as never).eq('id', id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, estado });
  }
  if (accion === 'nota') {
    const { error } = await db
      .from('rrhh_postulaciones')
      .update({ nota_rrhh: String(b.nota ?? '').slice(0, 2000) || null, updated_at: ahora } as never)
      .eq('id', id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  if (accion === 'vincular') {
    let empId = String(b.empleado_id ?? '').trim() || p.empleado_existente_id || '';
    if (!empId) {
      const { data: emps } = await db
        .from('ci_empleados')
        .select('id,cedula,documento')
        .or(`cedula.ilike.%${p.cedula_digitos}%,documento.ilike.%${p.cedula_digitos}%`)
        .limit(20);
      const hit = ((emps ?? []) as Array<{ id: string; cedula: string | null; documento: string | null }>).find(
        (e) =>
          String(e.cedula ?? '').replace(/\D/g, '').replace(/^0+/, '') === p.cedula_digitos ||
          String(e.documento ?? '').replace(/\D/g, '').replace(/^0+/, '') === p.cedula_digitos,
      );
      empId = hit?.id ?? '';
    }
    if (!empId) return NextResponse.json({ error: 'No hay un trabajador registrado con esta cédula.' }, { status: 404 });
    const { data: emp } = await db.from('ci_empleados').select('id,hoja_vida_obrero').eq('id', empId).maybeSingle();
    if (!emp) return NextResponse.json({ error: 'Trabajador no encontrado.' }, { status: 404 });
    const hoja = hojaParaEmpleado(p, (emp as { hoja_vida_obrero?: unknown }).hoja_vida_obrero);
    const { error } = await db.from('ci_empleados').update({ hoja_vida_obrero: hoja } as never).eq('id', empId);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    await db.from('rrhh_postulaciones').update({ estado: 'vinculada', empleado_id: empId, ...revision } as never).eq('id', id);
    return NextResponse.json({ ok: true, empleado_id: empId });
  }

  if (accion === 'registrar') {
    if (p.empleado_id && p.estado === 'registrada') return NextResponse.json({ error: 'Esta postulación ya se pasó a trabajador.' }, { status: 409 });
    if (p.empleado_existente_id) {
      return NextResponse.json({ error: 'Esta cédula ya es de un trabajador registrado. Usa «Vincular hoja de vida».' }, { status: 409 });
    }
    const aspirado = cargoPostulacionPorCodigo(p.cargo_codigo);
    const esOficina = aspirado ? aspirado.grupo !== 'obra' : false;
    let cargoCodigo: string;
    let cargoNombre: string;
    let nivel: number | null = null;
    if (esOficina) {
      cargoCodigo = 'OFICINA';
      cargoNombre = String(b.cargo_oficina ?? '').trim() || p.cargo_nombre;
    } else {
      const c = cargoPostulacionPorCodigo(b.cargo_codigo || p.cargo_codigo);
      if (!c || !c.tabulador) return NextResponse.json({ error: 'Elige el código de cargo del tabulador.' }, { status: 400 });
      cargoCodigo = c.codigo;
      cargoNombre = c.nombre;
      nivel = c.nivel;
    }
    // Luis (25-12-2026): al momento del contrato se elige paquete o convención; el cálculo sigue haciendo ambos para comparar.
    // Obrero: entidad y modalidad obligatorias. Oficina/técnico: LOTTT (ley), sin elección.
    const entidadReg = String(b.entidad_id ?? '').trim() || (p as { entidad_id?: string | null }).entidad_id || '';
    const modalidadReg = String(b.modalidad ?? '').trim().toLowerCase().replace('convención', 'convencion');
    if (!esOficina) {
      if (!entidadReg) return NextResponse.json({ error: 'Elige la empresa (entidad) del obrero.' }, { status: 400 });
      if (modalidadReg !== 'paquete' && modalidadReg !== 'convencion') {
        return NextResponse.json({ error: 'Elige la modalidad del obrero: paquete o convención.' }, { status: 400 });
      }
    }
    if (entidadReg) {
      const { data: ent } = await db.from('ci_entidades').select('id').eq('id', entidadReg).maybeSingle();
      if (!ent) return NextResponse.json({ error: 'La empresa elegida no existe.' }, { status: 400 });
    }
    const hv = p.hoja_vida;
    const token = randomUUID();
    const row: Record<string, unknown> = {
      nombre_completo: p.nombre_completo,
      nombres: nombresLegadoDesdeTextoLibre(p.nombre_completo),
      cedula: p.cedula,
      documento: p.cedula,
      telefono: p.telefono || null,
      celular: celularParaInserto(p.telefono),
      email: p.email || null,
      fecha_nacimiento: hv.datosPersonales?.fechaNacimiento || null,
      fecha_nacimiento_date: hv.datosPersonales?.fechaNacimiento || null,
      direccion_habitacion: hv.datosPersonales?.direccion || null,
      direccion_domicilio: hv.datosPersonales?.direccion || null,
      contacto_emergencia_nombre: hv.contacto?.emergenciaNombre || null,
      contacto_emergencia_telefono: hv.contacto?.emergenciaTelefono || null,
      entidad_id: entidadReg || null,
      cargo_codigo: cargoCodigo,
      cargo_nombre: cargoNombre,
      cargo_nivel: nivel,
      tipo_vacante: nivel != null ? tipoVacantePorNivel(nivel) : null,
      cargo: cargoNombre,
      rol_buscado: cargoNombre,
      rol_examen: esOficina ? 'empleado' : 'obrero',
      estado: 'activo',
      estado_proceso: 'cv_completado',
      estatus: 'disponible',
      hoja_vida_obrero: {
        ...hojaParaEmpleado(p, null),
        contratacion: { cargoUOficio: cargoNombre },
        ...(esOficina
          ? { registro_nomina: { tipo: 'oficina', frecuencia_pago: 'semanal', registrado_at: ahora, origen: 'postulacion' } }
          : { registro_nomina: { tipo: 'obrero', frecuencia_pago: 'semanal', registrado_at: ahora, origen: 'postulacion' } }),
      },
      token,
      token_registro: token,
      respuestas_personalidad: {},
      respuestas_logica: {},
    };
    const { data: ins, error } = await db.from('ci_empleados').insert(row as never).select('id').single();
    if (error || !ins) return NextResponse.json({ error: error?.message ?? 'No se pudo crear el trabajador.' }, { status: 500 });
    const empId = (ins as { id: string }).id;
    const { error: errFicha } = await db.from('rrhh_liquidacion_trabajador').upsert(
      {
        empleado_id: empId,
        entidad_id: entidadReg || null,
        modalidad_override: esOficina ? 'ley' : modalidadReg,
        updated_by: actorId,
      } as never,
      { onConflict: 'empleado_id' },
    );
    if (errFicha) console.warn('[postulaciones] ficha de liquidación', errFicha.message);
    await registrarEtapa(db, {
      empleadoId: empId,
      etapa: 'aprobado',
      actorId,
      nota: `Aprobado desde postulación por enlace (${p.cargo_codigo} ${p.cargo_nombre}, test ${p.puntaje}/${p.puntaje_max}).`,
    });
    await db.from('rrhh_postulaciones').update({ estado: 'registrada', empleado_id: empId, ...revision } as never).eq('id', id);
    return NextResponse.json({ ok: true, empleado_id: empId });
  }

  return NextResponse.json({ error: 'Acción no reconocida.' }, { status: 400 });
}
