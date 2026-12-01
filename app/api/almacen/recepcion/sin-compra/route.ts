import { NextResponse } from 'next/server';
import { esUuid } from '@/lib/almacen/documentoRecepcionCampo';
import { requireAlgunPermisoWeb } from '@/lib/auth/requirePermisoRoute';
import { listarRecepcionesSinCompra } from '@/lib/contabilidad/reprocesarRecepcionesSinCompra';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';

export const dynamic = 'force-dynamic';

const PERMISOS = ['almacen.ingreso', 'compra.registrar'] as const;

/** GET — Recepciones con sync contable pendiente o sin compra enlazada (sin préstamos). */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const proyectoId = url.searchParams.get('proyecto_id')?.trim() || '';

  if (proyectoId && !esUuid(proyectoId)) {
    return NextResponse.json({ error: 'proyecto_id inválido.' }, { status: 400 });
  }

  const acceso = await requireAlgunPermisoWeb(PERMISOS, { proyectoId: proyectoId || null });
  if (!acceso.ok) return acceso.response;

  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;

  try {
    const recepciones = await listarRecepcionesSinCompra(admin.client, {
      proyectoId: proyectoId || null,
    });
    return NextResponse.json({ recepciones });
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Error al listar recepciones';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
