import { createElement } from 'react';
import { pdf } from '@react-pdf/renderer';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  calcularLiquidacion,
  configLiquidacionDesdeFila,
  resolverModalidad,
  type ConfigLiquidacionLegal,
  type EntradaLiquidacion,
  type ModalidadLiquidacion,
  type ResultadoLiquidacion,
  type TasaInteresMensual,
  type ComparacionLiquidacion,
  calcularComparado,
} from '@/lib/nomina/liquidacionEtapa5';
import { esCargoManoObraDirecta } from '@/lib/nomina/clasificarCargoNomina';

import { LiquidacionPdf, type MetaLiquidacionPdf } from '@/lib/nomina/LiquidacionPdf';
import { cargarEmpresa } from '@/lib/contratos-obra/mapearEntidadObra';
import { obtenerTasaBcvVesPorUsd } from '@/lib/finanzas/bcvTasaPorFecha';
import { cargarPoliticaVigenteEntidad } from '@/lib/nomina/perfilPoliticaServer';
import { aplicarPoliticaAConfigLiquidacion } from '@/lib/nomina/politicaLaboral';

export type { ModalidadLiquidacion };

export const BUCKET_LIQUIDACIONES = 'nomina-recibos';
export const TOKEN_LIQUIDACION_TTL_MS = 21 * 24 * 60 * 60 * 1000;
export const HINT_MIGRACION_429 =
  'Falta la migración 429_nomina_liquidacion_vacaciones_prestaciones_paquete.sql (Etapa 5).';

export function etiquetaModalidad(m: ModalidadLiquidacion, prorrateo: boolean): string {
  if (m === 'paquete') {
    return prorrateo
      ? 'Paquete: una semana de salario por mes; último mes prorrateado por días trabajados'
      : 'Paquete: una semana de salario por cada mes completo';
  }
  if (m === 'convencion') {
    return 'Convención Colectiva de la Construcción: vacaciones y bono 80 días, utilidades 100 días, prestaciones 72 días/año';
  }
  return 'Ley (LOTTT): vacaciones, bono vacacional, utilidades y prestaciones (personal de oficina)';
}

export function esModalidad(v: unknown): v is ModalidadLiquidacion {
  return v === 'ley' || v === 'paquete' || v === 'convencion';
}

export async function cargarTasasInteresBcv(db: SupabaseClient): Promise<TasaInteresMensual[]> {
  const { data, error } = await db
    .from('rrhh_tasas_interes_bcv')
    .select('anio, mes, tasa_promedio')
    .order('anio', { ascending: true })
    .order('mes', { ascending: true });
  if (error) return [];
  return (data ?? []) as TasaInteresMensual[];
}

export function pathPdfLiquidacion(id: string, firmado: boolean): string {
  return 'liquidaciones/' + id + (firmado ? '-firmado' : '') + '.pdf';
}
export function pathFirmaLiquidacion(id: string): string {
  return 'liquidaciones/' + id + '-firma.png';
}

export function esFaltaMigracion(msg: string | null | undefined): boolean {
  return Boolean(msg && /(rrhh_liquidacion|does not exist|schema cache|42703|42P01)/i.test(msg));
}

export async function cargarConfigLiquidacion(
  db: SupabaseClient,
  fecha?: string | null,
): Promise<ConfigLiquidacionLegal> {
  const hasta = (fecha ?? new Date().toISOString()).slice(0, 10);
  const { data } = await db
    .from('ci_config_nomina_legal')
    .select('*')
    .lte('vigencia_desde', hasta)
    .order('vigencia_desde', { ascending: false })
    .limit(1)
    .maybeSingle();
  return configLiquidacionDesdeFila(data as Record<string, unknown> | null);
}

export type FichaLiquidacion = {
  empleado_id: string;
  entidad_id: string | null;
  modalidad_override: ModalidadLiquidacion | null;
  prorrateo_override: boolean | null;
  fecha_ingreso: string | null;
  fecha_egreso: string | null;
  salario_diario_usd: number | null;
  salario_normal_diario_usd: number | null;
  anticipos_usd: number;
  vacaciones_disfrutadas_dias: number;
  notas: string | null;
};

export type ModalidadEntidad = {
  id: string;
  entidad_id: string | null;
  nombre_empresa: string;
  modalidad: ModalidadLiquidacion;
  prorrateo_ultimo_mes: boolean;
  vigencia_desde: string;
  notas: string | null;
};

export async function listarModalidades(db: SupabaseClient): Promise<ModalidadEntidad[]> {
  const { data, error } = await db
    .from('rrhh_liquidacion_modalidad_entidad')
    .select('*')
    .order('nombre_empresa', { ascending: true })
    .order('vigencia_desde', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as ModalidadEntidad[];
}

function modalidadVigente(
  lista: ModalidadEntidad[],
  entidadId: string | null,
  fecha: string,
): ModalidadEntidad | null {
  if (!entidadId) return null;
  const c = lista
    .filter((m) => m.entidad_id === entidadId && m.vigencia_desde.slice(0, 10) <= fecha)
    .sort((a, b) => b.vigencia_desde.localeCompare(a.vigencia_desde));
  return c[0] ?? null;
}

import { salarioTabuladorTrabajador, type SalarioTabuladorTrabajador } from '@/lib/nomina/tabuladorObreroServer';

export type ContextoTrabajador = {
  trabajador: {
    id: string;
    nombre: string;
    cedula: string;
    oficio: string;
    cargo_codigo: string | null;
    cargo_nombre: string | null;
    whatsapp: string;
    entidad_id: string | null;
    entidad_nombre: string | null;
    obra_nombre: string | null;
  };
  ficha: FichaLiquidacion | null;
  entidadSugerida: { id: string | null; nombre: string | null; origen: string };
  fechaIngresoSugerida: string | null;
  salarioDiarioSugeridoUsd: number | null;
  /** Etapa 6: salario del tabulador según el cargo (obreros), con override de la ficha. */
  salarioTabulador: SalarioTabuladorTrabajador | null;
  /** Origen del salario sugerido. */
  origenSalarioSugerido: 'ficha' | 'tabulador' | null;
  esObrero: boolean;
  modalidades: ModalidadEntidad[];
  entidades: Array<{ id: string; nombre: string }>;
};

export async function cargarContextoTrabajador(db: SupabaseClient, id: string): Promise<ContextoTrabajador | null> {
  const { data: emp } = await db.from('ci_empleados').select('*').eq('id', id).maybeSingle();
  if (!emp) return null;
  const row = emp as Record<string, unknown>;

  const { data: fichaRow, error: fErr } = await db
    .from('rrhh_liquidacion_trabajador')
    .select('*')
    .eq('empleado_id', id)
    .maybeSingle();
  if (fErr && esFaltaMigracion(fErr.message)) throw new Error(HINT_MIGRACION_429);
  const ficha = (fichaRow as FichaLiquidacion | null) ?? null;

  const { data: contrs } = await db
    .from('ci_contratos_empleado_obra')
    .select('proyecto_id, fecha_ingreso, salario_basico_diario_ves, created_at')
    .eq('empleado_id', id)
    .order('created_at', { ascending: false })
    .limit(5);
  const contratos = (contrs ?? []) as Array<Record<string, unknown>>;

  const { data: contr } = await db
    .from('rrhh_contrataciones')
    .select('entidad_id, proyecto_id, fecha_inicio')
    .eq('empleado_id', id)
    .order('created_at', { ascending: false })
    .limit(1);
  const contratacion = ((contr ?? []) as Array<Record<string, unknown>>)[0] ?? null;

  let entidadId: string | null = ficha?.entidad_id ?? null;
  let origen = entidadId ? 'ficha de liquidación' : '';
  if (!entidadId && row.entidad_id) {
    entidadId = String(row.entidad_id);
    origen = 'ficha del trabajador';
  }
  if (!entidadId && contratacion?.entidad_id) {
    entidadId = String(contratacion.entidad_id);
    origen = 'contratación';
  }
  const proyectoId =
    String(contratos[0]?.proyecto_id ?? contratacion?.proyecto_id ?? row.proyecto_modulo_id ?? '').trim() || null;
  let obraNombre: string | null = null;
  if (proyectoId) {
    const { data: pr } = await db.from('ci_proyectos').select('nombre, entidad_id').eq('id', proyectoId).maybeSingle();
    const p = pr as { nombre?: string; entidad_id?: string } | null;
    obraNombre = p?.nombre ?? null;
    if (!entidadId && p?.entidad_id) {
      entidadId = p.entidad_id;
      origen = 'obra / proyecto';
    }
  }
  let entidadNombre: string | null = null;
  if (entidadId) {
    const { data: en } = await db.from('ci_entidades').select('nombre').eq('id', entidadId).maybeSingle();
    entidadNombre = (en as { nombre?: string } | null)?.nombre ?? null;
  }

  const fechaIngresoSugerida =
    ficha?.fecha_ingreso ??
    (contratos.find((c) => c.fecha_ingreso)?.fecha_ingreso as string | undefined) ??
    (contratacion?.fecha_inicio as string | undefined) ??
    (row.join_date as string | undefined) ??
    null;

  let salarioTabulador: SalarioTabuladorTrabajador | null = null;
  try {
    salarioTabulador = await salarioTabuladorTrabajador(db, id);
  } catch {
    salarioTabulador = null;
  }
  const salarioFichaUsd = ficha?.salario_diario_usd != null ? Number(ficha.salario_diario_usd) : null;

  const modalidades = await listarModalidades(db);
  const { data: ents } = await db.from('ci_entidades').select('id, nombre').order('nombre');

  return {
    trabajador: {
      id,
      nombre: String(row.nombre_completo ?? ''),
      cedula: String(row.cedula ?? row.documento ?? ''),
      oficio: [row.cargo_codigo, row.cargo_nombre].filter(Boolean).join(' '),
      cargo_codigo: row.cargo_codigo ? String(row.cargo_codigo) : null,
      cargo_nombre: row.cargo_nombre ? String(row.cargo_nombre) : null,
      whatsapp: String(row.celular ?? row.telefono ?? ''),
      entidad_id: row.entidad_id ? String(row.entidad_id) : null,
      entidad_nombre: entidadNombre,
      obra_nombre: obraNombre,
    },
    ficha,
    entidadSugerida: { id: entidadId, nombre: entidadNombre, origen: origen || 'sin empresa' },
    fechaIngresoSugerida: fechaIngresoSugerida ? String(fechaIngresoSugerida).slice(0, 10) : null,
    salarioDiarioSugeridoUsd:
      salarioFichaUsd ?? (salarioTabulador?.salarioDiarioUsd != null ? salarioTabulador.salarioDiarioUsd : null),
    salarioTabulador,
    origenSalarioSugerido:
      salarioFichaUsd != null ? 'ficha' : salarioTabulador?.salarioDiarioUsd != null ? 'tabulador' : null,
    // Sin cargo asignado se trata como obrero (la mayoría del personal de obra).
    esObrero:
      !String(row.cargo_codigo ?? '').trim() ||
      esCargoManoObraDirecta(String(row.cargo_codigo)) ||
      contratos.length > 0,
    modalidades,
    entidades: ((ents ?? []) as Array<{ id: string; nombre: string }>).map((e) => ({ id: e.id, nombre: e.nombre })),
  };
}

export type SolicitudCalculo = {
  entidad_id?: string | null;
  modalidad?: ModalidadLiquidacion | null;
  prorrateo_ultimo_mes?: boolean | null;
  fecha_inicio: string;
  fecha_fin: string;
  salario_diario_usd: number;
  salario_normal_diario_usd?: number | null;
  tasa_bcv?: number | null;
  tasa_bcv_fecha?: string | null;
  dias_ultimo_mes?: number | null;
  dias_del_mes?: number | null;
  anticipos_usd?: number | null;
  vacaciones_disfrutadas_dias?: number | null;
};

export async function calcularParaTrabajador(
  db: SupabaseClient,
  empleadoId: string,
  s: SolicitudCalculo,
): Promise<{
  resultado: ResultadoLiquidacion;
  modalidad: ModalidadLiquidacion;
  prorrateo: boolean;
  origenModalidad: string;
  entidadId: string | null;
  entrada: EntradaLiquidacion;
  comparacion: ComparacionLiquidacion;
  esObrero: boolean;
}> {
  const ctx = await cargarContextoTrabajador(db, empleadoId);
  if (!ctx) throw new Error('Trabajador no encontrado');
  const entidadId = (s.entidad_id ?? ctx.entidadSugerida.id ?? null) || null;
  const fechaCorte = s.fecha_fin.slice(0, 10);
  const cfgEnt = modalidadVigente(ctx.modalidades, entidadId, fechaCorte);
  const res = resolverModalidad(
    cfgEnt ? { modalidad: cfgEnt.modalidad, prorrateo_ultimo_mes: cfgEnt.prorrateo_ultimo_mes } : null,
    {
      modalidad: ctx.ficha?.modalidad_override ?? null,
      prorrateo_ultimo_mes: ctx.ficha?.prorrateo_override ?? null,
    },
    {
      esObrero: ctx.esObrero,
      modalidadLiquidacion: esModalidad(s.modalidad) ? s.modalidad : null,
      prorrateoLiquidacion: s.prorrateo_ultimo_mes ?? null,
    },
  );
  const modalidad = res.modalidad;
  const prorrateo = res.prorrateoUltimoMes;

  let tasa = Number(s.tasa_bcv) || 0;
  let tasaFecha = s.tasa_bcv_fecha ?? null;
  if (!(tasa > 0)) {
    const fechaTasa = (s.tasa_bcv_fecha ?? fechaCorte).slice(0, 10);
    try {
      const r = await obtenerTasaBcvVesPorUsd(fechaTasa, { supabase: db });
      tasa = Number(r.tasa_bcv_ves_por_usd) || 0;
      tasaFecha = r.fecha_valor ?? r.fecha ?? fechaTasa;
    } catch {
      tasa = 0;
    }
  } else if (!tasaFecha) {
    tasaFecha = fechaCorte;
  }

  const configBase = await cargarConfigLiquidacion(db, fechaCorte);
  // Política laboral vigente de la entidad a la fecha de corte (migración 460); vacía = valores actuales.
  const politica = await cargarPoliticaVigenteEntidad(db, entidadId, fechaCorte);
  const config = aplicarPoliticaAConfigLiquidacion(configBase, politica);
  const entrada: EntradaLiquidacion = {
    modalidad,
    fechaInicio: s.fecha_inicio.slice(0, 10),
    fechaFin: fechaCorte,
    salarioDiarioUsd: Number(s.salario_diario_usd) || 0,
    salarioNormalDiarioUsd: s.salario_normal_diario_usd ?? ctx.ficha?.salario_normal_diario_usd ?? null,
    tasaBcv: tasa,
    tasaBcvFecha: tasaFecha,
    prorrateoUltimoMes: modalidad === 'paquete' ? prorrateo : false,
    diasUltimoMesManual: s.dias_ultimo_mes ?? null,
    diasDelMesManual: s.dias_del_mes ?? null,
    anticiposUsd: s.anticipos_usd ?? ctx.ficha?.anticipos_usd ?? 0,
    vacacionesDisfrutadasDias: s.vacaciones_disfrutadas_dias ?? ctx.ficha?.vacaciones_disfrutadas_dias ?? 0,
    config,
    tasasInteres: await cargarTasasInteresBcv(db),
  };
  const comparacion = calcularComparado(entrada, ctx.esObrero);
  const resultado = comparacion.aplicada;
  return {
    resultado,
    modalidad,
    prorrateo: entrada.prorrateoUltimoMes,
    origenModalidad: res.origen,
    entidadId,
    entrada,
    comparacion,
    esObrero: ctx.esObrero,
  };
}

export type LiquidacionFila = {
  id: string;
  empleado_id: string;
  entidad_id: string | null;
  modalidad: ModalidadLiquidacion;
  prorrateo_ultimo_mes: boolean;
  fecha_inicio: string;
  fecha_fin: string;
  tasa_bcv: number;
  tasa_bcv_fecha: string | null;
  total_usd: number;
  total_ves: number;
  detalle: ResultadoLiquidacion;
  estado: string;
  estado_firma: string;
  token: string | null;
  token_expires_at: string | null;
  pdf_path: string | null;
  pdf_firmado_path: string | null;
  firma_png_path: string | null;
  firma_at: string | null;
  observacion_nota: string | null;
  created_at: string;
  tipo?: string | null;
  motivo_egreso?: string | null;
};

export async function metaPdfLiquidacion(
  db: SupabaseClient,
  liq: LiquidacionFila,
  firmaPngDataUrl?: string | null,
): Promise<MetaLiquidacionPdf> {
  const { data: emp } = await db
    .from('ci_empleados')
    .select('nombre_completo, cedula, documento, cargo_nombre, cargo_codigo')
    .eq('id', liq.empleado_id)
    .maybeSingle();
  const e = (emp ?? {}) as Record<string, unknown>;
  const empresa = liq.entidad_id ? await cargarEmpresa(db, liq.entidad_id) : null;
  return {
    empresa: empresa?.razonSocial ?? 'Entidad de trabajo',
    empresaRif: empresa?.rif ?? null,
    trabajadorNombre: String(e.nombre_completo ?? ''),
    trabajadorCedula: String(e.cedula ?? e.documento ?? ''),
    cargoOficio: [e.cargo_codigo, e.cargo_nombre].filter(Boolean).join(' ') || null,
    modalidadEtiqueta: etiquetaModalidad(liq.modalidad, liq.prorrateo_ultimo_mes),
    titulo: liq.tipo === 'final' ? 'LIQUIDACIÓN FINAL DE LA RELACIÓN DE TRABAJO (FINIQUITO)' : null,
    firmaPngDataUrl: firmaPngDataUrl ?? null,
    firmaAt: liq.firma_at,
    estado: liq.estado,
  };
}

export async function bufferPdfLiquidacion(meta: MetaLiquidacionPdf, calc: ResultadoLiquidacion): Promise<Buffer> {
  const node = createElement(LiquidacionPdf, { meta, calc });
  const blob = await pdf(node as Parameters<typeof pdf>[0]).toBlob();
  return Buffer.from(await blob.arrayBuffer());
}
