/**
 * Auditor continuo CCO: revisión de tablas (higiene) + contratos + caja.
 * Solo lectura / dry-run; notifica al bot ERP Casa Inteligente si hay hallazgos.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  cargarAlertasConfig,
  canalAdminTelegramDesdeEnv,
} from '@/lib/alertas/alertasConfig';
import { conciliarContratosPorProveedor } from '@/lib/contabilidad/cco/conciliacionContratos';
import { cargarJerarquiaContratos } from '@/lib/contabilidad/cco/contratosJerarquia';
import { honorariosAdminPctODefault } from '@/lib/contabilidad/cco/honorarios';
import {
  calcularKpisOficiales,
  type CcoKpisOficiales,
  type CcoKpisPresupuestoInput,
} from '@/lib/contabilidad/cco/kpisOficiales';
import { limpiarDescuadreCco } from '@/lib/contabilidad/cco/limpiarDescuadreCco';
import { obtenerConfigCco } from '@/lib/contabilidad/cco/proyectoConfig';
import {
  esContratoCerrado,
  parseModalidadContrato,
  type ModalidadContrato,
} from '@/lib/proyectos/modalidadContrato';
import {
  getTelegramAllowedChatIds,
  getTelegramBotToken,
  sendTelegramMessage,
} from '@/lib/telegram/botApi';

export type CcoHallazgoSeveridad = 'alta' | 'media' | 'baja';

export type CcoHallazgo = {
  codigo: string;
  severidad: CcoHallazgoSeveridad;
  titulo: string;
  detalle: string;
  meta?: Record<string, unknown>;
};

export type CcoAuditorContinuoObra = {
  proyecto_id: string;
  obra_label: string;
  ok: boolean;
  hallazgos: CcoHallazgo[];
  resumen: {
    higiene_auditoria: number;
    higiene_duplicados: number;
    higiene_ingresos_gemelos: number;
    devaluacion_a_corregir: boolean;
    contratos_pagados_de_mas: number;
    contratos_con_anticipo: number;
    pagos_huerfanos: number;
    saldo_caja: number | null;
    gastado_usd: number | null;
    gastado_ves: number | null;
    ingresos_usd: number | null;
    modalidad: ModalidadContrato | null;
    presupuesto_usd: number | null;
    pct_consumido: number | null;
  };
  error?: string;
};

export type CcoAuditorContinuoResult = {
  ok: boolean;
  revisadas: number;
  con_hallazgos: number;
  total_hallazgos: number;
  obras: CcoAuditorContinuoObra[];
  notificado: boolean;
  notify_razon: string;
  evento_ids: string[];
};

const UMBRAL_PAGADO_DE_MAS_USD = 1;
const UMBRAL_ANTICIPO_USD = 500;
const UMBRAL_SALDO_CAJA_NEG_USD = -1;

function baseUrlApp(): string {
  const u = (process.env.NEXT_PUBLIC_BASE_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? '')
    .trim()
    .replace(/\/$/, '');
  return u || '';
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtUsd(n: number): string {
  return n.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function fmtBs(n: number): string {
  return n.toLocaleString('es-VE', {
    maximumFractionDigits: 2,
  });
}

export type CcoKpisCajaRapido = Pick<
  CcoKpisOficiales,
  | 'ingresos'
  | 'gastosNetos'
  | 'adminDelegada'
  | 'costoTotal'
  | 'saldoCaja'
  | 'gastadoVes'
  | 'modalidad'
  | 'presupuestoUsd'
  | 'pctConsumido'
>;

function fmtPct(n: number): string {
  const r = Math.round(n * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

/** Línea de gasto para el aviso Telegram. Nunca imprime saldo negativo. */
export function lineaGastadoObraTelegram(resumen: {
  gastado_usd?: number | null;
  gastado_ves?: number | null;
  modalidad?: string | null;
  presupuesto_usd?: number | null;
  pct_consumido?: number | null;
}): string {
  const usd = Number(resumen.gastado_usd);
  const ves = Number(resumen.gastado_ves);
  const usdSafe = Number.isFinite(usd) ? usd : 0;
  const vesSafe = Number.isFinite(ves) ? ves : 0;
  if (esContratoCerrado(resumen.modalidad)) {
    const contrato = Number(resumen.presupuesto_usd);
    if (Number.isFinite(contrato) && contrato > 0) {
      const pct =
        resumen.pct_consumido != null && Number.isFinite(Number(resumen.pct_consumido))
          ? Number(resumen.pct_consumido)
          : (usdSafe / contrato) * 100;
      return `💰 Gastado en la obra: ${fmtUsd(usdSafe)} de ${fmtUsd(contrato)} (${fmtPct(pct)} %)`;
    }
    return `💰 Gastado ${fmtUsd(usdSafe)} (≈ ${fmtBs(vesSafe)} Bs)`;
  }
  return `💰 Gastado en la obra: ${fmtUsd(usdSafe)} (≈ ${fmtBs(vesSafe)} Bs)`;
}

/**
 * Solo alerta si hay ingresos registrados y el saldo cae por debajo del umbral.
 * Sin ingresos no hay hallazgo: el aviso muestra lo gastado, no un saldo negativo.
 */
export function hallazgoGastosVsRecibido(opts: {
  ingresos: number;
  costoTotal: number;
  saldoCaja: number;
}): CcoHallazgo | null {
  if (!(opts.ingresos > 0)) return null;
  if (!(opts.saldoCaja < UMBRAL_SALDO_CAJA_NEG_USD)) return null;
  return {
    codigo: 'gastos_superan_recibido',
    severidad: 'media',
    titulo: 'Gastos superan lo recibido',
    detalle: `Recibido ${fmtUsd(opts.ingresos)} · Gastado ${fmtUsd(opts.costoTotal)}`,
    meta: {
      ingresos_usd: opts.ingresos,
      gastado_usd: opts.costoTotal,
      saldo_caja: opts.saldoCaja,
    },
  };
}

/**
 * Contrato cerrado: media si supera el 100 % del monto; baja desde 85 %.
 * Sin monto de contrato no hay hallazgo (solo se informa lo gastado).
 */
export function hallazgoConsumoContratoCerrado(opts: {
  gastadoUsd: number;
  presupuestoUsd: number | null | undefined;
  pctConsumido?: number | null;
}): CcoHallazgo | null {
  const presupuesto = Number(opts.presupuestoUsd);
  if (!(Number.isFinite(presupuesto) && presupuesto > 0)) return null;
  const pct =
    opts.pctConsumido != null && Number.isFinite(Number(opts.pctConsumido))
      ? Number(opts.pctConsumido)
      : (Number(opts.gastadoUsd) / presupuesto) * 100;
  const gastado = Number(opts.gastadoUsd) || 0;
  const detalle = `Gastado ${fmtUsd(gastado)} de ${fmtUsd(presupuesto)} (${fmtPct(pct)} %)`;
  if (pct > 100) {
    return {
      codigo: 'contrato_sobreconsumido',
      severidad: 'media',
      titulo: 'Gasto supera el monto del contrato',
      detalle,
      meta: { gastado_usd: gastado, presupuesto_usd: presupuesto, pct_consumido: pct },
    };
  }
  if (pct >= 85) {
    return {
      codigo: 'contrato_consumo_alto',
      severidad: 'baja',
      titulo: 'Consumo del contrato ≥ 85 %',
      detalle,
      meta: { gastado_usd: gastado, presupuesto_usd: presupuesto, pct_consumido: pct },
    };
  }
  return null;
}

async function labelObra(
  supabase: SupabaseClient,
  proyectoId: string,
  alias: string | null | undefined,
): Promise<string> {
  if (alias?.trim()) return alias.trim();
  try {
    const { data } = await supabase
      .from('ci_proyectos')
      .select('nombre, codigo_lulo')
      .eq('id', proyectoId)
      .maybeSingle();
    const nombre = String((data as { nombre?: string } | null)?.nombre ?? '').trim();
    const codigo = String((data as { codigo_lulo?: string } | null)?.codigo_lulo ?? '').trim();
    if (nombre) return codigo ? `${codigo} · ${nombre}` : nombre;
  } catch {
    /* ignore */
  }
  return `Obra ${proyectoId.slice(0, 8)}`;
}

async function cargarPresupuestoKpiObra(
  supabase: SupabaseClient,
  proyectoId: string,
): Promise<{ modalidad: ModalidadContrato; presupuesto: CcoKpisPresupuestoInput }> {
  const { data, error } = await supabase
    .from('ci_proyectos')
    .select('modalidad_contrato,obra_precio_venta_usd,monto_aproximado,moneda,obra_presupuesto_ves')
    .eq('id', proyectoId)
    .maybeSingle();
  if (error && /modalidad_contrato|42703|PGRST204|schema cache/i.test(error.message ?? '')) {
    return { modalidad: 'administracion_delegada', presupuesto: {} };
  }
  const row = data as {
    modalidad_contrato?: string | null;
    obra_precio_venta_usd?: number | null;
    monto_aproximado?: number | null;
    moneda?: string | null;
    obra_presupuesto_ves?: number | null;
  } | null;
  const modalidad = parseModalidadContrato(row?.modalidad_contrato);
  let partidas: CcoKpisPresupuestoInput['partidas'] = [];
  if (esContratoCerrado(modalidad)) {
    const { data: part } = await supabase
      .from('ci_presupuesto_partidas')
      .select('monto_total_estimado')
      .eq('proyecto_id', proyectoId)
      .limit(4000);
    partidas = (part ?? []).map((p) => ({
      monto_total_estimado: Number((p as { monto_total_estimado?: number }).monto_total_estimado) || 0,
    }));
  }
  return {
    modalidad,
    presupuesto: {
      partidas,
      montoAproximado: row?.monto_aproximado ?? null,
      moneda: row?.moneda ?? null,
      obraPrecioVentaUsd: row?.obra_precio_venta_usd ?? null,
      obraPresupuestoVes: row?.obra_presupuesto_ves ?? null,
      tasaBcv: 0,
    },
  };
}

async function saldoCajaRapido(
  supabase: SupabaseClient,
  proyectoId: string,
  honorariosPct: number,
  modalidad: ModalidadContrato,
  presupuesto: CcoKpisPresupuestoInput,
): Promise<CcoKpisCajaRapido | null> {
  try {
    const [{ data: ingresos }, { data: gastos }] = await Promise.all([
      supabase
        .from('ci_inyecciones_capital')
        .select('monto_usd')
        .eq('proyecto_id', proyectoId)
        .limit(5000),
      supabase
        .from('contabilidad_compras')
        .select(
          'monto_usd,monto_ves,tasa_bcv_ves_por_usd,tasa_binance,moneda_original,honorarios_usd,admin_pct_override,cco_estado,porcentaje_brecha_real',
        )
        .eq('proyecto_id', proyectoId)
        .limit(8000),
    ]);
    const ingresosUsd = (ingresos ?? []).map((r) =>
      Number((r as { monto_usd?: number | null }).monto_usd) || 0,
    );
    const kpis = calcularKpisOficiales({
      ingresosUsd,
      gastos: (gastos ?? []) as Parameters<typeof calcularKpisOficiales>[0]['gastos'],
      honorariosPctGlobal: honorariosPct,
      modalidad,
      presupuesto,
    });
    return {
      ingresos: kpis.ingresos,
      gastosNetos: kpis.gastosNetos,
      adminDelegada: kpis.adminDelegada,
      costoTotal: kpis.costoTotal,
      saldoCaja: kpis.saldoCaja,
      gastadoVes: kpis.gastadoVes,
      modalidad: kpis.modalidad,
      presupuestoUsd: kpis.presupuestoUsd,
      pctConsumido: kpis.pctConsumido,
    };
  } catch {
    return null;
  }
}

/** Revisa una obra CCO (solo lectura). */
export async function auditarObraCco(
  supabase: SupabaseClient,
  proyectoId: string,
): Promise<CcoAuditorContinuoObra> {
  const hallazgos: CcoHallazgo[] = [];
  const resumen = {
    higiene_auditoria: 0,
    higiene_duplicados: 0,
    higiene_ingresos_gemelos: 0,
    devaluacion_a_corregir: false,
    contratos_pagados_de_mas: 0,
    contratos_con_anticipo: 0,
    pagos_huerfanos: 0,
    saldo_caja: null as number | null,
    gastado_usd: null as number | null,
    gastado_ves: null as number | null,
    ingresos_usd: null as number | null,
    modalidad: null as ModalidadContrato | null,
    presupuesto_usd: null as number | null,
    pct_consumido: null as number | null,
  };

  try {
    const config = await obtenerConfigCco(supabase, proyectoId);
    const obraLabel = await labelObra(supabase, proyectoId, config.obra_alias);

    const higiene = await limpiarDescuadreCco(supabase, {
      proyectoId,
      dryRun: true,
    });
    resumen.higiene_auditoria = higiene.auditoriaEliminada;
    resumen.higiene_duplicados = higiene.duplicadosEliminados;
    resumen.higiene_ingresos_gemelos = higiene.ingresosGemelosEliminados;
    resumen.devaluacion_a_corregir = higiene.devaluacionCorregida;

    if (higiene.auditoriaEliminada > 0) {
      hallazgos.push({
        codigo: 'higiene_auditoria_como_gasto',
        severidad: 'alta',
        titulo: 'Bitácora CCO importada como gasto',
        detalle: `${higiene.auditoriaEliminada} fila(s) parecen auditoría V4 cargada como compra. Use Ajustes → Reparar descuadre.`,
        meta: { count: higiene.auditoriaEliminada },
      });
    }
    if (higiene.duplicadosEliminados > 0) {
      const pares = higiene.gastosGemelos ?? [];
      const lineasPares = pares.slice(0, 8).map((p, i) => {
        const coinciden =
          p.coinciden.length > 0
            ? p.coinciden.join(', ')
            : 'fecha, proveedor, monto, concepto';
        const valores = [
          p.fecha || null,
          p.proveedor || null,
          p.monto_usd != null ? fmtUsd(p.monto_usd) : null,
          p.concepto ? p.concepto.slice(0, 60) : null,
        ]
          .filter(Boolean)
          .join(' · ');
        const agrupado =
          p.esAgrupado
            ? ` [egreso agrupado: quitar ${p.partesEliminar} parte(s) / conservar ${p.partesConservar}]`
            : '';
        return (
          `${i + 1}) Gemelo a quitar: ${p.eliminarResumen}. ` +
          `Par de: ${p.conservarResumen}. ` +
          `Coinciden (${coinciden}): ${valores}.${agrupado}`
        );
      });
      const extra =
        pares.length > 8 ? ` … +${pares.length - 8} par(es) más.` : '';
      const nAgrupados = pares.filter((p) => p.esAgrupado).length;
      hallazgos.push({
        codigo: 'higiene_gastos_duplicados',
        severidad: 'alta',
        titulo: 'Gastos gemelos / duplicados',
        detalle:
          `${higiene.duplicadosEliminados} gasto(s) gemelo(s) detectado(s) ` +
          `(mismo día/proveedor/monto/concepto` +
          (nAgrupados > 0 ? `; ${nAgrupados} como egreso agrupado` : '') +
          `).` +
          (lineasPares.length
            ? ` ${lineasPares.join(' ')}${extra}`
            : ''),
        meta: {
          count: higiene.duplicadosEliminados,
          pares: pares.slice(0, 20),
          agrupados: nAgrupados,
        },
      });
    }
    if (higiene.ingresosGemelosEliminados > 0) {
      hallazgos.push({
        codigo: 'higiene_ingresos_gemelos',
        severidad: 'media',
        titulo: 'Ingresos gemelos',
        detalle: `${higiene.ingresosGemelosEliminados} inyección(es) duplicada(s) (operador/abono).`,
        meta: { count: higiene.ingresosGemelosEliminados },
      });
    }
    if (higiene.devaluacionCorregida) {
      hallazgos.push({
        codigo: 'higiene_devaluacion',
        severidad: 'media',
        titulo: 'Devaluación con signo incorrecto',
        detalle: `Config devaluación ${higiene.devaluacionAntes}% → debería ser ${higiene.devaluacionDespues}% (forma V4).`,
        meta: {
          antes: higiene.devaluacionAntes,
          despues: higiene.devaluacionDespues,
        },
      });
    }
    if (higiene.errores.length) {
      hallazgos.push({
        codigo: 'higiene_errores',
        severidad: 'media',
        titulo: 'Errores al revisar higiene',
        detalle: higiene.errores.slice(0, 3).join(' · '),
      });
    }

    const jer = await cargarJerarquiaContratos(supabase, proyectoId);
    resumen.pagos_huerfanos = jer.huerfanos.length;
    const { filas } = conciliarContratosPorProveedor(jer.porProveedor);

    for (const f of filas) {
      if (f.montoPagadoDeMas >= UMBRAL_PAGADO_DE_MAS_USD) {
        resumen.contratos_pagados_de_mas += 1;
        hallazgos.push({
          codigo: 'contrato_pagado_de_mas',
          severidad: 'alta',
          titulo: `Pagado de más: ${f.proveedor}`,
          detalle: `Pagado ${fmtUsd(f.montoPagado)} vs acordado ${fmtUsd(f.montoAcordado)} (exceso ${fmtUsd(f.montoPagadoDeMas)}).`,
          meta: {
            proveedor: f.proveedor,
            pagado_de_mas: f.montoPagadoDeMas,
          },
        });
      } else if (f.totalAnticipado >= UMBRAL_ANTICIPO_USD) {
        resumen.contratos_con_anticipo += 1;
        hallazgos.push({
          codigo: 'contrato_anticipo_alto',
          severidad: 'media',
          titulo: `Anticipo alto: ${f.proveedor}`,
          detalle: `Anticipado ${fmtUsd(f.totalAnticipado)} (pagado sin ejecutar / por encima del avance).`,
          meta: {
            proveedor: f.proveedor,
            anticipado: f.totalAnticipado,
          },
        });
      }
    }

    if (jer.huerfanos.length > 0) {
      const montoHuerfanos = jer.huerfanos.reduce((a, p) => a + (Number(p.monto_usd) || 0), 0);
      const lista = jer.huerfanos.slice(0, 10).map((p, i) => {
        const fecha = p.fecha || 'sin fecha';
        const desc = (p.descripcion || 'Pago').slice(0, 50);
        const tipo = p.tipo_gasto_cco || 'CONTRATISTA';
        return `${i + 1}) ${fecha} · ${p.proveedor} · ${fmtUsd(p.monto_usd)} · ${desc} · ${tipo} (#${p.id.slice(0, 8)})`;
      });
      const extra =
        jer.huerfanos.length > 10
          ? ` … +${jer.huerfanos.length - 10} más.`
          : '';
      hallazgos.push({
        codigo: 'pagos_contratista_huerfanos',
        severidad: jer.huerfanos.length >= 5 ? 'alta' : 'media',
        titulo: 'Datos huérfanos: pagos CONTRATISTA sin contrato',
        detalle:
          `${jer.huerfanos.length} pago(s) huérfano(s) sin vincular (${fmtUsd(montoHuerfanos)}). ` +
          `Revise la pestaña Contratos. Lista: ${lista.join(' · ')}${extra}`,
        meta: {
          count: jer.huerfanos.length,
          monto_usd: montoHuerfanos,
          pagos: jer.huerfanos.slice(0, 30).map((p) => ({
            id: p.id,
            fecha: p.fecha,
            proveedor: p.proveedor,
            monto_usd: p.monto_usd,
            descripcion: p.descripcion,
            tipo_gasto_cco: p.tipo_gasto_cco,
          })),
        },
      });
    }

    for (const p of jer.porProveedor) {
      for (const c of p.contratos) {
        if (!(Number(c.monto_base_usd) > 0) && !(Number(c.costo_total_usd) > 0)) {
          hallazgos.push({
            codigo: 'contrato_sin_monto',
            severidad: 'baja',
            titulo: 'Contrato sin monto',
            detalle: `${c.proveedor}: «${c.descripcion || c.id.slice(0, 8)}» tiene monto base 0.`,
            meta: { contrato_id: c.id },
          });
        }
      }
    }

    const ctxPresupuesto = await cargarPresupuestoKpiObra(supabase, proyectoId);
    resumen.modalidad = ctxPresupuesto.modalidad;
    const kpisCaja = await saldoCajaRapido(
      supabase,
      proyectoId,
      honorariosAdminPctODefault(config.honorarios_admin_pct),
      ctxPresupuesto.modalidad,
      ctxPresupuesto.presupuesto,
    );
    if (kpisCaja) {
      resumen.saldo_caja = kpisCaja.saldoCaja;
      resumen.gastado_usd = kpisCaja.costoTotal;
      resumen.gastado_ves = kpisCaja.gastadoVes;
      resumen.ingresos_usd = kpisCaja.ingresos;
      resumen.presupuesto_usd = kpisCaja.presupuestoUsd;
      resumen.pct_consumido = kpisCaja.pctConsumido;
      if (esContratoCerrado(ctxPresupuesto.modalidad)) {
        const hallazgoCerrado = hallazgoConsumoContratoCerrado({
          gastadoUsd: kpisCaja.costoTotal,
          presupuestoUsd: kpisCaja.presupuestoUsd,
          pctConsumido: kpisCaja.pctConsumido,
        });
        if (hallazgoCerrado) hallazgos.push(hallazgoCerrado);
      } else {
        const hallazgoCaja = hallazgoGastosVsRecibido(kpisCaja);
        if (hallazgoCaja) hallazgos.push(hallazgoCaja);
      }
    }

    return {
      proyecto_id: proyectoId,
      obra_label: obraLabel,
      ok: true,
      hallazgos,
      resumen,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Error al auditar obra';
    return {
      proyecto_id: proyectoId,
      obra_label: `Obra ${proyectoId.slice(0, 8)}`,
      ok: false,
      hallazgos: [
        {
          codigo: 'error_revision',
          severidad: 'alta',
          titulo: 'No se pudo revisar la obra',
          detalle: msg,
        },
      ],
      resumen,
      error: msg,
    };
  }
}

/**
 * Destino del aviso: bot ERP Casa Inteligente (`TELEGRAM_BOT_TOKEN`).
 * Prioridad: TELEGRAM_CCO_CHAT_ID → canal admin (config/env) → TELEGRAM_CHAT_ID → whitelist única.
 */
export async function resolverChatBotErpCco(
  supabase: SupabaseClient,
): Promise<{ chatId: string | null; fuente: string }> {
  const cco = process.env.TELEGRAM_CCO_CHAT_ID?.trim();
  if (cco) return { chatId: cco, fuente: 'TELEGRAM_CCO_CHAT_ID' };

  try {
    const meta = await cargarAlertasConfig(supabase);
    if (meta.canalAdminEfectivo) {
      return {
        chatId: meta.canalAdminEfectivo,
        fuente: meta.config.telegram.canalAdminId
          ? 'ci_alertas_config.canal_admin_id'
          : 'TELEGRAM_ADMIN_CHANNEL_ID',
      };
    }
  } catch {
    const adminEnv = canalAdminTelegramDesdeEnv();
    if (adminEnv) return { chatId: adminEnv, fuente: 'TELEGRAM_ADMIN_CHANNEL_ID' };
  }

  const chatCeo = process.env.TELEGRAM_CHAT_ID?.trim();
  if (chatCeo) return { chatId: chatCeo, fuente: 'TELEGRAM_CHAT_ID' };

  const allowed = getTelegramAllowedChatIds();
  if (allowed.size === 1) {
    return {
      chatId: Array.from(allowed)[0] ?? null,
      fuente: 'TELEGRAM_ALLOWED_CHAT_IDS',
    };
  }

  return { chatId: null, fuente: 'sin_destino' };
}

export function construirMensajeTelegramAuditorCco(
  result: CcoAuditorContinuoResult,
): string {
  const base = baseUrlApp();
  const botUser = process.env.TELEGRAM_BOT_USERNAME?.trim().replace(/^@/, '') || '';
  const lineas: string[] = [
    `🔎 <b>AUDITOR CCO — Casa Inteligente ERP</b>`,
    botUser ? `<i>Bot @${escapeHtml(botUser)}</i>` : '',
    '',
    `Obras revisadas: <b>${result.revisadas}</b>`,
    `Con hallazgos: <b>${result.con_hallazgos}</b>`,
    `Total hallazgos: <b>${result.total_hallazgos}</b>`,
    '',
  ].filter((l, i, arr) => !(l === '' && arr[i - 1] === ''));

  for (const obra of result.obras.filter((o) => o.hallazgos.length > 0).slice(0, 8)) {
    const link = base
      ? `${base}/contabilidad/cco?proyecto=${encodeURIComponent(obra.proyecto_id)}&nav=auditoria`
      : '';
    lineas.push(`🏗 <b>${escapeHtml(obra.obra_label)}</b>`);
    lineas.push(lineaGastadoObraTelegram(obra.resumen));
    for (const h of obra.hallazgos.slice(0, 6)) {
      const icon = h.severidad === 'alta' ? '🔴' : h.severidad === 'media' ? '🟡' : '⚪';
      // Gemelos / huérfanos: más contexto en Telegram (pares y lista).
      const maxDet =
        h.codigo === 'higiene_gastos_duplicados' ||
        h.codigo === 'pagos_contratista_huerfanos'
          ? 900
          : 180;
      lineas.push(
        `${icon} ${escapeHtml(h.titulo)} — ${escapeHtml(h.detalle.slice(0, maxDet))}`,
      );
    }
    if (obra.hallazgos.length > 6) {
      lineas.push(`… +${obra.hallazgos.length - 6} más`);
    }
    if (link) lineas.push(`🔗 ${escapeHtml(link)}`);
    lineas.push('');
  }

  lineas.push(
    `<i>Revisión automática CCO (tablas + contratos). Aviso del bot ERP solo si hay hallazgos.</i>`,
  );
  return lineas.join('\n');
}

async function notificarBotErpCco(
  supabase: SupabaseClient,
  result: CcoAuditorContinuoResult,
): Promise<{ ok: boolean; razon: string; chatId?: string }> {
  if (!getTelegramBotToken()) {
    return {
      ok: false,
      razon: 'TELEGRAM_BOT_TOKEN no configurado (bot Casa Inteligente ERP)',
    };
  }

  const dest = await resolverChatBotErpCco(supabase);
  if (!dest.chatId) {
    return {
      ok: false,
      razon:
        'Sin chat destino: configure TELEGRAM_CCO_CHAT_ID, TELEGRAM_ADMIN_CHANNEL_ID o TELEGRAM_CHAT_ID',
    };
  }

  const text = construirMensajeTelegramAuditorCco(result);
  try {
    await sendTelegramMessage(dest.chatId, text, {
      parse_mode: 'HTML',
      skipLogEspejo: false,
      contextoLogEspejo: 'Auditor CCO continuo',
      rolDestinatario: 'Admin / CCO',
      accionLogDestinatario: 'solo_notificacion',
    });
    return {
      ok: true,
      razon: `erp_bot_ok:${dest.fuente}`,
      chatId: dest.chatId,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'error_telegram';
    return {
      ok: false,
      razon: `erp_bot_error:${dest.fuente}: ${msg.slice(0, 200)}`,
      chatId: dest.chatId,
    };
  }
}

async function persistirEventos(
  supabase: SupabaseClient,
  obras: CcoAuditorContinuoObra[],
  actor: string,
): Promise<string[]> {
  const ids: string[] = [];
  const ahora = new Date().toISOString();

  for (const obra of obras) {
    const severidadMax = obra.hallazgos.some((h) => h.severidad === 'alta')
      ? 'alta'
      : obra.hallazgos.some((h) => h.severidad === 'media')
        ? 'media'
        : obra.hallazgos.length
          ? 'baja'
          : 'ok';

    const detalle =
      obra.hallazgos.length === 0
        ? 'Revisión OK · sin hallazgos'
        : `${obra.hallazgos.length} hallazgo(s) · severidad máx. ${severidadMax}`;

    const { data, error } = await supabase
      .from('cco_auditoria_eventos')
      .insert({
        proyecto_id: obra.proyecto_id,
        fecha: ahora,
        accion: 'AUDITOR CONTINUO',
        detalle,
        actor,
        metadata: {
          severidad_max: severidadMax,
          hallazgos: obra.hallazgos,
          resumen: obra.resumen,
          ok: obra.ok,
          error: obra.error ?? null,
        },
      })
      .select('id')
      .maybeSingle();

    if (!error && data?.id) ids.push(String(data.id));
  }

  return ids;
}

export type EjecutarAuditorContinuoOpts = {
  /** Si se indica, solo esa obra; si no, todas con cco_proyecto_config. */
  proyectoId?: string | null;
  /** Persistir en cco_auditoria_eventos (default true). */
  persistir?: boolean;
  /** Enviar Telegram si hay hallazgos (default true). */
  notificar?: boolean;
  actor?: string;
};

/** Ejecuta el auditor continuo (una obra o todas). */
export async function ejecutarAuditorContinuoCco(
  supabase: SupabaseClient,
  opts: EjecutarAuditorContinuoOpts = {},
): Promise<CcoAuditorContinuoResult> {
  const actor = opts.actor?.trim() || 'auditor_continuo';
  const persistir = opts.persistir !== false;
  const notificar = opts.notificar !== false;

  let proyectoIds: string[] = [];
  if (opts.proyectoId?.trim()) {
    proyectoIds = [opts.proyectoId.trim()];
  } else {
    const { data, error } = await supabase
      .from('cco_proyecto_config')
      .select('proyecto_id')
      .limit(500);
    if (error) throw error;
    const ids = new Set(
      (data ?? []).map((r) => String((r as { proyecto_id: string }).proyecto_id)),
    );
    // Obras con modalidad asignada (p. ej. contrato cerrado) aunque no tengan
    // fila en cco_proyecto_config. No se recorren todas las obras del CRM.
    const { data: conModalidad, error: modErr } = await supabase
      .from('ci_proyectos')
      .select('id')
      .not('modalidad_contrato', 'is', null)
      .limit(500);
    if (!modErr) {
      for (const r of conModalidad ?? []) {
        const id = String((r as { id: string }).id);
        if (id) ids.add(id);
      }
    }
    proyectoIds = Array.from(ids);
  }

  const obras: CcoAuditorContinuoObra[] = [];
  for (const id of proyectoIds) {
    obras.push(await auditarObraCco(supabase, id));
  }

  const conHallazgos = obras.filter((o) => o.hallazgos.length > 0);
  const totalHallazgos = obras.reduce((a, o) => a + o.hallazgos.length, 0);

  let eventoIds: string[] = [];
  if (persistir && obras.length) {
    eventoIds = await persistirEventos(supabase, obras, actor);
  }

  const result: CcoAuditorContinuoResult = {
    ok: true,
    revisadas: obras.length,
    con_hallazgos: conHallazgos.length,
    total_hallazgos: totalHallazgos,
    obras,
    notificado: false,
    notify_razon: 'sin_hallazgos',
    evento_ids: eventoIds,
  };

  if (!notificar) {
    result.notify_razon = 'notificar_desactivado';
    return result;
  }

  if (totalHallazgos === 0) {
    result.notify_razon = 'sin_hallazgos';
    return result;
  }

  const tg = await notificarBotErpCco(supabase, result);
  if (tg.ok) {
    result.notificado = true;
    result.notify_razon = tg.razon;
  } else {
    result.notify_razon = tg.razon;
  }

  return result;
}
