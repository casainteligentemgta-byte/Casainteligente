import { createHash, randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  esEventoDeAcceso,
  instanteEvento,
  normalizarIdentificador,
  tipoDesdeAttendanceStatus,
  type EventoHikvision,
} from '@/lib/rrhh/asistenciaFacial/hikvision';
import { fechaLocalVE } from '@/lib/rrhh/asistenciaFacial/tiempo';
import { siguienteTipo } from '@/lib/rrhh/asistenciaFacial/motorHoras';
import { BUCKET_FACIAL, trabajadoresDelSitio } from '@/lib/rrhh/asistenciaFacial/server';

export type DispositivoRow = {
  id: string;
  proyecto_id: string;
  obra_id: string | null;
  nombre: string;
  activo: boolean;
  modo_tipo: 'auto' | 'estado';
  zona_minutos: number;
  secreto_hash: string;
};

export async function dispositivoAutenticado(
  db: SupabaseClient,
  dispositivoId: string,
  secreto: string | null,
): Promise<DispositivoRow | null> {
  if (!/^[0-9a-f-]{36}$/i.test(dispositivoId) || !secreto) return null;
  const { data } = await db
    .from('rrhh_asistencia_dispositivos')
    .select('id,proyecto_id,obra_id,nombre,activo,modo_tipo,zona_minutos,secreto_hash')
    .eq('id', dispositivoId)
    .maybeSingle();
  const d = data as DispositivoRow | null;
  if (!d || !d.activo) return null;
  const h = createHash('sha256').update(secreto).digest('hex');
  return h === d.secreto_hash ? d : null;
}

export function secretoDeRequest(req: Request): string | null {
  const url = new URL(req.url);
  const auth = req.headers.get('authorization') ?? '';
  if (/^bearer\s+/i.test(auth)) return auth.replace(/^bearer\s+/i, '').trim();
  return req.headers.get('x-dispositivo-secreto') ?? url.searchParams.get('s');
}

/** UUID determinístico (v5 simplificado) para que el mismo evento no se guarde dos veces. */
export function uuidDesdeTexto(texto: string): string {
  const h = createHash('sha1').update(texto).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export async function registrarEventosHikvision(
  db: SupabaseClient,
  disp: DispositivoRow,
  eventos: EventoHikvision[],
  foto: Buffer | null,
): Promise<{ guardados: number; ignorados: number; sin_trabajador: string[]; duplicados: number }> {
  const trabajadores = await trabajadoresDelSitio(db, disp.proyecto_id);
  const porCedula = new Map<string, string>();
  for (const t of trabajadores) {
    const k = normalizarIdentificador(t.cedula);
    if (k) porCedula.set(k, t.id);
  }
  const mapa = await db.from('rrhh_asistencia_hik_mapa').select('employee_no,empleado_id').eq('dispositivo_id', disp.id);
  const porMapa = new Map<string, string>();
  for (const m of (mapa.data ?? []) as Array<{ employee_no: string; empleado_id: string }>) {
    porMapa.set(normalizarIdentificador(m.employee_no), m.empleado_id);
  }

  let guardados = 0;
  let ignorados = 0;
  let duplicados = 0;
  const sinTrabajador: string[] = [];

  const ordenados = [...eventos].sort((a, b) => String(a.tiempo ?? '').localeCompare(String(b.tiempo ?? '')));
  for (const e of ordenados) {
    if (!esEventoDeAcceso(e)) {
      ignorados += 1;
      continue;
    }
    const clave = normalizarIdentificador(e.employeeNo);
    const empleadoId = porMapa.get(clave) ?? porCedula.get(clave) ?? null;
    const instante = instanteEvento(e.tiempo, disp.zona_minutos ?? -240) ?? new Date().toISOString();
    const fechaLocal = fechaLocalVE(instante);
    if (!empleadoId) sinTrabajador.push(String(e.employeeNo));

    const clientUuid = uuidDesdeTexto(
      `hik|${disp.id}|${e.serialNo ?? ''}|${e.employeeNo}|${e.tiempo ?? instante}|${e.minor ?? ''}`,
    );

    let tipo = disp.modo_tipo === 'estado' ? tipoDesdeAttendanceStatus(e.attendanceStatus) : null;
    if (!tipo) {
      if (empleadoId) {
        const ult = await db
          .from('rrhh_asistencia_marcajes')
          .select('tipo')
          .eq('empleado_id', empleadoId)
          .eq('fecha_local', fechaLocal)
          .eq('anulado', false)
          .lt('marcado_en', instante)
          .order('marcado_en', { ascending: false })
          .limit(1)
          .maybeSingle();
        tipo = siguienteTipo((ult.data as { tipo?: 'entrada' | 'salida' } | null)?.tipo ?? null);
      } else {
        tipo = tipoDesdeAttendanceStatus(e.attendanceStatus) ?? 'entrada';
      }
    }

    let fotoPath: string | null = null;
    if (foto && foto.length && foto.length < 2_000_000) {
      const path = `marcajes/${disp.proyecto_id}/${fechaLocal}/${clientUuid}.jpg`;
      const up = await db.storage.from(BUCKET_FACIAL).upload(path, foto, { contentType: 'image/jpeg', upsert: true });
      if (!up.error) fotoPath = path;
    }

    const ins = await db.from('rrhh_asistencia_marcajes').insert({
      client_uuid: clientUuid,
      empleado_id: empleadoId,
      proyecto_id: disp.proyecto_id,
      obra_id: disp.obra_id,
      dispositivo_id: disp.id,
      tipo,
      marcado_en: instante,
      fecha_local: fechaLocal,
      metodo: 'hikvision',
      requiere_revision: !empleadoId,
      revision_estado: !empleadoId ? 'pendiente' : 'no_aplica',
      motivo_revision: !empleadoId ? `Número de empleado de la terminal sin trabajador asociado: ${e.employeeNo}` : null,
      foto_path: fotoPath,
      detalle: {
        employee_no: e.employeeNo,
        nombre_terminal: e.nombre,
        major: e.major,
        minor: e.minor,
        attendance_status: e.attendanceStatus,
        verify_mode: e.verifyMode,
        serial_no: e.serialNo,
      },
    });
    if (ins.error) {
      if (ins.error.code === '23505') duplicados += 1;
      else ignorados += 1;
      continue;
    }
    guardados += 1;
  }
  void randomUUID;

  await db
    .from('rrhh_asistencia_dispositivos')
    .update({
      ultimo_evento_at: new Date().toISOString(),
      ultimo_evento_resumen: `${guardados} guardados, ${duplicados} duplicados, ${ignorados} ignorados, ${sinTrabajador.length} sin trabajador`,
    })
    .eq('id', disp.id);

  return { guardados, ignorados, sin_trabajador: sinTrabajador, duplicados };
}
