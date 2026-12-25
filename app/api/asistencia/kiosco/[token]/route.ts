import { NextResponse } from 'next/server';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import {
  cargarConfigObra,
  fotoReferenciaFicha,
  kioscoPorToken,
  respuestaErrorDb,
  trabajadoresDelSitio,
} from '@/lib/rrhh/asistenciaFacial/server';

export const dynamic = 'force-dynamic';

/** Datos del kiosco: obra, trabajadores con rostro registrado (embeddings) y configuración. */
export async function GET(_req: Request, { params }: { params: { token: string } }) {
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const db = (admin.client as any);
  const kiosco = await kioscoPorToken(db, params.token);
  if (!kiosco) return NextResponse.json({ error: 'Kiosco no válido o desactivado' }, { status: 404 });

  const trabajadores = await trabajadoresDelSitio(db, kiosco.proyecto_id);
  const ids = trabajadores.map((t) => t.id);
  let rostros: Array<{ empleado_id: string; embedding: number[]; modelo: string }> = [];
  if (ids.length) {
    const r = await db
      .from('rrhh_asistencia_rostros')
      .select('empleado_id,embedding,modelo')
      .in('empleado_id', ids)
      .eq('activo', true)
      .eq('consentimiento', true);
    if (r.error) return respuestaErrorDb(r.error);
    rostros = (r.data ?? []) as typeof rostros;
  }
  const pins = ids.length
    ? await db.from('rrhh_asistencia_pin').select('empleado_id').in('empleado_id', ids)
    : { data: [] as Array<{ empleado_id: string }> };
  const conPin = new Set(((pins.data ?? []) as Array<{ empleado_id: string }>).map((p) => p.empleado_id));
  const porEmp = new Map(rostros.map((r) => [r.empleado_id, r]));

  const { data: pr } = await db.from('ci_proyectos').select('nombre,nombre_proyecto').eq('id', kiosco.proyecto_id).maybeSingle();
  const p = pr as { nombre?: string | null; nombre_proyecto?: string | null } | null;
  let obraNombre = p?.nombre || p?.nombre_proyecto || 'Obra';
  if (kiosco.obra_id) {
    const { data: ob } = await db.from('obras').select('nombre,nombre_obra').eq('id', kiosco.obra_id).maybeSingle();
    const o = ob as { nombre?: string | null; nombre_obra?: string | null } | null;
    obraNombre = o?.nombre || o?.nombre_obra || obraNombre;
  }
  const config = await cargarConfigObra(db, kiosco.proyecto_id);
  void fotoReferenciaFicha;

  return NextResponse.json(
    {
      kiosco: { id: kiosco.id, nombre: kiosco.nombre },
      obra: { proyecto_id: kiosco.proyecto_id, obra_id: kiosco.obra_id, nombre: obraNombre },
      config: {
        umbral: config.umbralSimilitud,
        margen: config.margenSimilitud,
        exigir_vivacidad: config.exigirVivacidad,
      },
      trabajadores: trabajadores.map((t) => ({
        id: t.id,
        nombre: t.nombre,
        cedula: t.cedula,
        tiene_pin: conPin.has(t.id),
        embedding: porEmp.get(t.id)?.embedding ?? null,
      })),
      generado_at: new Date().toISOString(),
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
