import { NextResponse } from 'next/server';
import { esUuid } from '@/lib/almacen/documentoRecepcionCampo';
import { requireAlgunPermisoWeb } from '@/lib/auth/requirePermisoRoute';
import {
  MAX_LOTE_REPROCESO_RECEPCIONES,
  reprocesarRecepcionesSinCompra,
} from '@/lib/contabilidad/reprocesarRecepcionesSinCompra';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';

export const dynamic = 'force-dynamic';

const PERMISOS = ['almacen.ingreso', 'compra.registrar'] as const;

type Body = {
  recepcion_ids?: unknown;
  todas?: unknown;
  proyecto_id?: unknown;
};

/**
 * POST — Reprocesa en lote el sync contable.
 * Itera y llama a la misma función interna que POST /api/almacen/recepcion/[id]/reintentar-contabilidad.
 */
export async function POST(req: Request) {
  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }

  const proyectoId = String(body.proyecto_id ?? '').trim();
  if (proyectoId && !esUuid(proyectoId)) {
    return NextResponse.json({ error: 'proyecto_id inválido.' }, { status: 400 });
  }

  const acceso = await requireAlgunPermisoWeb(PERMISOS, { proyectoId: proyectoId || null });
  if (!acceso.ok) return acceso.response;

  const todas = body.todas === true;
  const recepcionIds = Array.isArray(body.recepcion_ids)
    ? body.recepcion_ids.map((id) => String(id ?? '').trim()).filter(Boolean)
    : [];

  if (!todas && recepcionIds.length === 0) {
    return NextResponse.json(
      { error: 'Indique recepcion_ids o todas: true.' },
      { status: 400 },
    );
  }

  if (!todas && recepcionIds.some((id) => !esUuid(id))) {
    return NextResponse.json({ error: 'Hay IDs de recepción inválidos.' }, { status: 400 });
  }

  if (!todas && recepcionIds.length > MAX_LOTE_REPROCESO_RECEPCIONES) {
    return NextResponse.json(
      {
        error: `El lote no puede superar ${MAX_LOTE_REPROCESO_RECEPCIONES} recepciones.`,
      },
      { status: 400 },
    );
  }

  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;

  try {
    const { resultados } = await reprocesarRecepcionesSinCompra(admin.client, {
      recepcionIds: todas ? undefined : recepcionIds,
      todas,
      proyectoId: proyectoId || null,
    });

    const resumen = {
      total: resultados.length,
      creadas: resultados.filter((r) => r.estado === 'creada').length,
      ya_tenian_compra: resultados.filter((r) => r.estado === 'ya_tenia_compra').length,
      errores: resultados.filter((r) => r.estado === 'error').length,
    };

    return NextResponse.json({ ok: true, resumen, resultados });
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Error al reprocesar recepciones';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
