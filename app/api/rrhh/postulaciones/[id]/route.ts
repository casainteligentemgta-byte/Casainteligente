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
import { generarContratoTrabajoObrero } from '@/lib/talento/generarContratoTrabajoObrero';
import { signedUrlContratoLaboralBucket } from '@/lib/talento/contratoLaboralRegistroStorage';
import { refCedulaHojaVida } from '@/lib/rrhh/captacion/documentosHojaVida';
import { resolverSrcMediaRrhh } from '@/lib/storage/signedUrlRrhh';
import { empleadoIdDeSolicitud, esIdSolicitud, estadoDesdeEmpleado, hojaLista, type EmpleadoSolicitud } from '@/lib/rrhh/postulaciones/solicitudComoPostulacion';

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
  if (esIdSolicitud(id)) return detalleSolicitud(admin.client, id);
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
  const { data: aud } = await admin.client
    .from('rrhh_postulacion_auditoria')
    .select('id,actor_id,accion,cambios,created_at')
    .eq('postulacion_id', id)
    .order('created_at', { ascending: false })
    .limit(100);
  let obraNombre: string | null = null;
  const proyId = (p as { proyecto_id?: string | null }).proyecto_id;
  if (proyId) {
    const { data: pr } = await admin.client.from('ci_proyectos').select('nombre').eq('id', proyId).maybeSingle();
    obraNombre = (pr as { nombre?: string } | null)?.nombre ?? null;
  }
  const { data: tab } = await admin.client
    .from('ci_config_nomina')
    .select('id,cargo_codigo,cargo_nombre,salario_base_mensual,cestaticket_mensual,nivel_salarial')
    .limit(300);
  const tabulador = ((tab ?? []) as Array<Record<string, unknown>>)
    .filter((t) => t.cargo_codigo)
    .map((t) => ({
      id: t.id,
      cargo_codigo: String(t.cargo_codigo),
      cargo_nombre: t.cargo_nombre ?? null,
      salario_base_mensual: t.salario_base_mensual != null ? Number(t.salario_base_mensual) : null,
      cestaticket_mensual: t.cestaticket_mensual != null ? Number(t.cestaticket_mensual) : null,
      salario_semanal: t.salario_base_mensual != null ? Math.round((Number(t.salario_base_mensual) / 4) * 100) / 100 : null,
    }));
  let contratoUrl: string | null = null;
  const cpath = (p as { contrato_pdf_path?: string | null }).contrato_pdf_path;
  if (cpath) {
    const su = await signedUrlContratoLaboralBucket(admin.client, cpath, 3600).catch(() => null);
    contratoUrl = su && 'url' in su ? su.url : null;
  }
  const fotoArch = archivos.find((a) => a.tipo === 'selfie' && a.url) ?? archivos.find((a) => a.tipo === 'foto' && a.url) ?? null;
  return NextResponse.json({
    postulacion: { ...p, archivos, entidad_nombre: entidadNombre, obra_nombre: obraNombre, foto_url: fotoArch?.url ?? null },
    empleado: existente,
    auditoria: aud ?? [],
    contrato_url: contratoUrl,
    tabulador,
  });
}

function hojaParaEmpleado(p: Post, previa: unknown): Record<string, unknown> {
  const base = previa && typeof previa === 'object' && !Array.isArray(previa) ? { ...(previa as Record<string, unknown>) } : {};
  const hv = p.hoja_vida;
  const dpPrev = (base.datosPersonales && typeof base.datosPersonales === 'object' ? base.datosPersonales : {}) as Record<string, unknown>;
  const selfiePost = (p.archivos ?? []).find((a) => a.tipo === 'selfie');
  const foto = (p.archivos ?? []).find((a) => a.tipo === 'foto') ?? selfiePost;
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
      selfie_path: (p as { selfie_path?: string | null }).selfie_path ?? selfiePost?.path ?? null,
      consentimiento_biometrico: (p as { consentimiento_biometrico?: boolean }).consentimiento_biometrico ?? false,
      consentimiento_biometrico_at: (p as { consentimiento_biometrico_at?: string | null }).consentimiento_biometrico_at ?? null,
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
  if (esIdSolicitud(id)) {
    return NextResponse.json(
      { error: 'Esta persona respondió por Solicitud de personal. Revísala, apruébala o recházala desde Captación.' },
      { status: 409 },
    );
  }

  let b: { accion?: string; empleado_id?: string; cargo_codigo?: string; cargo_oficina?: string; entidad_id?: string; modalidad?: string; nota?: string; motivo?: string; cambios?: Record<string, unknown>; proyecto_id?: string; fecha_ingreso?: string; generar_contrato?: boolean; salario_mensual?: number | string | null; salario_justificacion?: string };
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
    const upd: Record<string, unknown> = { estado, ...revision };
    if (accion === 'rechazar') upd.motivo_rechazo = String(b.motivo ?? '').trim().slice(0, 1000) || null;
    if (accion === 'recibida') upd.motivo_rechazo = null;
    let { error } = await db.from('rrhh_postulaciones').update(upd as never).eq('id', id);
    if (error && /motivo_rechazo/.test(error.message)) {
      ({ error } = await db.from('rrhh_postulaciones').update({ estado, ...revision } as never).eq('id', id));
    }
    if (!error && p.estado !== estado) {
      await db.from('rrhh_postulacion_auditoria').insert({
        postulacion_id: id,
        actor_id: actorId,
        accion,
        cambios: [{ campo: 'estado', antes: p.estado, despues: estado }, ...(accion === 'rechazar' && upd.motivo_rechazo ? [{ campo: 'motivo_rechazo', antes: null, despues: upd.motivo_rechazo }] : [])],
      } as never);
    }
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

  if (accion === 'editar') {
    const cambiosIn = b.cambios && typeof b.cambios === 'object' ? b.cambios : {};
    const upd: Record<string, unknown> = {};
    const registro: Array<{ campo: string; antes: unknown; despues: unknown }> = [];
    const limpio = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
    for (const [k, max] of [['nombre_completo', 160], ['telefono', 30], ['email', 120]] as Array<[string, number]>) {
      if (k in cambiosIn) {
        const v = limpio(cambiosIn[k], max) || null;
        if (k === 'nombre_completo' && (!v || v.length < 3)) return NextResponse.json({ error: 'El nombre no puede quedar vacío.' }, { status: 400 });
        if (((p as Record<string, unknown>)[k] ?? null) !== v) {
          upd[k] = v;
          registro.push({ campo: k, antes: (p as Record<string, unknown>)[k] ?? null, despues: v });
        }
      }
    }
    if ('cedula' in cambiosIn) {
      const ced = limpio(cambiosIn.cedula, 20).toUpperCase();
      const dig = ced.replace(/\D/g, '').replace(/^0+/, '');
      if (dig.length < 5) return NextResponse.json({ error: 'La cédula no es válida.' }, { status: 400 });
      if (ced !== p.cedula) {
        upd.cedula = ced;
        upd.cedula_digitos = dig;
        registro.push({ campo: 'cedula', antes: p.cedula, despues: ced });
      }
    }
    // Hoja de vida: rutas tipo «datosPersonales.celular» o «gaceta.datosPersonales.celular».
    const hojaIn = cambiosIn.hoja && typeof cambiosIn.hoja === 'object' ? (cambiosIn.hoja as Record<string, unknown>) : {};
    const hoja = JSON.parse(JSON.stringify(p.hoja_vida ?? {})) as Record<string, unknown>;
    for (const [ruta, valor] of Object.entries(hojaIn)) {
      if (!/^[a-zA-Z0-9_]+(\.[a-zA-Z0-9_]+){0,3}$/.test(ruta)) continue;
      const partes = ruta.split('.');
      let cur: Record<string, unknown> = hoja;
      for (let i = 0; i < partes.length - 1; i++) {
        const sig = cur[partes[i]];
        if (!sig || typeof sig !== 'object' || Array.isArray(sig)) cur[partes[i]] = {};
        cur = cur[partes[i]] as Record<string, unknown>;
      }
      const ult = partes[partes.length - 1];
      const antes = cur[ult] ?? null;
      const despues = typeof valor === 'string' ? valor.trim().slice(0, 1000) : valor;
      if (JSON.stringify(antes) !== JSON.stringify(despues)) {
        cur[ult] = despues;
        registro.push({ campo: 'hoja.' + ruta, antes, despues });
      }
    }
    const rpIn = cambiosIn.respuestas_plantilla && typeof cambiosIn.respuestas_plantilla === 'object' ? (cambiosIn.respuestas_plantilla as Record<string, unknown>) : {};
    if (Object.keys(rpIn).length) {
      const rp = { ...(((p as { respuestas_plantilla?: Record<string, unknown> }).respuestas_plantilla) ?? {}) };
      for (const [k, v] of Object.entries(rpIn)) {
        if (!/^[a-zA-Z0-9_]+$/.test(k)) continue;
        const despues = String(v ?? '').trim().slice(0, 1000);
        if (String(rp[k] ?? '') !== despues) {
          registro.push({ campo: 'plantilla.' + k, antes: rp[k] ?? null, despues });
          rp[k] = despues;
        }
      }
      upd.respuestas_plantilla = rp;
    }
    if (registro.some((r) => r.campo.startsWith('hoja.'))) upd.hoja_vida = hoja;
    if (!registro.length) return NextResponse.json({ ok: true, sin_cambios: true });
    upd.updated_at = ahora;
    upd.editado_por = actorId;
    upd.editado_at = ahora;
    let { error } = await db.from('rrhh_postulaciones').update(upd as never).eq('id', id);
    if (error && /editado_/.test(error.message)) {
      delete upd.editado_por;
      delete upd.editado_at;
      ({ error } = await db.from('rrhh_postulaciones').update(upd as never).eq('id', id));
    }
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    const { error: errAud } = await db.from('rrhh_postulacion_auditoria').insert({ postulacion_id: id, actor_id: actorId, accion: 'editar', cambios: registro } as never);
    return NextResponse.json({ ok: true, cambios: registro.length, auditoria: !errAud });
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
    // Obrero de confianza: nómina de la entidad, no de la obra. La obra es solo lugar de trabajo (opcional).
    const esConfianza = (p as { categoria?: string | null }).categoria === 'obrero_confianza';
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
    if (!esOficina || esConfianza) {
      if (!entidadReg) return NextResponse.json({ error: 'Elige la empresa (entidad) del obrero.' }, { status: 400 });
      if (modalidadReg !== 'paquete' && modalidadReg !== 'convencion') {
        return NextResponse.json({ error: 'Elige la modalidad del obrero: paquete o convención.' }, { status: 400 });
      }
    }
    if (entidadReg) {
      const { data: ent } = await db.from('ci_entidades').select('id').eq('id', entidadReg).maybeSingle();
      if (!ent) return NextResponse.json({ error: 'La empresa elegida no existe.' }, { status: 400 });
    }
    const proyectoReg = String(b.proyecto_id ?? '').trim() || (p as { proyecto_id?: string | null }).proyecto_id || '';
    if (proyectoReg) {
      if (!/^[0-9a-f-]{36}$/i.test(proyectoReg)) return NextResponse.json({ error: 'La obra elegida no es válida.' }, { status: 400 });
      const { data: pr } = await db.from('ci_proyectos').select('id').eq('id', proyectoReg).maybeSingle();
      if (!pr) return NextResponse.json({ error: 'La obra elegida no existe.' }, { status: 400 });
    } else if (!esOficina && !esConfianza) {
      return NextResponse.json({ error: 'Elige la obra donde trabajará el obrero (así aparece en su nómina semanal).' }, { status: 400 });
    }
    const fechaIngreso = String(b.fecha_ingreso ?? '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaIngreso)) return NextResponse.json({ error: 'Indica la fecha de ingreso.' }, { status: 400 });
    // Salario: por defecto el del tabulador; RRHH puede cambiarlo con justificación (Luis, 25-12-2026).
    let salarioTabulador: number | null = null;
    let cfgNominaId: string | null = null;
    if (!esOficina) {
      const { data: cfgS } = await db
        .from('ci_config_nomina')
        .select('id,cargo_codigo,salario_base_mensual')
        .eq('cargo_codigo', cargoCodigo)
        .limit(1)
        .maybeSingle();
      const c = cfgS as { id?: string; salario_base_mensual?: unknown } | null;
      cfgNominaId = c?.id ?? null;
      const sm = c?.salario_base_mensual != null ? Number(c.salario_base_mensual) : NaN;
      salarioTabulador = Number.isFinite(sm) && sm > 0 ? sm : null;
    }
    const salarioTxt = b.salario_mensual == null ? '' : String(b.salario_mensual).trim().replace(',', '.');
    let salarioPactado: number | null = salarioTabulador;
    if (salarioTxt) {
      const n = Number(salarioTxt);
      if (!Number.isFinite(n) || n <= 0) return NextResponse.json({ error: 'El salario no es válido.' }, { status: 400 });
      salarioPactado = Math.round(n * 100) / 100;
    }
    const salarioCambiado = salarioPactado != null && (salarioTabulador == null || Math.abs(salarioPactado - salarioTabulador) >= 0.01);
    const justificacionSalario = String(b.salario_justificacion ?? '').trim().slice(0, 500);
    if (salarioCambiado && justificacionSalario.length < 3) {
      return NextResponse.json({ error: 'Escribe una justificación breve porque el salario es distinto al del tabulador.' }, { status: 400 });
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
      proyecto_modulo_id: esConfianza ? null : proyectoReg || null,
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
        fecha_ingreso: fechaIngreso,
        ...(esConfianza ? { nomina_ambito: 'entidad', categoria_personal: 'obrero_confianza', obra_ubicacion_id: proyectoReg || null } : {}),
        ...(salarioCambiado && salarioPactado != null
          ? {
              salario_diario_tabulador_ves: Math.round((salarioPactado / 30) * 10000) / 10000,
              notas: 'Salario mensual pactado ' + salarioPactado + (salarioTabulador != null ? ' (tabulador ' + salarioTabulador + ')' : '') + '. Motivo: ' + justificacionSalario,
            }
          : {}),
        updated_by: actorId,
      } as never,
      { onConflict: 'empleado_id' },
    );
    if (errFicha && esConfianza && /nomina_ambito|categoria_personal|obra_ubicacion_id/.test(errFicha.message)) {
      // Migración 440 aún no aplicada.
      await db.from('rrhh_liquidacion_trabajador').upsert({ empleado_id: empId, entidad_id: entidadReg || null, modalidad_override: modalidadReg, fecha_ingreso: fechaIngreso, updated_by: actorId } as never, { onConflict: 'empleado_id' });
    } else if (errFicha) console.warn('[postulaciones] ficha de liquidación', errFicha.message);
    await registrarEtapa(db, {
      empleadoId: empId,
      etapa: 'aprobado',
      actorId,
      nota: `Aprobado desde postulación por enlace (${p.cargo_codigo} ${p.cargo_nombre}, test ${p.puntaje}/${p.puntaje_max}).`,
    });
    // Contrato de trabajo del obrero (el mismo generador de «contratos rápidos»).
    let contrato: { id: string; pdf_storage_path: string; signed_url: string | null } | null = null;
    let contratoError: string | null = null;
    if (esConfianza && !proyectoReg) contratoError = null;
    if (!esOficina && b.generar_contrato !== false && proyectoReg) {
      const cfgId = cfgNominaId;
      if (!cfgId) contratoError = 'No hay fila del tabulador (ci_config_nomina) para el cargo ' + cargoCodigo + '; el contrato no se generó.';
      else {
        const hvx = hv as unknown as { datosPersonales?: Record<string, string> };
        const rc = await generarContratoTrabajoObrero(
          db,
          {
            proyecto_id: proyectoReg,
            config_nomina_id: cfgId,
            obrero_nombre: p.nombre_completo,
            obrero_cedula: p.cedula,
            obrero_direccion: hvx.datosPersonales?.direccion || null,
            estado_civil: hvx.datosPersonales?.estadoCivil || null,
            nacionalidad: hvx.datosPersonales?.nacionalidad || null,
            entidad_patrono_id: entidadReg || null,
            fecha_ingreso: fechaIngreso,
            formalizado_empleado_id: empId,
            salario_base_mensual_override: salarioCambiado ? salarioPactado : null,
          },
          { createdBy: actorId },
        );
        if (rc.ok) contrato = { id: rc.id, pdf_storage_path: rc.pdf_storage_path, signed_url: rc.signed_url };
        else contratoError = rc.error;
      }
    }
    const updPost: Record<string, unknown> = { estado: 'registrada', empleado_id: empId, ...revision };
    if (contrato) {
      updPost.contrato_id = contrato.id;
      updPost.contrato_pdf_path = contrato.pdf_storage_path;
    }
    const { error: errPost } = await db.from('rrhh_postulaciones').update(updPost as never).eq('id', id);
    if (errPost && contrato) await db.from('rrhh_postulaciones').update({ estado: 'registrada', empleado_id: empId, ...revision } as never).eq('id', id);
    await db.from('rrhh_postulacion_auditoria').insert({
      postulacion_id: id,
      actor_id: actorId,
      accion: 'registrar',
      cambios: [
        { campo: 'estado', antes: p.estado, despues: 'registrada' },
        { campo: 'obra', antes: null, despues: proyectoReg || null },
        { campo: 'empresa', antes: null, despues: entidadReg || null },
        { campo: 'fecha_ingreso', antes: null, despues: fechaIngreso },
        { campo: 'cargo', antes: p.cargo_codigo, despues: cargoCodigo },
        { campo: 'modalidad', antes: null, despues: esOficina ? 'ley' : modalidadReg },
        ...(salarioCambiado
          ? [
              { campo: 'salario_mensual', antes: salarioTabulador, despues: salarioPactado },
              { campo: 'justificacion_salario', antes: null, despues: justificacionSalario },
            ]
          : [{ campo: 'salario_mensual', antes: salarioTabulador, despues: salarioPactado ?? salarioTabulador }]),
      ],
    } as never);
    return NextResponse.json({
      ok: true,
      empleado_id: empId,
      contrato_url: contrato?.signed_url ?? null,
      contrato_error: contratoError,
      contrato_omitido: esOficina ? 'Personal de oficina o técnico: no se genera contrato de obrero.' : esConfianza && !proyectoReg ? 'Obrero de confianza sin obra: el contrato se genera cuando se indique la obra (el contrato necesita una obra).' : null,
      nomina: esConfianza ? 'entidad' : 'obra',
    });
  }

  return NextResponse.json({ error: 'Acción no reconocida.' }, { status: 400 });
}

/** Detalle de solo lectura de quien respondió por Solicitud de personal (ci_empleados). */
async function detalleSolicitud(db: Extract<ReturnType<typeof supabaseAdminForRoute>, { ok: true }>['client'], id: string) {
  const empId = empleadoIdDeSolicitud(id);
  const { data: e, error } = await db.from('ci_empleados').select('*').eq('id', empId).maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!e) return NextResponse.json({ error: 'Postulación no encontrada' }, { status: 404 });
  const emp = e as EmpleadoSolicitud & Record<string, unknown>;
  const { data: et } = await db
    .from('rrhh_candidato_etapas')
    .select('etapa,created_at')
    .eq('empleado_id', empId)
    .order('created_at', { ascending: false })
    .limit(1);
  const etapa = ((et ?? []) as Array<{ etapa: string }>)[0]?.etapa ?? null;
  let entidadNombre: string | null = null;
  if (emp.entidad_id) {
    const { data: en } = await db.from('ci_entidades').select('nombre').eq('id', emp.entidad_id).maybeSingle();
    entidadNombre = (en as { nombre?: string } | null)?.nombre ?? null;
  }
  let obraNombre: string | null = null;
  if (emp.proyecto_modulo_id) {
    const { data: pr } = await db.from('ci_proyectos').select('nombre').eq('id', emp.proyecto_modulo_id).maybeSingle();
    obraNombre = (pr as { nombre?: string } | null)?.nombre ?? null;
  }
  const hoja = emp.hoja_vida_obrero && typeof emp.hoja_vida_obrero === 'object' ? (emp.hoja_vida_obrero as Record<string, unknown>) : {};
  const { data: tab } = await db
    .from('ci_config_nomina')
    .select('id,cargo_codigo,cargo_nombre,salario_base_mensual,cestaticket_mensual,nivel_salarial')
    .limit(300);
  const tabulador = ((tab ?? []) as Array<Record<string, unknown>>)
    .filter((t) => t.cargo_codigo)
    .map((t) => ({
      id: t.id,
      cargo_codigo: String(t.cargo_codigo),
      cargo_nombre: t.cargo_nombre ?? null,
      salario_base_mensual: t.salario_base_mensual != null ? Number(t.salario_base_mensual) : null,
      cestaticket_mensual: t.cestaticket_mensual != null ? Number(t.cestaticket_mensual) : null,
      salario_semanal: t.salario_base_mensual != null ? Math.round((Number(t.salario_base_mensual) / 4) * 100) / 100 : null,
    }));
  const evaluado = emp.estatus_evaluacion === 'completado';
  const archivosHoja: Array<{ tipo: string; path: string; nombre: string; mime: string; url: string | null }> = [];
  const refCed = refCedulaHojaVida(emp);
  if (refCed) {
    archivosHoja.push({
      tipo: 'cedula',
      path: refCed,
      nombre: 'Cédula de identidad',
      mime: /\.pdf$/i.test(refCed) ? 'application/pdf' : 'image/jpeg',
      url: await resolverSrcMediaRrhh(db, refCed),
    });
  }
  const refFoto = typeof emp.foto_perfil_url === 'string' ? emp.foto_perfil_url.trim() : '';
  if (refFoto) {
    archivosHoja.push({
      tipo: 'foto',
      path: refFoto,
      nombre: 'Foto',
      mime: 'image/jpeg',
      url: await resolverSrcMediaRrhh(db, refFoto),
    });
  }
  return NextResponse.json({
    postulacion: {
      id,
      origen: 'solicitud_personal',
      foto_url: archivosHoja.find((a) => a.tipo === 'foto')?.url ?? null,
      empleado_solicitud_id: empId,
      estado: estadoDesdeEmpleado(emp, etapa),
      etapa_captacion: etapa,
      cedula: emp.cedula ?? emp.documento ?? '',
      nombre_completo: emp.nombre_completo ?? '',
      telefono: emp.celular ?? emp.telefono ?? null,
      email: emp.email ?? null,
      cargo_codigo: emp.cargo_codigo ?? '',
      cargo_nombre: emp.cargo_nombre ?? '',
      hoja_vida: { gaceta: hoja },
      archivos: archivosHoja,
      empleado_id: null,
      empleado_existente_id: empId,
      puntaje: emp.puntaje_total != null ? Number(emp.puntaje_total) : 0,
      puntaje_max: 100,
      porcentaje: emp.puntaje_total != null ? Number(emp.puntaje_total) : 0,
      detalle_puntaje: {},
      entidad_id: emp.entidad_id,
      entidad_nombre: entidadNombre,
      proyecto_id: emp.proyecto_modulo_id,
      obra_nombre: obraNombre,
      formato: 'gaceta',
      perfil_color: emp.perfil_color ?? null,
      semaforo: emp.semaforo ?? null,
      semaforo_riesgo: emp.semaforo_riesgo ?? null,
      motivo_semaforo: emp.motivo_semaforo ?? null,
      evaluado,
      hoja_lista: hojaLista(emp),
      examen_completado_at: emp.examen_completado_at ?? null,
      created_at: emp.created_at,
      nota_rrhh: null,
    },
    empleado: { id: empId, nombre_completo: emp.nombre_completo, cargo_codigo: emp.cargo_codigo, estado: emp.estado },
    auditoria: [],
    contrato_url: null,
    tabulador,
  });
}
