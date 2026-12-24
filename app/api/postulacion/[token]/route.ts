import { NextResponse } from 'next/server';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { CARGOS_POSTULACION, cargoPostulacionPorCodigo } from '@/lib/rrhh/postulaciones/cargosPostulacion';
import { preguntaPublica } from '@/lib/rrhh/postulaciones/postulacionesLogica';
import { buscarEnlace, esErrorMigracion435, preguntasActivas } from '@/lib/rrhh/postulaciones/postulacionesServer';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * GET /api/postulacion/[token]            → datos del enlace y catálogo de cargos
 * GET /api/postulacion/[token]?cargo=5.1  → además, las preguntas del test de ese cargo (sin respuestas)
 * Público: solo funciona con un token de enlace activo. No devuelve datos de otras personas.
 */
export async function GET(req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const db = admin.client;

  const { enlace, error } = await buscarEnlace(db, token);
  if (error) {
    return NextResponse.json(
      { error: esErrorMigracion435(error) ? 'El formulario aún no está disponible.' : 'No se pudo abrir el enlace.' },
      { status: 503 },
    );
  }
  if (!enlace) return NextResponse.json({ error: 'Este enlace no es válido.' }, { status: 404 });
  if (!enlace.activo) return NextResponse.json({ error: 'Este enlace ya no está activo. Pide uno nuevo a Recursos Humanos.' }, { status: 410 });

  const fijo = enlace.tipo === 'cargo' ? cargoPostulacionPorCodigo(enlace.cargo_codigo) : null;
  const q = new URL(req.url).searchParams;
  const pedido = fijo ?? cargoPostulacionPorCodigo(q.get('cargo'));

  let preguntas: ReturnType<typeof preguntaPublica>[] | undefined;
  if (pedido) {
    try {
      preguntas = (await preguntasActivas(db, pedido.familia)).map(preguntaPublica);
    } catch {
      return NextResponse.json({ error: 'No se pudo cargar el test.' }, { status: 500 });
    }
  }

  return NextResponse.json(
    {
      ok: true,
      enlace: { tipo: enlace.tipo, etiqueta: enlace.etiqueta },
      cargo_fijo: fijo ? { codigo: fijo.codigo, nombre: fijo.nombre, grupo: fijo.grupo } : null,
      cargos: fijo
        ? []
        : CARGOS_POSTULACION.map((c) => ({ codigo: c.codigo, nombre: c.nombre, grupo: c.grupo, nivel: c.nivel })),
      cargo: pedido ? { codigo: pedido.codigo, nombre: pedido.nombre } : null,
      preguntas,
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
