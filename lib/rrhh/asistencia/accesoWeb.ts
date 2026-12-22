import { NextResponse } from 'next/server';
import {
  requireAlgunPermisoWeb,
  type RequirePermisoFail,
  type RequirePermisoOk,
} from '@/lib/auth/requirePermisoRoute';
import type { Permiso } from '@/lib/auth/permisosCatalogo';

/** Igual que requireAlgunPermisoWeb, pero 503 JSON si falta Supabase (env local). */
export async function requireAlgunPermisoWebO503(
  permisos: readonly Permiso[],
  ctx?: { proyectoId?: string | null; entidadId?: string | null },
): Promise<RequirePermisoOk | RequirePermisoFail> {
  try {
    return await requireAlgunPermisoWeb(permisos, ctx);
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Supabase no configurado';
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: msg,
          code: 'SUPABASE_ADMIN_CONFIG',
          hint: 'Configure NEXT_PUBLIC_SUPABASE_URL y la clave service_role en el servidor.',
        },
        { status: 503 },
      ),
    };
  }
}
