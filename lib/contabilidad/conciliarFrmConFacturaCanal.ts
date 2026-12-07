import type { SupabaseClient } from '@supabase/supabase-js';
import type { ExtractedCanalHeader } from '@/lib/contabilidad/extractedCanal';
import { obtenerTasaBcvVesPorUsd } from '@/lib/finanzas/bcvTasaPorFecha';
import { enriquecerLineasConMaterial } from '@/lib/almacen/resolverMaterialIdPorSku';
import { esNotaEntregaCanal } from '@/lib/compras/notaEntregaCanal';
import {
  esNumeroFacturaVacio,
  generarNumeroPropioSinNumero,
} from '@/lib/contabilidad/numeroFacturaSinNumero';

export type ResultadoConciliacionFrm = {
  compraId: string;
  purchaseInvoiceId: string;
  recepcionCampoId: string;
  yaExistia: boolean;
  actualizoProvisional?: boolean;
  /** Líneas de la factura que no se pudieron vincular a un material del catálogo. */
  lineasSinMaterial: string[];
  /** Avisos legibles para el usuario (la conciliación igual se completó). */
  advertencias: string[];
};

type RpcConciliacionFrm = {
  success?: boolean;
  error?: string;
  message?: string;
  compra_id?: string;
  purchase_invoice_id?: string;
  recepcion_campo_id?: string;
  ya_existia?: boolean;
  actualizo_provisional?: boolean;
  lineas_sin_material?: string[];
  advertencias?: string[];
};

type ItemExtracted = NonNullable<ExtractedCanalHeader['items']>[number];

/**
 * Sugiere material_id por línea con el mismo resolver de «Cargar compra» (SKU, nombre exacto,
 * coincidencia aproximada), sin crear materiales. La RPC valida cada sugerencia (debe existir y
 * ser de la entidad) y, si no hay, prueba alias y las líneas de la propia nota.
 * Falla suave: si algo sale mal, se concilia sin sugerencias.
 */
export async function sugerirMaterialesLineasConciliacion(
  supabase: SupabaseClient,
  extracted: ExtractedCanalHeader,
  opts: { proyectoId?: string | null; entidadId?: string | null },
): Promise<ExtractedCanalHeader> {
  const items = extracted.items ?? [];
  const idx: number[] = [];
  const lineas = items
    .map((it, i) => ({ it, i }))
    .filter(({ it }) => String(it.description ?? '').trim() && !String(it.material_id ?? '').trim())
    .map(({ it, i }) => {
      idx.push(i);
      return {
        descripcion: String(it.description ?? '').trim(),
        item_code: String(it.item_code ?? '').trim() || null,
        unidad: String(it.unit ?? 'UND').trim() || 'UND',
        cantidad: Number(it.quantity) > 0 ? Number(it.quantity) : 1,
        precio_unitario: Number(it.unit_price) >= 0 ? Number(it.unit_price) : 0,
      };
    });
  if (!lineas.length) return extracted;
  try {
    const { lineas: enr } = await enriquecerLineasConMaterial(supabase, lineas, {
      proyectoId: opts.proyectoId ?? undefined,
      entidadId: opts.entidadId ?? null,
    });
    const nuevos: ItemExtracted[] = items.map((it) => ({ ...it }));
    enr.forEach((l, k) => {
      const mat = l.material_id?.trim();
      if (mat) nuevos[idx[k]] = { ...nuevos[idx[k]], material_id: mat };
    });
    return { ...extracted, items: nuevos };
  } catch (e) {
    console.warn('[conciliarFrm] sugerencias de material:', e instanceof Error ? e.message : e);
    return extracted;
  }
}

/**
 * Amarra factura fiscal (canal) a un ingreso FRM ya en stock vía RPC atómica.
 * Si el FRM ya tiene compra provisional, actualiza montos sin duplicar inventario.
 */
export async function conciliarFrmConFacturaCanal(
  supabase: SupabaseClient,
  params: {
    facturaCanalPendienteId: string;
    recepcionCampoId: string;
    extractedOverride?: ExtractedCanalHeader;
    compraProvisionalId?: string;
    nroFacturaFiscal?: string;
    montoUsd?: number | null;
    montoVes?: number | null;
  },
): Promise<ResultadoConciliacionFrm> {
  const pendingId = params.facturaCanalPendienteId.trim();
  const recepcionId = params.recepcionCampoId.trim();
  if (!pendingId || !recepcionId) {
    throw new Error('Factura y recepción de campo son obligatorias.');
  }

  const fecha = new Date().toISOString().slice(0, 10);
  const bcv = await obtenerTasaBcvVesPorUsd(fecha, { supabase });

  let extractedOverride = params.extractedOverride ?? null;
  {
    const [{ data: pen }, { data: rec }] = await Promise.all([
      extractedOverride
        ? Promise.resolve({ data: null })
        : supabase
            .from('ci_facturas_canal_pendientes')
            .select('extracted,entidad_id')
            .eq('id', pendingId)
            .maybeSingle(),
      supabase.from('ci_recepciones_campo').select('proyecto_id').eq('id', recepcionId).maybeSingle(),
    ]);
    const base =
      extractedOverride ??
      ((pen as { extracted?: ExtractedCanalHeader | null } | null)?.extracted ?? null);
    if (base) {
      extractedOverride = await sugerirMaterialesLineasConciliacion(supabase, base, {
        proyectoId: (rec as { proyecto_id?: string | null } | null)?.proyecto_id ?? null,
        entidadId: (pen as { entidad_id?: string | null } | null)?.entidad_id ?? null,
      });
    }
  }

  // Documento sin número (nota, «S/N»): la RPC guardaría «S/N» en compras_facturas y chocaría
  // con otra «S/N» del proveedor. Se manda el número propio (NE-<fecha>-<id de la cola>).
  if (
    extractedOverride &&
    !params.nroFacturaFiscal?.trim() &&
    esNumeroFacturaVacio(extractedOverride.invoice_number)
  ) {
    extractedOverride = {
      ...extractedOverride,
      invoice_number: generarNumeroPropioSinNumero({
        fecha: extractedOverride.date ?? null,
        semilla: pendingId,
        tipo: esNotaEntregaCanal(extractedOverride as Record<string, unknown>)
          ? 'nota_entrega'
          : 'documento',
      }),
    };
  }

  const { data, error } = await supabase.rpc('ci_conciliar_frm_con_factura_canal', {
    p_recepcion_campo_id: recepcionId,
    p_factura_canal_id: pendingId,
    p_extracted_override: extractedOverride,
    p_nro_factura_fiscal: params.nroFacturaFiscal?.trim() || null,
    p_monto_usd: params.montoUsd ?? null,
    p_monto_ves: params.montoVes ?? null,
    p_compra_provisional_id: params.compraProvisionalId?.trim() || null,
    p_tasa_bcv: bcv.tasa_bcv_ves_por_usd,
  });

  if (error) {
    throw new Error(error.message);
  }

  const row = (data ?? {}) as RpcConciliacionFrm;
  if (!row.success) {
    throw new Error(row.error?.trim() || 'Error en conciliación FRM.');
  }

  const compraId = String(row.compra_id ?? '').trim();
  const purchaseInvoiceId = String(row.purchase_invoice_id ?? '').trim();
  if (!compraId || !purchaseInvoiceId) {
    throw new Error('La conciliación no devolvió IDs de compra válidos.');
  }

  return {
    compraId,
    purchaseInvoiceId,
    recepcionCampoId: String(row.recepcion_campo_id ?? recepcionId),
    yaExistia: Boolean(row.ya_existia),
    actualizoProvisional: Boolean(row.actualizo_provisional),
    lineasSinMaterial: Array.isArray(row.lineas_sin_material) ? row.lineas_sin_material.map(String) : [],
    advertencias: Array.isArray(row.advertencias) ? row.advertencias.map(String) : [],
  };
}
