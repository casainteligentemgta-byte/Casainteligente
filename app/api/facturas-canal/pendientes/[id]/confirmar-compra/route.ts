import { NextResponse } from 'next/server';
import { parseClasificacionGastoEntidad } from '@/lib/contabilidad/clasificacionGastoEntidad';
import type { ExtractedCanalHeader } from '@/lib/contabilidad/extractedCanal';
import { confirmarCompraDesdeCanal } from '@/lib/contabilidad/confirmarCompraDesdeCanal';
import { buscarPropietarioObra, textoAvisoPropietario } from '@/lib/telegram/propietarioAvisoTelegram';
import { encolarIngresoAlmacenFallback } from '@/lib/contabilidad/encolarIngresoAlmacenFallback';
import { ingresoAlmacenDesdePendienteCanal } from '@/lib/contabilidad/ingresoAlmacenDesdePendienteCanal';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import {
  buscarFrmPendientesParaFactura,
  filtrarFrmNoDescartadas,
  mensajeFrmPendientes,
} from '@/lib/almacen/frmPendientesFactura';

import { requireAlgunPermisoWeb } from '@/lib/auth/requirePermisoRoute';
export const dynamic = 'force-dynamic';

type RouteCtx = { params: { id: string } | Promise<{ id: string }> };

async function resolveParams(
  params: { id: string } | Promise<{ id: string }>,
): Promise<{ id?: string }> {
  return params instanceof Promise ? params : Promise.resolve(params);
}

function idFromParams(params: { id?: string }): string | null {
  const id = params.id?.trim();
  return id && id !== 'undefined' ? id : null;
}

export async function POST(req: Request, ctx: RouteCtx) {
  const acceso = await requireAlgunPermisoWeb(['compra.registrar', 'compra.confirmar']);
  if (!acceso.ok) return acceso.response;

  let pendingId: string | null = null;
  try {
    const id = idFromParams(await resolveParams(ctx.params));
    pendingId = id;
    if (!id) {
      return NextResponse.json({ error: 'ID de factura inválido' }, { status: 400 });
    }

    const body = (await req.json()) as {
      proyecto_id?: string;
      ubicacion_destino_id?: string;
      entidad_id?: string;
      imputacion_entidad?: boolean;
      clasificacion_gasto_entidad?: string | null;
      extracted?: ExtractedCanalHeader;
      /** Confirmación explícita de que la obra es la correcta aunque el propietario no coincida. */
      confirmar_propietario?: boolean;
      /** Si true, intenta ingreso directo (fast-track vía cuarentena). Por defecto false. */
      ingreso_almacen_automatico?: boolean;
    };

    const gastoEntidad = body.imputacion_entidad === true;
    const proyectoId = String(body.proyecto_id ?? '').trim();
    const ubicacionDestinoId = String(body.ubicacion_destino_id ?? '').trim();
    const entidadId = String(body.entidad_id ?? '').trim();

    if (!gastoEntidad && !proyectoId) {
      return NextResponse.json({ error: 'Seleccione un proyecto.' }, { status: 400 });
    }
    if (gastoEntidad && !entidadId && !proyectoId) {
      return NextResponse.json({ error: 'Seleccione la entidad que absorbe el gasto.' }, { status: 400 });
    }
    if (!gastoEntidad && !ubicacionDestinoId) {
      return NextResponse.json({ error: 'Seleccione el almacén de ingreso.' }, { status: 400 });
    }

    const admin = supabaseAdminForRoute();
    if (!admin.ok) return admin.response;

    // Misma regla que la alerta naranja de la pantalla: si hay nota/emergencia del proveedor
    // sin conciliar en la obra (y no se marcó «No corresponde»), no se carga la compra.
    if (!gastoEntidad && proyectoId) {
      const bloqueo = await bloqueoPorFrmPendiente(admin.client, id, proyectoId, body.extracted);
      if (bloqueo) {
        return NextResponse.json(
          { codigo: 'frm_pendiente', error: bloqueo.mensaje, recepciones: bloqueo.ids },
          { status: 409 },
        );
      }
    }

    if (!gastoEntidad && proyectoId && body.confirmar_propietario !== true) {
      const { data: penRaw } = await admin.client
        .from('ci_facturas_canal_pendientes')
        .select('extracted')
        .eq('id', id)
        .maybeSingle();
      const pen = penRaw as { extracted?: unknown } | null;
      const ext = (body.extracted ?? pen?.extracted ?? {}) as Record<string, unknown>;
      const propietario = await buscarPropietarioObra(admin.client, proyectoId);
      const aviso = propietario ? textoAvisoPropietario(ext, propietario) : null;
      if (aviso) {
        return NextResponse.json(
          { codigo: 'propietario_no_coincide', error: aviso.replace(/<[^>]+>/g, '') },
          { status: 409 },
        );
      }
    }

    const result = await confirmarCompraDesdeCanal(admin.client, {
      pendingId: id,
      proyectoId,
      ubicacionDestinoId,
      entidadId: entidadId || undefined,
      imputacionEntidad: gastoEntidad,
      extractedOverride: body.extracted,
      clasificacionGastoEntidad: gastoEntidad
        ? parseClasificacionGastoEntidad(body.clasificacion_gasto_entidad)
        : null,
    });

    const ingresoAutomatico = !gastoEntidad && body.ingreso_almacen_automatico === true;
    let ingresoAlmacen: Awaited<ReturnType<typeof ingresoAlmacenDesdePendienteCanal>> | null =
      null;

    if (ingresoAutomatico) {
      try {
        ingresoAlmacen = await ingresoAlmacenDesdePendienteCanal(admin.client, id, {
          purchaseInvoiceId: result.purchaseInvoiceId,
        });
        if (ingresoAlmacen && !ingresoAlmacen.success) {
          await encolarIngresoAlmacenFallback(
            admin.client,
            id,
            ingresoAlmacen.error ?? 'Ingreso a almacén no completado',
          );
        }
      } catch (ingresoErr: unknown) {
        const msg =
          ingresoErr instanceof Error ? ingresoErr.message : 'Error al registrar ingreso a almacén';
        ingresoAlmacen = { success: false, error: msg };
        await encolarIngresoAlmacenFallback(admin.client, id, msg);
      }
    }

    if (ingresoAlmacen && !ingresoAlmacen.success) {
      const { esErrorValidacionSinAvisoCargador } = await import(
        '@/lib/telegram/avisoErrorCargaFactura'
      );
      if (!esErrorValidacionSinAvisoCargador(ingresoAlmacen.error)) {
        avisarErrorCargaFacturaCanalAsyncSafe(id, ingresoAlmacen.error);
      }
    }

    return NextResponse.json({
      success: true,
      compraId: result.compraId,
      purchaseInvoiceId: result.purchaseInvoiceId,
      yaExistia: result.yaExistia,
      cuarentena: result.cuarentena ?? null,
      ingresoAlmacen,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Error al registrar compra';
    const { esErrorValidacionSinAvisoCargador } = await import(
      '@/lib/telegram/avisoErrorCargaFactura'
    );
    if (!esErrorValidacionSinAvisoCargador(err)) {
      avisarErrorCargaFacturaCanalAsyncSafe(pendingId, err);
    }
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

async function bloqueoPorFrmPendiente(
  supabase: Parameters<typeof buscarFrmPendientesParaFactura>[0],
  pendingId: string,
  proyectoId: string,
  extractedBody: ExtractedCanalHeader | undefined,
): Promise<{ mensaje: string; ids: string[] } | null> {
  const { data: penRaw } = await supabase
    .from('ci_facturas_canal_pendientes')
    .select('estado,purchase_invoice_id,extracted')
    .eq('id', pendingId)
    .maybeSingle();
  const pen = penRaw as {
    estado?: string | null;
    purchase_invoice_id?: string | null;
    extracted?: ExtractedCanalHeader | null;
  } | null;
  // Ya registrada (reintento / ingreso pendiente): no se vuelve a bloquear.
  if (pen?.estado === 'confirmado' || pen?.purchase_invoice_id) return null;

  const extracted = (extractedBody ?? pen?.extracted ?? {}) as ExtractedCanalHeader;
  const descartadasGuardadas = pen?.extracted?.frm_descartadas ?? [];
  const extractedConDescartes: ExtractedCanalHeader = {
    ...extracted,
    frm_descartadas: [...(extracted.frm_descartadas ?? []), ...descartadasGuardadas],
  };
  try {
    const pendientes = await buscarFrmPendientesParaFactura(supabase, {
      proyectoId,
      proveedorRif: extracted.supplier_rif ?? '',
      proveedorNombre: extracted.supplier_name ?? '',
    });
    const vigentes = filtrarFrmNoDescartadas(pendientes, extractedConDescartes);
    if (!vigentes.length) return null;
    return { mensaje: mensajeFrmPendientes(vigentes), ids: vigentes.map((r) => r.id) };
  } catch (e) {
    // Igual que la pantalla: si la búsqueda falla, no bloquea.
    console.warn('[confirmar-compra] frm pendientes:', e instanceof Error ? e.message : e);
    return null;
  }
}

function avisarErrorCargaFacturaCanalAsyncSafe(id: string | null, err: unknown): void {
  if (!id) return;
  void import('@/lib/telegram/avisoErrorCargaFactura').then(({ avisarErrorCargaFacturaCanal }) => {
    void avisarErrorCargaFacturaCanal({
      pendingId: id,
      errorOriginal: err,
      tipo: 'general',
    });
  });
}
