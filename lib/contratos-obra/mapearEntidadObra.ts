import type { SupabaseClient } from '@supabase/supabase-js';
import { camposRegistroMercantilContrato } from '@/lib/talento/registroMercantilCamposPdf';
import { nombreEntidad, type EntidadConNombre } from '@/lib/entidades/nombreEntidad';
import type { DatosEmpresaContrato, DatosObraContrato, SexoContrato } from '@/lib/contratos-obra/tipos';

function str(v: unknown): string {
  return v == null ? '' : String(v).trim();
}

function sexoDesdeGenero(raw: unknown): SexoContrato | '' {
  const t = str(raw).toUpperCase();
  if (t === 'F' || t === 'FEMENINO') return 'F';
  if (t === 'M' || t === 'MASCULINO') return 'M';
  return '';
}

export function empresaDesdeEntidadRow(row: Record<string, unknown>): DatosEmpresaContrato {
  const rmRaw = row.registro_mercantil;
  const rm = camposRegistroMercantilContrato(rmRaw);
  const rmObj =
    rmRaw && typeof rmRaw === 'object' && !Array.isArray(rmRaw)
      ? (rmRaw as Record<string, unknown>)
      : {};
  const reps = Array.isArray(rmObj.representantes) ? rmObj.representantes : [];
  const r0 = (reps[0] ?? {}) as Record<string, unknown>;
  const razon =
    str(row.nombre_legal) ||
    nombreEntidad(row as EntidadConNombre) ||
    str(row.nombre);

  return {
    id: str(row.id),
    razonSocial: razon,
    domicilio:
      str(row.domicilio_fiscal) ||
      str(row.direccion_fiscal) ||
      str(rmObj.domicilio_empresa),
    sector: str(rmObj.domicilio_sector_registro),
    municipio: str(row.municipio_fiscal) || str(rmObj.domicilio_municipio_registro),
    estado: str(row.estado_fiscal) || str(rmObj.domicilio_estado_registro) || 'Nueva Esparta',
    rif: str(row.rif),
    rmOficina: rm.circunscripcion,
    rmFecha: rm.fecha,
    rmNumero: rm.numero,
    rmTomo: rm.tomo,
    repNombre: str(row.rep_legal_nombre) || str(r0.nombre) || str(row.representante_legal),
    repCedula: str(row.rep_legal_cedula) || str(r0.cedula),
    repEstadoCivil: str(row.rep_legal_estado_civil) || str(r0.estado_civil),
    repCargo: str(row.rep_legal_cargo) || str(r0.cargo) || 'DIRECTOR(A)',
    repSexo: sexoDesdeGenero(row.rep_legal_genero ?? r0.genero),
    repNacionalidad: str(row.rep_legal_nacionalidad) || str(r0.nacionalidad),
  };
}

export function obraDesdeProyectoRow(row: Record<string, unknown>): DatosObraContrato {
  return {
    id: str(row.id),
    nombre: str(row.nombre) || str(row.nombre_proyecto),
    fasesTecnicas: str(row.fase_tecnica_contrato),
    direccion: str(row.obra_ubicacion) || str(row.ubicacion) || str(row.direccion),
    expedienteNumero: str(row.expediente_obra) || str(row.expediente_numero),
    sindicato: str(row.sindicato_convenio),
    actaConvenioFecha: str(row.acta_convenio_fecha),
    entidadId: str(row.entidad_id) || null,
  };
}

const SELECT_ENTIDAD =
  'id,nombre,nombre_legal,nombre_comercial,rif,domicilio_fiscal,direccion_fiscal,municipio_fiscal,estado_fiscal,representante_legal,rep_legal_nombre,rep_legal_cedula,rep_legal_cargo,rep_legal_estado_civil,rep_legal_nacionalidad,rep_legal_genero,registro_mercantil';

const SELECT_PROYECTO =
  'id,nombre,nombre_proyecto,entidad_id,obra_ubicacion,fase_tecnica_contrato,domicilio_procesal_contrato,expediente_obra,sindicato_convenio,acta_convenio_fecha';

export async function cargarEmpresa(admin: SupabaseClient, entidadId: string): Promise<DatosEmpresaContrato | null> {
  const { data, error } = await admin.from('ci_entidades').select(SELECT_ENTIDAD).eq('id', entidadId).maybeSingle();
  if (error || !data) {
    const lite = await admin
      .from('ci_entidades')
      .select('id,nombre,nombre_legal,rif,domicilio_fiscal,direccion_fiscal,representante_legal,rep_legal_nombre,rep_legal_cedula,rep_legal_cargo,registro_mercantil')
      .eq('id', entidadId)
      .maybeSingle();
    if (lite.error || !lite.data) return null;
    return empresaDesdeEntidadRow(lite.data as Record<string, unknown>);
  }
  return empresaDesdeEntidadRow(data as Record<string, unknown>);
}

export async function cargarObra(admin: SupabaseClient, proyectoId: string): Promise<DatosObraContrato | null> {
  const { data, error } = await admin.from('ci_proyectos').select(SELECT_PROYECTO).eq('id', proyectoId).maybeSingle();
  if (error || !data) {
    const lite = await admin
      .from('ci_proyectos')
      .select('id,nombre,nombre_proyecto,entidad_id,obra_ubicacion,fase_tecnica_contrato')
      .eq('id', proyectoId)
      .maybeSingle();
    if (lite.error || !lite.data) return null;
    return obraDesdeProyectoRow(lite.data as Record<string, unknown>);
  }
  return obraDesdeProyectoRow(data as Record<string, unknown>);
}

export { SELECT_ENTIDAD, SELECT_PROYECTO };
