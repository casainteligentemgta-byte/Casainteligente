import { NextResponse } from 'next/server';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import {
  accesoRrhhObra,
  consentimientoEnFicha,
  decodificarImagen,
  resolverSitio,
  respuestaErrorDb,
  subirImagen,
  trabajadoresDelSitio,
} from '@/lib/rrhh/asistenciaFacial/server';
import { embeddingValido } from '@/lib/rrhh/asistenciaFacial/similitud';
import { hashPin, pinConFormatoValido } from '@/lib/rrhh/asistenciaFacial/tokens';

export const dynamic = 'force-dynamic';

async function validar(req: Request, empleadoId: string, body: Record<string, unknown>) {
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return { ok: false as const, response: admin.response };
  const s = await resolverSitio((admin.client as any), {
    obraId: body.obra_id ? String(body.obra_id) : null,
    proyectoId: body.proyecto_id ? String(body.proyecto_id) : null,
  });
  if (!s.sitio) return { ok: false as const, response: NextResponse.json({ error: s.error ?? 'Sitio no válido' }, { status: 400 }) };
  const acc = await accesoRrhhObra(s.sitio.proyecto_id);
  if (!acc.ok) return { ok: false as const, response: acc.response };
  const trabajadores = await trabajadoresDelSitio((admin.client as any), s.sitio.proyecto_id);
  if (!trabajadores.some((t) => t.id === empleadoId)) {
    return { ok: false as const, response: NextResponse.json({ error: 'El trabajador no pertenece a esta obra' }, { status: 404 }) };
  }
  void req;
  return { ok: true as const, db: (admin.client as any), userId: acc.userId ?? null, sitio: s.sitio };
}

/**
 * Registra o vuelve a registrar el rostro de referencia.
 * Body: { proyecto_id, embedding: number[], foto?: dataURL, consentimiento: boolean, origen?: 'rrhh_captura'|'selfie_hoja_vida'|'foto_perfil' }
 */
export async function POST(req: Request, { params }: { params: { empleadoId: string } }) {
  const sesionPermiso = await requireAlgunPermisoWebO503(['equipo.gestionar', 'procura.solicitar', 'almacen.despacho']);
  if (!sesionPermiso.ok) return sesionPermiso.response;
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const v = await validar(req, params.empleadoId, body);
  if (!v.ok) return v.response;
  const db = v.db;

  if (!embeddingValido(body.embedding)) {
    return NextResponse.json({ error: 'No se recibió un rostro válido' }, { status: 400 });
  }
  const previo = await db
    .from('rrhh_asistencia_rostros')
    .select('id,consentimiento')
    .eq('empleado_id', params.empleadoId)
    .eq('activo', true)
    .maybeSingle();
  if (previo.error) return respuestaErrorDb(previo.error);
  const consentimientoFicha = await consentimientoEnFicha(db, params.empleadoId);
  const consentimiento =
    consentimientoFicha === false
      ? false
      : body.consentimiento === true || Boolean((previo.data as { consentimiento?: boolean } | null)?.consentimiento);
  if (!consentimiento) {
    return NextResponse.json(
      { error: 'El trabajador debe autorizar el uso de su rostro para marcar asistencia (consentimiento biométrico).' },
      { status: 400 },
    );
  }

  let fotoPath: string | null = null;
  const img = decodificarImagen(body.foto);
  if (img) fotoPath = await subirImagen(db, `rostros/${params.empleadoId}/${Date.now()}.${img.ext}`, img);

  if (previo.data) {
    const { error } = await db
      .from('rrhh_asistencia_rostros')
      .update({ activo: false, updated_at: new Date().toISOString() })
      .eq('id', (previo.data as { id: string }).id);
    if (error) return respuestaErrorDb(error);
  }
  const origen = ['rrhh_captura', 'selfie_hoja_vida', 'foto_perfil'].includes(String(body.origen))
    ? String(body.origen)
    : 'rrhh_captura';
  const emb = body.embedding as number[];
  const ins = await db.from('rrhh_asistencia_rostros').insert({
    empleado_id: params.empleadoId,
    embedding: emb.map((n) => Math.round(n * 1e6) / 1e6),
    dimension: emb.length,
    modelo: 'human-faceres',
    foto_path: fotoPath,
    origen,
    consentimiento: true,
    consentimiento_at: new Date().toISOString(),
    consentimiento_medio: String(body.consentimiento_medio ?? 'rrhh_presencial').slice(0, 60),
    activo: true,
    registrado_por: v.userId,
  });
  if (ins.error) return respuestaErrorDb(ins.error);
  return NextResponse.json({ ok: true, reemplazado: Boolean(previo.data) });
}

/** Asigna PIN de respaldo { pin } o elimina el rostro { accion: 'eliminar_rostro' } o revoca consentimiento. */
export async function PATCH(req: Request, { params }: { params: { empleadoId: string } }) {
  const sesionPermiso = await requireAlgunPermisoWebO503(['equipo.gestionar', 'procura.solicitar', 'almacen.despacho']);
  if (!sesionPermiso.ok) return sesionPermiso.response;
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const v = await validar(req, params.empleadoId, body);
  if (!v.ok) return v.response;
  const db = v.db;

  if (body.pin != null) {
    const pin = String(body.pin);
    if (!pinConFormatoValido(pin)) return NextResponse.json({ error: 'El PIN debe tener de 4 a 6 dígitos' }, { status: 400 });
    const { error } = await db.from('rrhh_asistencia_pin').upsert({
      empleado_id: params.empleadoId,
      pin_hash: hashPin(pin),
      intentos_fallidos: 0,
      bloqueado_hasta: null,
      actualizado_por: v.userId,
      updated_at: new Date().toISOString(),
    });
    if (error) return respuestaErrorDb(error);
    return NextResponse.json({ ok: true });
  }

  if (body.accion === 'eliminar_rostro' || body.accion === 'revocar_consentimiento') {
    const { data: previos } = await db
      .from('rrhh_asistencia_rostros')
      .select('id,foto_path')
      .eq('empleado_id', params.empleadoId);
    const { error } = await db.from('rrhh_asistencia_rostros').delete().eq('empleado_id', params.empleadoId);
    if (error) return respuestaErrorDb(error);
    const paths = ((previos ?? []) as Array<{ foto_path: string | null }>).map((p) => p.foto_path).filter(Boolean) as string[];
    if (paths.length) await db.storage.from('rrhh-asistencia-facial').remove(paths);
    if (body.accion === 'eliminar_rostro' && body.quitar_pin === true) {
      await db.from('rrhh_asistencia_pin').delete().eq('empleado_id', params.empleadoId);
    }
    return NextResponse.json({ ok: true });
  }

  if (body.accion === 'quitar_pin') {
    await db.from('rrhh_asistencia_pin').delete().eq('empleado_id', params.empleadoId);
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: 'Acción no reconocida' }, { status: 400 });
}
