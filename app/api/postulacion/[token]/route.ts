import { NextResponse } from 'next/server';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { CARGOS_POSTULACION, cargoPostulacionPorCodigo } from '@/lib/rrhh/postulaciones/cargosPostulacion';
import { preguntaPublica } from '@/lib/rrhh/postulaciones/postulacionesLogica';
import {
  buscarEnlace,
  enlaceVencido,
  esErrorMigracion435,
  nombreEntidad,
  nombreProyecto,
  plantillaDeEntidad,
  preguntasParaEntidad,
} from '@/lib/rrhh/postulaciones/postulacionesServer';
import { esCategoria, formatoHojaVida, gruposDeCategoria, type CategoriaReclutamiento } from '@/lib/rrhh/postulaciones/categoriasReclutamiento';
import { itemsColoresPublicos } from '@/lib/rrhh/postulaciones/testColores';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * GET /api/postulacion/[token]            → datos del enlace y catálogo de cargos
 * GET /api/postulacion/[token]?cargo=5.1  → además, las preguntas del test de ese cargo (sin respuestas)
 * Público: solo funciona con un token de enlace activo y no vencido. No devuelve datos de otras personas.
 *
 * Enlace por entidad y tipo (tipo = 'entidad_tipo'): solo devuelve los cargos de ese tipo
 * (obrero, técnico u oficina) y la entidad queda fijada.
 * Formato de la hoja de vida según el tipo del cargo:
 *   obrero           → 'gaceta' (fijo, Gaceta Oficial)
 *   técnico/oficina  → 'plantilla' (plantilla de la entidad, o la base)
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
  if (enlaceVencido(enlace)) return NextResponse.json({ error: 'Este enlace venció. Pide uno nuevo a Recursos Humanos.' }, { status: 410 });

  const categoriaEnlace = enlace.categoria ?? enlace.tipo_personal ?? null;
  const porEntidad = enlace.tipo === 'entidad_tipo' && esCategoria(categoriaEnlace);
  const tipoFijo: CategoriaReclutamiento | null = porEntidad ? (categoriaEnlace as CategoriaReclutamiento) : null;
  const gruposFijos = tipoFijo ? gruposDeCategoria(tipoFijo) : null;
  const entidadId = porEntidad ? enlace.entidad_id ?? null : null;

  const fijo = enlace.tipo === 'cargo' ? cargoPostulacionPorCodigo(enlace.cargo_codigo) : null;
  const q = new URL(req.url).searchParams;
  let pedido = fijo ?? cargoPostulacionPorCodigo(q.get('cargo'));
  if (pedido && gruposFijos && !gruposFijos.includes(pedido.grupo)) pedido = null;

  let preguntas: ReturnType<typeof preguntaPublica>[] | undefined;
  if (pedido) {
    try {
      preguntas = (await preguntasParaEntidad(db, pedido.familia, entidadId)).map(preguntaPublica);
    } catch {
      return NextResponse.json({ error: 'No se pudo cargar el test.' }, { status: 500 });
    }
  }

  const visibles = CARGOS_POSTULACION.filter((c) => !gruposFijos || gruposFijos.includes(c.grupo));

  // Plantillas de técnico y oficina (la de obrero no existe: es fija).
  const [pt, po, entidadNombre, obraNombre] = await Promise.all([
    plantillaDeEntidad(db, entidadId, 'tecnico'),
    plantillaDeEntidad(db, entidadId, 'oficina'),
    nombreEntidad(db, entidadId),
    nombreProyecto(db, enlace.proyecto_id),
  ]);

  const formato = pedido || tipoFijo ? formatoHojaVida(tipoFijo, pedido?.grupo ?? null) : null;

  return NextResponse.json(
    {
      ok: true,
      enlace: {
        tipo: enlace.tipo,
        etiqueta: enlace.etiqueta,
        tipo_personal: tipoFijo,
        entidad_nombre: entidadNombre,
        obra_nombre: obraNombre,
      },
      colores: itemsColoresPublicos(),
      cargo_fijo: fijo ? { codigo: fijo.codigo, nombre: fijo.nombre, grupo: fijo.grupo } : null,
      cargos: fijo
        ? []
        : visibles.map((c) => ({ codigo: c.codigo, nombre: c.nombre, grupo: c.grupo, nivel: c.nivel })),
      cargo: pedido ? { codigo: pedido.codigo, nombre: pedido.nombre, grupo: pedido.grupo } : null,
      formato,
      plantillas: { tecnico: pt.campos, oficina: po.campos },
      preguntas,
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
