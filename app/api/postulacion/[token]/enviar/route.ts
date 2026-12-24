import { NextResponse } from 'next/server';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { WORKER_DOCS_BUCKET } from '@/lib/reclutamiento/personCandidateDocuments';
import { digitosCedula } from '@/lib/rrhh/registroTrabajadores';
import { cargoPostulacionPorCodigo } from '@/lib/rrhh/postulaciones/cargosPostulacion';
import { corregirTest, validarPostulacion, type EntradaPostulacion } from '@/lib/rrhh/postulaciones/postulacionesLogica';
import {
  buscarEnlace,
  hashIp,
  ipDeRequest,
  permitirIntento,
  preguntasActivas,
} from '@/lib/rrhh/postulaciones/postulacionesServer';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** POST /api/postulacion/[token]/enviar — guarda la hoja de vida y corrige el test en el servidor. */
export async function POST(req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const db = admin.client;

  const { enlace } = await buscarEnlace(db, token);
  if (!enlace) return NextResponse.json({ error: 'Este enlace no es válido.' }, { status: 404 });
  if (!enlace.activo) return NextResponse.json({ error: 'Este enlace ya no está activo.' }, { status: 410 });

  const ipHash = hashIp(ipDeRequest(req));
  if (!(await permitirIntento(db, ipHash, 'enviar', 6, 60))) {
    return NextResponse.json({ error: 'Demasiados envíos desde esta conexión. Intenta más tarde.' }, { status: 429 });
  }

  const texto = await req.text();
  if (texto.length > 200_000) return NextResponse.json({ error: 'El formulario es demasiado grande.' }, { status: 413 });
  let body: EntradaPostulacion;
  try {
    body = JSON.parse(texto) as EntradaPostulacion;
  } catch {
    return NextResponse.json({ error: 'Datos inválidos.' }, { status: 400 });
  }

  // Anti-spam: campo trampa invisible y tiempo mínimo para llenar el formulario.
  if (String(body.sitio_web ?? '').trim()) return NextResponse.json({ ok: true });
  const inicio = Number(body.inicio_ms);
  if (Number.isFinite(inicio) && inicio > 0 && Date.now() - inicio < 20_000) {
    return NextResponse.json({ error: 'El formulario se envió demasiado rápido. Revísalo y vuelve a enviarlo.' }, { status: 429 });
  }

  const fijo = enlace.tipo === 'cargo' ? cargoPostulacionPorCodigo(enlace.cargo_codigo) : null;
  const v = validarPostulacion(body, { cargoFijo: fijo?.codigo ?? null });
  if (v.errores.length || !v.cargo) return NextResponse.json({ error: v.errores[0] ?? 'Revisa los datos.', errores: v.errores }, { status: 400 });

  // Solo se aceptan archivos subidos para este mismo enlace.
  const archivos = v.archivos.filter((a) => a.path.startsWith(`postulaciones/${enlace.id}/`));
  if (archivos.length) {
    const { data: objs } = await db.storage.from(WORKER_DOCS_BUCKET).list(`postulaciones/${enlace.id}`, { limit: 1000 });
    const nombres = new Set(((objs ?? []) as Array<{ name: string }>).map((o) => `postulaciones/${enlace.id}/${o.name}`));
    for (let i = archivos.length - 1; i >= 0; i--) if (!nombres.has(archivos[i].path)) archivos.splice(i, 1);
  }

  // Duplicado: misma cédula y mismo cargo ya postulado (salvo rechazada).
  const { data: previas } = await db
    .from('rrhh_postulaciones')
    .select('id,cargo_codigo,estado')
    .eq('cedula_digitos', v.cedula_digitos)
    .neq('estado', 'rechazada')
    .limit(20);
  if (((previas ?? []) as Array<{ cargo_codigo: string }>).some((p) => p.cargo_codigo === v.cargo!.codigo)) {
    return NextResponse.json(
      { error: 'Ya recibimos una postulación con esta cédula para este cargo. Recursos Humanos te contactará.' },
      { status: 409 },
    );
  }

  // ¿La cédula ya pertenece a un trabajador registrado?
  let existente: string | null = null;
  const { data: emps } = await db
    .from('ci_empleados')
    .select('id,cedula,documento')
    .or(`cedula.ilike.%${v.cedula_digitos}%,documento.ilike.%${v.cedula_digitos}%`)
    .limit(20);
  for (const e of (emps ?? []) as Array<{ id: string; cedula: string | null; documento: string | null }>) {
    if (digitosCedula(e.cedula) === v.cedula_digitos || digitosCedula(e.documento) === v.cedula_digitos) {
      existente = e.id;
      break;
    }
  }

  const preguntas = await preguntasActivas(db, v.cargo.familia);
  const res = corregirTest(preguntas, v.respuestas);

  const { data: ins, error } = await db
    .from('rrhh_postulaciones')
    .insert({
      enlace_id: enlace.id,
      cedula: v.cedula,
      cedula_digitos: v.cedula_digitos,
      nombre_completo: v.nombre,
      telefono: v.hoja.contacto.telefono || null,
      email: v.hoja.contacto.email || null,
      cargo_codigo: v.cargo.codigo,
      cargo_nombre: v.cargo.nombre,
      familia: v.cargo.familia,
      hoja_vida: v.hoja,
      respuestas: res.respuestas,
      puntaje: res.puntaje,
      puntaje_max: res.puntaje_max,
      porcentaje: res.porcentaje,
      detalle_puntaje: res.detalle,
      empleado_existente_id: existente,
      archivos,
      ip_hash: ipHash,
    } as never)
    .select('id')
    .single();
  if (error || !ins) return NextResponse.json({ error: 'No se pudo guardar tu postulación. Intenta de nuevo.' }, { status: 500 });

  await db.from('rrhh_postulacion_enlaces').update({ usos: (enlace.usos ?? 0) + 1 } as never).eq('id', enlace.id);

  // No se informa el puntaje al postulante.
  return NextResponse.json({ ok: true, id: (ins as { id: string }).id });
}
