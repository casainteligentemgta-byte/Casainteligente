import { NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { resumirSemanaEmpleado, type MarcaResumen } from '@/lib/rrhh/asistencia/resumenSemanal';
import { cargarFeriadosLaborales } from '@/lib/rrhh/feriadosLaborales';
import { clasificarEstadoFicha } from '@/lib/rrhh/asistencia/clasificarEstado';
import { esEstadoAsistencia, HINT_MIGRACION_427 } from '@/lib/rrhh/asistencia/estados';
import {
  esEstadoDocumentoCaptacion,
  esTipoDocumentoCaptacion,
  resumenChecklist,
  type ItemChecklistCaptacion,
} from '@/lib/rrhh/captacion/checklist';
import { HINT_MIGRACION_425, ultimaEtapaEmpleado } from '@/lib/rrhh/captacion/server';
import { lunesDeSemanaIso } from '@/lib/nomina/semanaIsoNomina';
import { normalizarEstadoContrato } from '@/lib/contratos/rrhhContratoEstados';
import { urlPdfContratoEmpleadoRrhh } from '@/lib/rrhh/contratoPdfEnlace';
import { resolverSrcMediaRrhh, signedUrlRrhh } from '@/lib/storage/signedUrlRrhh';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { salarioTabuladorTrabajador } from '@/lib/nomina/tabuladorObreroServer';
import { cargoOficialPorCodigo, tipoVacantePorNivel } from '@/lib/constants/cargosObreros';

export const dynamic = 'force-dynamic';

type Ctx = { params: { id: string } };

function lunesHaceSemanas(n: number): string {
  const t = new Date();
  t.setUTCDate(t.getUTCDate() - n * 7);
  return lunesDeSemanaIso(t.toISOString().slice(0, 10));
}

export async function GET(_req: Request, ctx: Ctx) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const db = admin.client;
  const id = (ctx.params.id ?? '').trim();
  if (!id) return NextResponse.json({ error: 'Falta el trabajador' }, { status: 400 });

  const { data: emp, error } = await db.from('ci_empleados').select('*').eq('id', id).maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!emp) return NextResponse.json({ error: 'Trabajador no encontrado' }, { status: 404 });
  const row = emp as Record<string, unknown>;

  const etapa = await ultimaEtapaEmpleado(db, id, String(row.estado_proceso ?? ''));

  const [{ data: docs }, { data: hist }, { data: contrs }, { data: paraf }, { data: asistencias }] =
    await Promise.all([
      db.from('rrhh_candidato_documentos_check').select('*').eq('empleado_id', id),
      db.from('rrhh_candidato_etapas').select('id,etapa,nota,actor_id,created_at').eq('empleado_id', id).order('created_at', { ascending: false }).limit(40),
      db.from('ci_contratos_empleado_obra').select('*').eq('empleado_id', id).order('created_at', { ascending: false }).limit(20),
      db.from('rrhh_inscripciones_parafiscales').select('*').eq('empleado_id', id),
      db
        .from('rrhh_asistencias_diarias')
        .select('empleado_id,fecha,estado,horas_extra,horas_nocturnas,nocturno,feriado')
        .eq('empleado_id', id)
        .gte('fecha', lunesHaceSemanas(4))
        .order('fecha', { ascending: true }),
    ]);

  const documentos: Array<{
    tipo: string;
    estado: string;
    storage_path: string | null;
    url: string | null;
  }> = [];
  const checklistItems: ItemChecklistCaptacion[] = [];
  for (const d of (docs ?? []) as Array<{ tipo?: string; estado?: string; storage_path?: string | null }>) {
    let url: string | null = null;
    if (d.storage_path) {
      const signed = await signedUrlRrhh(db, String(d.storage_path));
      url = 'url' in signed ? signed.url : null;
    }
    const tipo = String(d.tipo ?? '');
    const estado = String(d.estado ?? 'pendiente');
    documentos.push({ tipo, estado, storage_path: d.storage_path ?? null, url });
    if (esTipoDocumentoCaptacion(tipo) && esEstadoDocumentoCaptacion(estado)) {
      checklistItems.push({ tipo, estado, storage_path: d.storage_path ?? null });
    }
  }

  const parafiscales = [];
  for (const p of (paraf ?? []) as Array<{ soporte_path?: string | null; [k: string]: unknown }>) {
    let soporte_url: string | null = null;
    if (p.soporte_path) {
      const signed = await signedUrlRrhh(db, String(p.soporte_path));
      soporte_url = 'url' in signed ? signed.url : null;
    }
    parafiscales.push({ ...p, soporte_url });
  }

  const fotoUrl = await resolverSrcMediaRrhh(db, String(row.foto_perfil_url ?? ''));
  const proyectoId = String(row.proyecto_modulo_id ?? '').trim();
  const entidadId = String(row.entidad_id ?? '').trim();
  let obraNombre: string | null = null;
  let entidadNombre: string | null = null;
  if (proyectoId) {
    const { data: pr } = await db.from('ci_proyectos').select('nombre,entidad_id').eq('id', proyectoId).maybeSingle();
    obraNombre = (pr as { nombre?: string } | null)?.nombre ?? null;
  }
  if (entidadId) {
    const { data: en } = await db.from('ci_entidades').select('nombre').eq('id', entidadId).maybeSingle();
    entidadNombre = (en as { nombre?: string } | null)?.nombre ?? null;
  }

  let tabulador: Record<string, unknown> | null = null;
  const cargoCodigo = String(row.cargo_codigo ?? '').trim();
  if (cargoCodigo) {
    const { data: tab } = await db
      .from('ci_config_nomina')
      .select('cargo_codigo,cargo_nombre,nivel_salarial,salario_base_mensual,cestaticket_mensual')
      .eq('cargo_codigo', cargoCodigo)
      .maybeSingle();
    tabulador = (tab as Record<string, unknown> | null) ?? null;
  }
  // Etapa 6: salario vigente del tabulador según el cargo (nivel), con override de la ficha.
  try {
    const st = await salarioTabuladorTrabajador(db, id);
    if (st && st.salarioDiarioVes != null) {
      tabulador = {
        ...(tabulador ?? {}),
        cargo_nombre: (tabulador?.cargo_nombre as string | undefined) ?? st.cargoNombre ?? undefined,
        vigente: {
          nivel: st.nivel,
          salario_diario_ves: st.salarioDiarioVes,
          salario_semanal_ves: st.salarioSemanalVes,
          salario_diario_usd: st.salarioDiarioUsd,
          tasa_bcv: st.tasaBcv,
          vigencia_desde: st.vigenciaDesde,
          origen: st.origen,
        },
      };
    }
  } catch {
    // sin tabulador vigente: se muestra solo la referencia histórica
  }

  const contratos = ((contrs ?? []) as Array<Record<string, unknown>>).map((c) => {
    const estado = normalizarEstadoContrato(String(c.estado_contrato ?? ''));
    return {
      id: String(c.id ?? ''),
      estado,
      estado_raw: c.estado_contrato ?? null,
      obra_id: c.obra_id ?? null,
      categoria: c.categoria ?? c.tipo_contrato ?? null,
      fecha_ingreso: c.fecha_ingreso ?? c.fecha_inicio ?? null,
      pdf_url: urlPdfContratoEmpleadoRrhh(id),
    };
  });

  const marcas: MarcaResumen[] = ((asistencias ?? []) as Array<Record<string, unknown>>).map((m) => {
    const estadoRaw = String(m.estado);
    return {
      empleado_id: id,
      fecha: String(m.fecha ?? '').slice(0, 10),
      estado: esEstadoAsistencia(estadoRaw) ? estadoRaw : 'ausente',
      horas_extra: Number(m.horas_extra) || 0,
      horas_nocturnas: Number(m.horas_nocturnas) || 0,
      nocturno: Boolean(m.nocturno),
      feriado: Boolean(m.feriado),
    };
  });

  const politicaFeriados = await cargarFeriadosLaborales(db, {
    proyectoId: proyectoId || null,
    entidadId: entidadId || null,
  });
  const feriadosFicha = new Set(Array.from(politicaFeriados.feriados.keys()));
  const semanaActual = resumirSemanaEmpleado(id, lunesHaceSemanas(0), marcas, feriadosFicha);
  const ultimas4 = [0, 1, 2, 3].map((n) => resumirSemanaEmpleado(id, lunesHaceSemanas(n), marcas, feriadosFicha));

  const estadoFicha = clasificarEstadoFicha({
    estado: String(row.estado ?? ''),
    estatus: String(row.estatus ?? ''),
    estado_proceso: String(row.estado_proceso ?? ''),
    etapa,
    tiene_contrato: contratos.length > 0,
  });

  return NextResponse.json({
    trabajador: {
      id,
      nombre: String(row.nombre_completo ?? ''),
      cedula: String(row.cedula ?? row.documento ?? ''),
      whatsapp: String(row.celular ?? row.telefono ?? ''),
      email: String(row.email ?? ''),
      oficio: [row.cargo_codigo, row.cargo_nombre].filter(Boolean).join(' '),
      cargo_codigo: row.cargo_codigo,
      cargo_nombre: row.cargo_nombre ?? null,
      cargo_nivel: row.cargo_nivel,
      cargo_sin_codigo: !cargoOficialPorCodigo(row.cargo_codigo as string | null),
      categoria: row.categoria ?? null,
      estatus_cuadrilla: row.estatus,
      estado: estadoFicha,
      entidad_id: entidadId || null,
      entidad_nombre: entidadNombre,
      proyecto_id: proyectoId || null,
      obra_nombre: obraNombre,
      foto_url: fotoUrl,
    },
    etapa,
    checklist: resumenChecklist(checklistItems),
    documentos,
    historial: hist ?? [],
    contratos,
    parafiscales,
    tabulador,
    asistencia: {
      semana_actual: semanaActual,
      ultimas_4: ultimas4,
    },
    recibos: await cargarRecibosFicha(db, id),
    hints: {
      captacion: HINT_MIGRACION_425,
      asistencia: HINT_MIGRACION_427,
    },
  });
}

async function cargarRecibosFicha(db: SupabaseClient, empleadoId: string) {
  const { data, error } = await db
    .from('ci_nomina_obra_recibos')
    .select('id, periodo_id, estado, neto_usd, neto_ves, firma_at, observacion_nota, created_at')
    .eq('empleado_id', empleadoId)
    .order('created_at', { ascending: false })
    .limit(24);
  if (error) return [];
  const out = [];
  for (const r of data ?? []) {
    const row = r as Record<string, unknown>;
    let semana: string | null = null;
    if (row.periodo_id) {
      const { data: p } = await db
        .from('ci_nomina_obra_periodos')
        .select('semana_inicio, semana_fin')
        .eq('id', String(row.periodo_id))
        .maybeSingle();
      semana = (p as { semana_inicio?: string } | null)?.semana_inicio ?? null;
    }
    out.push({
      id: String(row.id),
      estado: String(row.estado ?? ''),
      neto_usd: Number(row.neto_usd ?? 0),
      neto_ves: Number(row.neto_ves ?? 0),
      firma_at: row.firma_at ?? null,
      observacion_nota: row.observacion_nota ?? null,
      semana_inicio: semana,
      pdf_url: `/api/rrhh/nomina/recibos/${row.id}/pdf`,
    });
  }
  return out;
}

/**
 * PATCH { cargo_codigo } — asigna el oficio oficial del tabulador a la ficha.
 * Guarda cargo_codigo, cargo_nombre y cargo_nivel de la lista oficial (no se acepta texto libre).
 */
export async function PATCH(req: Request, ctx: Ctx) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const id = ctx.params.id;
  let body: { cargo_codigo?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  const cargo = cargoOficialPorCodigo(body.cargo_codigo);
  if (!cargo) {
    return NextResponse.json(
      { error: 'Elige el oficio de la lista oficial del tabulador (código, p. ej. 3.2 ALBAÑIL DE 2da.).' },
      { status: 400 },
    );
  }
  const { data: actual, error: errSel } = await admin.client
    .from('ci_empleados')
    .select('id,hoja_vida_obrero')
    .eq('id', id)
    .maybeSingle();
  if (errSel || !actual) return NextResponse.json({ error: 'No se encontró el trabajador.' }, { status: 404 });
  const cambios: Record<string, unknown> = {
    cargo_codigo: cargo.codigo,
    cargo_nombre: cargo.nombre,
    cargo_nivel: cargo.nivel,
    tipo_vacante: tipoVacantePorNivel(cargo.nivel),
    cargo: cargo.nombre,
    rol_buscado: cargo.nombre,
  };
  const hoja = (actual as { hoja_vida_obrero?: unknown }).hoja_vida_obrero;
  if (hoja && typeof hoja === 'object' && !Array.isArray(hoja)) {
    const h = hoja as Record<string, unknown>;
    const contratacion =
      h.contratacion && typeof h.contratacion === 'object' ? (h.contratacion as Record<string, unknown>) : {};
    cambios.hoja_vida_obrero = { ...h, contratacion: { ...contratacion, cargoUOficio: cargo.nombre } };
  }
  const { error } = await admin.client.from('ci_empleados').update(cambios as never).eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, cargo_codigo: cargo.codigo, cargo_nombre: cargo.nombre, cargo_nivel: cargo.nivel });
}
