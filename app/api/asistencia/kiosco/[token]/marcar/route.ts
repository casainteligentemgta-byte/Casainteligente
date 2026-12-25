import { NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import {
  BUCKET_FACIAL,
  cargarConfigObra,
  decodificarImagen,
  kioscoPorToken,
  respuestaErrorDb,
  subirImagen,
  trabajadoresDelSitio,
} from '@/lib/rrhh/asistenciaFacial/server';
import { buscarRostro, embeddingValido } from '@/lib/rrhh/asistenciaFacial/similitud';
import { verificarPin } from '@/lib/rrhh/asistenciaFacial/tokens';
import { fechaLocalVE } from '@/lib/rrhh/asistenciaFacial/tiempo';
import { siguienteTipo } from '@/lib/rrhh/asistenciaFacial/motorHoras';

export const dynamic = 'force-dynamic';

type MarcaEntrada = {
  client_uuid?: string;
  metodo?: 'facial' | 'pin_cedula';
  tipo?: 'entrada' | 'salida' | 'auto';
  marcado_en?: string;
  empleado_id?: string;
  embedding?: number[];
  vivacidad_ok?: boolean;
  cedula?: string;
  pin?: string;
  lat?: number;
  lng?: number;
  precision_m?: number;
  foto?: string;
  sin_conexion?: boolean;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function num(v: unknown): number | null {
  const n = Number(v);
  return v == null || v === '' || !Number.isFinite(n) ? null : n;
}

/**
 * Recibe marcaciones del kiosco (una o un lote de la cola offline).
 * - facial: el servidor recalcula la coincidencia con el embedding enviado.
 * - pin_cedula: verifica cédula + PIN; la marcación queda pendiente de revisión por RRHH.
 */
export async function POST(req: Request, { params }: { params: { token: string } }) {
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const db = (admin.client as any);
  const kiosco = await kioscoPorToken(db, params.token);
  if (!kiosco) return NextResponse.json({ error: 'Kiosco no válido o desactivado' }, { status: 404 });

  let body: { marcas?: MarcaEntrada[] } & MarcaEntrada;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  const marcas = Array.isArray(body.marcas) ? body.marcas.slice(0, 200) : [body];
  if (!marcas.length) return NextResponse.json({ error: 'Sin marcaciones' }, { status: 400 });

  const trabajadores = await trabajadoresDelSitio(db, kiosco.proyecto_id);
  const idsSitio = new Set(trabajadores.map((t) => t.id));
  const config = await cargarConfigObra(db, kiosco.proyecto_id);

  const rostrosRes = idsSitio.size
    ? await db
        .from('rrhh_asistencia_rostros')
        .select('empleado_id,embedding')
        .in('empleado_id', Array.from(idsSitio))
        .eq('activo', true)
        .eq('consentimiento', true)
    : { data: [], error: null };
  if (rostrosRes.error) return respuestaErrorDb(rostrosRes.error);
  const candidatos = ((rostrosRes.data ?? []) as Array<{ empleado_id: string; embedding: number[] }>).map((r) => ({
    empleado_id: r.empleado_id,
    embedding: r.embedding,
  }));

  const resultados: Array<Record<string, unknown>> = [];

  for (const m of marcas) {
    const clientUuid = m.client_uuid && UUID.test(m.client_uuid) ? m.client_uuid : randomUUID();
    const existente = await db
      .from('rrhh_asistencia_marcajes')
      .select('id,tipo,empleado_id,marcado_en')
      .eq('client_uuid', clientUuid)
      .maybeSingle();
    if (existente.error && existente.error.message) {
      const resp = respuestaErrorDb(existente.error);
      if (resp.status === 503) return resp;
    }
    if (existente.data) {
      resultados.push({ client_uuid: clientUuid, ok: true, duplicado: true, ...(existente.data as object) });
      continue;
    }

    const ahora = Date.now();
    let marcado = m.marcado_en ? new Date(m.marcado_en) : new Date();
    if (Number.isNaN(marcado.getTime())) marcado = new Date();
    // Reloj del equipo muy adelantado o más de 7 días atrás: se usa la hora del servidor.
    let relojDudoso = false;
    if (marcado.getTime() > ahora + 10 * 60_000 || marcado.getTime() < ahora - 7 * 86_400_000) {
      marcado = new Date();
      relojDudoso = true;
    }
    const marcadoIso = marcado.toISOString();
    const fechaLocal = fechaLocalVE(marcadoIso);

    let empleadoId: string | null = null;
    let confianza: number | null = null;
    let requiereRevision = false;
    let motivo: string | null = null;
    const metodo = m.metodo === 'pin_cedula' ? 'pin_cedula' : 'facial';

    if (metodo === 'facial') {
      if (!embeddingValido(m.embedding)) {
        resultados.push({ client_uuid: clientUuid, ok: false, error: 'Embedding inválido' });
        continue;
      }
      const b = buscarRostro(m.embedding, candidatos, { umbral: config.umbralSimilitud, margen: config.margenSimilitud });
      confianza = b.similitud;
      if (!b.aceptado || !b.empleado_id) {
        resultados.push({
          client_uuid: clientUuid,
          ok: false,
          error: b.motivo === 'ambiguo' ? 'Rostro ambiguo' : 'Rostro no reconocido',
          motivo: b.motivo,
        });
        continue;
      }
      if (m.empleado_id && m.empleado_id !== b.empleado_id) {
        requiereRevision = true;
        motivo = 'El kiosco identificó a otro trabajador; el servidor recalculó la coincidencia';
      }
      empleadoId = b.empleado_id;
      if (config.exigirVivacidad && m.vivacidad_ok !== true) {
        requiereRevision = true;
        motivo = motivo ?? 'Sin prueba de vida confirmada';
      }
    } else {
      const ced = String(m.cedula ?? '').replace(/\D/g, '').replace(/^0+/, '');
      const t = trabajadores.find((x) => x.cedula.replace(/\D/g, '').replace(/^0+/, '') === ced && ced);
      if (!t) {
        resultados.push({ client_uuid: clientUuid, ok: false, error: 'Cédula no encontrada en esta obra' });
        continue;
      }
      const pinRow = await db
        .from('rrhh_asistencia_pin')
        .select('pin_hash,intentos_fallidos,bloqueado_hasta')
        .eq('empleado_id', t.id)
        .maybeSingle();
      const pr = pinRow.data as { pin_hash: string; intentos_fallidos: number; bloqueado_hasta: string | null } | null;
      if (!pr) {
        resultados.push({ client_uuid: clientUuid, ok: false, error: 'Este trabajador no tiene PIN asignado' });
        continue;
      }
      if (pr.bloqueado_hasta && new Date(pr.bloqueado_hasta).getTime() > ahora) {
        resultados.push({ client_uuid: clientUuid, ok: false, error: 'PIN bloqueado temporalmente; avise a RRHH' });
        continue;
      }
      if (!verificarPin(String(m.pin ?? ''), pr.pin_hash)) {
        const intentos = (pr.intentos_fallidos ?? 0) + 1;
        await db
          .from('rrhh_asistencia_pin')
          .update({
            intentos_fallidos: intentos,
            bloqueado_hasta: intentos >= 5 ? new Date(ahora + 15 * 60_000).toISOString() : null,
          })
          .eq('empleado_id', t.id);
        resultados.push({ client_uuid: clientUuid, ok: false, error: 'PIN incorrecto' });
        continue;
      }
      if (pr.intentos_fallidos) {
        await db.from('rrhh_asistencia_pin').update({ intentos_fallidos: 0, bloqueado_hasta: null }).eq('empleado_id', t.id);
      }
      empleadoId = t.id;
      requiereRevision = true;
      motivo = 'Marcación con cédula y PIN (respaldo): revisar foto';
    }

    let tipo: 'entrada' | 'salida';
    if (m.tipo === 'entrada' || m.tipo === 'salida') tipo = m.tipo;
    else {
      const ult = await db
        .from('rrhh_asistencia_marcajes')
        .select('tipo')
        .eq('empleado_id', empleadoId)
        .eq('fecha_local', fechaLocal)
        .eq('anulado', false)
        .order('marcado_en', { ascending: false })
        .limit(1)
        .maybeSingle();
      tipo = siguienteTipo((ult.data as { tipo?: 'entrada' | 'salida' } | null)?.tipo ?? null);
    }

    let fotoPath: string | null = null;
    const img = decodificarImagen(m.foto);
    if (img) {
      fotoPath = await subirImagen(db, `marcajes/${kiosco.proyecto_id}/${fechaLocal}/${clientUuid}.${img.ext}`, img);
    }
    if (metodo === 'pin_cedula' && !fotoPath) motivo = 'Marcación con cédula y PIN sin foto: revisar';

    const fila = {
      client_uuid: clientUuid,
      empleado_id: empleadoId,
      proyecto_id: kiosco.proyecto_id,
      obra_id: kiosco.obra_id,
      kiosco_id: kiosco.id,
      tipo,
      marcado_en: marcadoIso,
      fecha_local: fechaLocal,
      lat: num(m.lat),
      lng: num(m.lng),
      precision_m: num(m.precision_m),
      confianza,
      vivacidad_ok: metodo === 'facial' ? m.vivacidad_ok === true : null,
      metodo,
      requiere_revision: requiereRevision,
      revision_estado: requiereRevision ? 'pendiente' : 'no_aplica',
      motivo_revision: motivo,
      foto_path: fotoPath,
      sin_conexion: Boolean(m.sin_conexion),
      detalle: relojDudoso ? { reloj_dudoso: true, marcado_en_original: m.marcado_en ?? null } : null,
    };
    const ins = await db.from('rrhh_asistencia_marcajes').insert(fila).select('id').maybeSingle();
    if (ins.error) {
      if (ins.error.code === '23505') {
        resultados.push({ client_uuid: clientUuid, ok: true, duplicado: true });
        continue;
      }
      resultados.push({ client_uuid: clientUuid, ok: false, error: ins.error.message });
      continue;
    }
    const nombre = trabajadores.find((t) => t.id === empleadoId)?.nombre ?? '';
    resultados.push({ client_uuid: clientUuid, ok: true, tipo, empleado_id: empleadoId, nombre, marcado_en: marcadoIso, requiere_revision: requiereRevision });
  }
  void BUCKET_FACIAL;
  return NextResponse.json({ resultados });
}
