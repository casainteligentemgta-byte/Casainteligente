import { NextResponse } from 'next/server';
import { requireAlgunPermisoWeb } from '@/lib/auth/requirePermisoRoute';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import {
  rechazarPendienteComoDuplicado,
  RechazoDuplicadoError,
} from '@/lib/canal/rechazarDuplicadoCanal';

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

/**
 * Rechaza un duplicado de la cola del canal: estado `rechazado` + motivo, sin compra ni stock.
 * Idempotente si ya estaba rechazada. Permisos: compra.registrar o compra.confirmar.
 */
export async function POST(req: Request, ctx: RouteCtx) {
  const acceso = await requireAlgunPermisoWeb(['compra.registrar', 'compra.confirmar']);
  if (!acceso.ok) return acceso.response;

  try {
    const id = idFromParams(await resolveParams(ctx.params));
    if (!id) {
      return NextResponse.json({ error: 'ID de factura inválido' }, { status: 400 });
    }

    let body: {
      motivo?: string | null;
      avisar_comprador?: boolean;
    } = {};
    try {
      const raw = await req.json();
      if (raw && typeof raw === 'object') body = raw as typeof body;
    } catch {
      body = {};
    }

    const admin = supabaseAdminForRoute();
    if (!admin.ok) return admin.response;

    const resultado = await rechazarPendienteComoDuplicado(admin.client, id, {
      motivo: body.motivo,
      avisarComprador: body.avisar_comprador === true,
      actor: acceso.actor.email ?? acceso.actor.nombre ?? acceso.userId,
    });

    return NextResponse.json({
      success: true,
      yaExistia: resultado.yaExistia,
      pendiente: resultado.pendiente,
      ...(resultado.avisoRechazo ? { aviso_rechazo: resultado.avisoRechazo } : {}),
    });
  } catch (err: unknown) {
    if (err instanceof RechazoDuplicadoError) {
      return NextResponse.json(
        { error: err.message, codigo: err.codigo },
        { status: err.httpStatus },
      );
    }
    const message = err instanceof Error ? err.message : 'No se pudo rechazar el duplicado';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
