import { randomUUID } from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { celularParaInserto } from '@/lib/registro/ciEmpleadosCelular';
import { nombresLegadoDesdeTextoLibre } from '@/lib/registro/ciEmpleadosNombresLegado';
import { registrarExpedienteObraYEntidad } from '@/lib/talento/expedienteCedula';
import {
  BUCKET_CONTRATOS,
  storagePathContratoBorrador,
  storagePathContratoFirmado,
  subirPdfContratos,
} from '@/lib/contratos/contratosStorage';
import { bufferPdfContratoObra } from '@/lib/contratos-obra/pdfBuffer';
import { cargarEmpresa, cargarObra } from '@/lib/contratos-obra/mapearEntidadObra';
import { textoContratoLleno } from '@/lib/contratos-obra/plantillas';
import { ESTADO_CONTRATO_OBRA, INGRESO_SEMANAL_USD, type DatosTrabajadorContrato, type FirmasContratoPdf } from '@/lib/contratos-obra/tipos';
import { buildUrlContratoTrabajador } from '@/lib/contratos-obra/urlPublica';
import { resolverOficio } from '@/lib/rrhh/cargaMasivaObreros';
import { tipoVacantePorNivel } from '@/lib/constants/cargosObreros';

const TOKEN_TTL_MS = 21 * 24 * 60 * 60 * 1000;

export function sanitizarNombrePdf(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .slice(0, 60) || 'trabajador';
}

async function upsertEmpleado(
  admin: SupabaseClient,
  opts: {
    proyectoId: string;
    entidadId: string | null;
    t: DatosTrabajadorContrato;
  },
): Promise<{ id: string } | { error: string }> {
  const cargo = resolverOficio(opts.t.oficio);
  if (!cargo) {
    return {
      error: `Cargo sin código, no se puede calcular el salario: el oficio «${opts.t.oficio ?? ''}» no está en la lista oficial del tabulador. Indica el código o la denominación oficial (p. ej. 3.2 ALBAÑIL DE 2da.).`,
    };
  }
  const nombreCompleto = `${opts.t.nombre} ${opts.t.apellido}`.trim();
  const { data: exist } = await admin
    .from('ci_empleados')
    .select('id')
    .eq('proyecto_modulo_id', opts.proyectoId)
    .eq('cedula', opts.t.cedula)
    .maybeSingle();

  const patch = {
    nombre_completo: nombreCompleto,
    nombres: nombresLegadoDesdeTextoLibre(opts.t.nombre),
    primer_nombre: opts.t.nombre.split(/\s+/)[0] || opts.t.nombre,
    primer_apellido: opts.t.apellido.split(/\s+/)[0] || opts.t.apellido,
    segundo_apellido: opts.t.apellido.split(/\s+/).slice(1).join(' ') || null,
    cedula: opts.t.cedula,
    documento: opts.t.cedula,
    telefono: opts.t.whatsapp,
    celular: celularParaInserto(null, opts.t.whatsapp),
    email: opts.t.email || null,
    nacionalidad: opts.t.nacionalidad || null,
    sexo: opts.t.sexo || null,
    estado_civil: opts.t.estadoCivil || null,
    domicilio_declarado: opts.t.domicilio || null,
    direccion_habitacion: opts.t.domicilio || null,
    proyecto_modulo_id: opts.proyectoId,
    entidad_id: opts.entidadId,
    cargo_codigo: cargo?.codigo ?? null,
    cargo_nombre: cargo?.nombre ?? opts.t.oficio,
    cargo_nivel: cargo?.nivel ?? null,
    cargo: cargo?.nombre ?? opts.t.oficio,
    rol_buscado: cargo?.nombre ?? opts.t.oficio,
    tipo_vacante: cargo ? tipoVacantePorNivel(cargo.nivel) : null,
    rol_examen: 'obrero',
  };

  if (exist?.id) {
    const { error } = await admin.from('ci_empleados').update(patch as never).eq('id', exist.id);
    if (error) {
      const { email: _e, sexo: _s, ...sinNuevos } = patch;
      void _e;
      void _s;
      const retry = await admin.from('ci_empleados').update(sinNuevos as never).eq('id', exist.id);
      if (retry.error) return { error: retry.error.message };
    }
    return { id: exist.id };
  }

  const { data: ins, error } = await admin
    .from('ci_empleados')
    .insert({
      ...patch,
      estado_proceso: 'cv_completado',
      respuestas_personalidad: {},
      respuestas_logica: {},
    } as never)
    .select('id')
    .single();
  if (error || !ins) {
    const { email: _e, sexo: _s, ...sinNuevos } = patch;
    void _e;
    void _s;
    const retry = await admin
      .from('ci_empleados')
      .insert({
        ...sinNuevos,
        estado_proceso: 'cv_completado',
        respuestas_personalidad: {},
        respuestas_logica: {},
      } as never)
      .select('id')
      .single();
    if (retry.error || !retry.data) return { error: error?.message ?? retry.error?.message ?? 'No se creó el expediente' };
    return { id: (retry.data as unknown as { id: string }).id };
  }
  return { id: (ins as unknown as { id: string }).id };
}

export type GenerarContratoObraOk = {
  contratoId: string;
  empleadoId: string;
  token: string;
  urlAceptacion: string;
  storagePath: string;
  categoria: DatosTrabajadorContrato['categoria'];
};

export async function generarContratoObraDeterminada(
  admin: SupabaseClient,
  opts: {
    proyectoId: string;
    entidadId?: string | null;
    trabajador: DatosTrabajadorContrato;
    publicBaseUrl: string;
    loteId: string;
    correlativo?: number | null;
    createdBy?: string | null;
  },
): Promise<GenerarContratoObraOk | { error: string; status?: number }> {
  const proyectoId = opts.proyectoId.trim();
  const obra = await cargarObra(admin, proyectoId);
  if (!obra) return { error: 'Obra no encontrada', status: 404 };
  const entidadId = (opts.entidadId ?? obra.entidadId ?? '').trim() || null;
  if (!entidadId) return { error: 'La obra no tiene empresa (entidad) asignada', status: 400 };
  const empresa = await cargarEmpresa(admin, entidadId);
  if (!empresa) return { error: 'Empresa no encontrada', status: 404 };

  const emp = await upsertEmpleado(admin, { proyectoId, entidadId, t: opts.trabajador });
  if ('error' in emp) return { error: emp.error, status: 500 };

  let buf: Buffer;
  try {
    buf = await bufferPdfContratoObra({
      empresa,
      obra,
      trabajador: opts.trabajador,
      correlativo: opts.correlativo,
      fechaFirmaIso: opts.trabajador.fechaInicio,
      firmas: { notaHuellaFisica: true },
    });
  } catch (e) {
    console.error('[contratos-obra] pdf', e);
    return { error: 'No se pudo generar el PDF', status: 500 };
  }

  const pathBorrador = storagePathContratoBorrador(proyectoId, opts.trabajador.cedula);
  const up = await subirPdfContratos(admin, pathBorrador, buf, true);
  if ('error' in up) return { error: up.error, status: 500 };

  const token = randomUUID();
  const ahora = new Date().toISOString();
  const expiresAt = new Date(Date.now() + TOKEN_TTL_MS).toISOString();
  const datos = opts.trabajador;

  const { data: exist } = await admin
    .from('ci_contratos_empleado_obra')
    .select('id')
    .eq('empleado_id', emp.id)
    .eq('obra_id', proyectoId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  const patch = {
    empleado_id: emp.id,
    obra_id: proyectoId,
    proyecto_id: proyectoId,
    estado_contrato: ESTADO_CONTRATO_OBRA.GENERADO,
    token_aceptacion: token,
    token_aceptacion_expires_at: expiresAt,
    storage_path_borrador: pathBorrador,
    laboral_pdf_storage_path: pathBorrador,
    url_contrato_borrador: pathBorrador,
    laboral_pdf_generado_at: ahora,
    categoria_contrato: datos.categoria,
    lote_id: opts.loteId,
    plantilla_codigo: datos.categoria === 'CALIFICADO' ? 'calificado' : 'ayudante',
    datos_trabajador: datos,
    salario_basico_diario_ves: datos.salarioBasicoDiarioBs,
    whatsapp_enviado_at: null,
    email_enviado_at: null,
    // Columnas NOT NULL del esquema original (migración 025); no son el flujo nuevo.
    monto_acordado_usd: INGRESO_SEMANAL_USD[datos.categoria],
    porcentaje_inicial: 0,
    texto_legal: textoContratoLleno({
      empresa,
      obra,
      trabajador: datos,
      correlativo: opts.correlativo,
      fechaFirmaIso: datos.fechaInicio,
    }),
  };

  let contratoId: string;
  const existId = (exist as unknown as { id?: string } | null)?.id;
  if (existId) {
    contratoId = existId;
    const { error } = await admin.from('ci_contratos_empleado_obra').update(patch as never).eq('id', contratoId);
    if (error) return { error: error.message, status: 500 };
  } else {
    const { data: ins, error } = await admin
      .from('ci_contratos_empleado_obra')
      .insert(patch as never)
      .select('id')
      .single();
    if (error || !ins) return { error: error?.message ?? 'No se creó el contrato', status: 500 };
    contratoId = (ins as unknown as { id: string }).id;
  }

  await registrarExpedienteObraYEntidad(admin, {
    empleadoId: emp.id,
    proyectoId,
    entidadId,
    cedula: datos.cedula,
    nombreCompleto: `${datos.nombre} ${datos.apellido}`.trim(),
  });

  return {
    contratoId,
    empleadoId: emp.id,
    token,
    urlAceptacion: buildUrlContratoTrabajador(opts.publicBaseUrl, contratoId, token),
    storagePath: pathBorrador,
    categoria: datos.categoria,
  };
}

export async function regenerarPdfContratoObra(
  admin: SupabaseClient,
  contratoId: string,
  firmas?: FirmasContratoPdf | null,
  destino: 'borrador' | 'firmado' = 'borrador',
): Promise<{ buf: Buffer; path: string } | { error: string }> {
  const { data: row, error } = await admin
    .from('ci_contratos_empleado_obra')
    .select('id,empleado_id,obra_id,proyecto_id,datos_trabajador,categoria_contrato')
    .eq('id', contratoId)
    .maybeSingle();
  if (error || !row) return { error: error?.message ?? 'Contrato no encontrado' };
  const c = row as unknown as {
    empleado_id: string;
    obra_id?: string | null;
    proyecto_id?: string | null;
    datos_trabajador?: DatosTrabajadorContrato | null;
    categoria_contrato?: string | null;
  };
  const proyectoId = (c.obra_id ?? c.proyecto_id ?? '').trim();
  if (!proyectoId) return { error: 'El contrato no tiene obra' };
  const obra = await cargarObra(admin, proyectoId);
  if (!obra) return { error: 'Obra no encontrada' };
  if (!obra.entidadId) return { error: 'La obra no tiene empresa' };
  const empresa = await cargarEmpresa(admin, obra.entidadId);
  if (!empresa) return { error: 'Empresa no encontrada' };
  const t = c.datos_trabajador;
  if (!t?.cedula) return { error: 'Faltan datos del trabajador en el contrato' };

  const buf = await bufferPdfContratoObra({
    empresa,
    obra,
    trabajador: t,
    fechaFirmaIso: t.fechaInicio,
    firmas: firmas ?? { notaHuellaFisica: true },
  });
  const path =
    destino === 'firmado'
      ? storagePathContratoFirmado(proyectoId, t.cedula)
      : storagePathContratoBorrador(proyectoId, t.cedula);
  const up = await subirPdfContratos(admin, path, buf, true);
  if ('error' in up) return { error: up.error };
  const patch =
    destino === 'firmado'
      ? { storage_path_firmado: path, url_contrato_firmado: path, laboral_pdf_storage_path: path }
      : { storage_path_borrador: path, laboral_pdf_storage_path: path, url_contrato_borrador: path };
  await admin.from('ci_contratos_empleado_obra').update(patch as never).eq('id', contratoId);
  return { buf, path };
}

export { BUCKET_CONTRATOS, TOKEN_TTL_MS };
