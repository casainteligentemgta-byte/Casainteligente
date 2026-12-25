import { XMLParser } from 'fast-xml-parser';

/**
 * Adaptador Hikvision ISAPI (terminales de control de acceso con reconocimiento facial,
 * p. ej. MinMoe DS-K1T341 / DS-K1T671).
 *
 * Formatos contemplados (documentación pública ISAPI de Hikvision):
 *  - Push ("HTTP Listening" / "Alarm Server"): el equipo hace POST al servidor con
 *    `EventNotificationAlert` en JSON o XML; si trae foto, llega como multipart/form-data
 *    con una parte JSON/XML y otra image/jpeg.
 *  - Pull: POST /ISAPI/AccessControl/AcsEvent?format=json con `AcsEventCond`; respuesta
 *    `AcsEvent.InfoList[]`.
 *
 * Supuestos (a verificar con el equipo real):
 *  - El número de empleado viene en `employeeNoString` (firmware nuevo) o `employeeNo`.
 *  - Los eventos de acceso válidos son major = 5 (evento de acceso). Se aceptan solo si
 *    traen número de empleado; los eventos sin persona (puerta, alarma) se ignoran.
 *  - `attendanceStatus` (checkIn, checkOut, breakIn, breakOut, overtimeIn, overtimeOut)
 *    solo existe si el equipo tiene activado el modo de asistencia; si falta, se alterna.
 */

export type EventoHikvision = {
  employeeNo: string | null;
  nombre: string | null;
  tiempo: string | null;
  major: number | null;
  minor: number | null;
  attendanceStatus: string | null;
  serialNo: string | null;
  verifyMode: string | null;
  puerta: number | null;
  eventType: string | null;
  macAddress: string | null;
};

export type TipoMarcaje = 'entrada' | 'salida';

function num(v: unknown): number | null {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function str(v: unknown): string | null {
  if (v == null) return null;
  const s = String(v).trim();
  return s ? s : null;
}

function eventoDesdeObjeto(raiz: Record<string, unknown>): EventoHikvision | null {
  const alerta = (raiz.EventNotificationAlert ?? raiz) as Record<string, unknown>;
  const ace = (alerta.AccessControllerEvent ?? alerta.AcsEventInfo ?? null) as Record<string, unknown> | null;
  const src = ace ?? alerta;
  const employeeNo = str(src.employeeNoString) ?? str(src.employeeNo);
  const eventType = str(alerta.eventType);
  if (!ace && !employeeNo) return null;
  return {
    employeeNo,
    nombre: str(src.name),
    tiempo: str(src.time) ?? str(alerta.dateTime),
    major: num(src.majorEventType ?? src.major),
    minor: num(src.subEventType ?? src.minor),
    attendanceStatus: str(src.attendanceStatus),
    serialNo: str(src.serialNo),
    verifyMode: str(src.currentVerifyMode),
    puerta: num(src.doorNo),
    eventType,
    macAddress: str(alerta.macAddress),
  };
}

const xml = new XMLParser({ ignoreAttributes: true, parseTagValue: true, trimValues: true, removeNSPrefix: true });

export function parsearEventoPush(cuerpo: string, contentType: string | null): EventoHikvision[] {
  const ct = (contentType ?? '').toLowerCase();
  const texto = cuerpo.trim();
  if (!texto) return [];
  if (ct.includes('xml') || texto.startsWith('<')) {
    const obj = xml.parse(texto) as Record<string, unknown>;
    const e = eventoDesdeObjeto(obj);
    return e ? [e] : [];
  }
  const obj = JSON.parse(texto) as Record<string, unknown>;
  const e = eventoDesdeObjeto(obj);
  return e ? [e] : [];
}

/** Extrae partes de un multipart/form-data (push con foto). */
export function partesMultipart(
  buf: Buffer,
  contentType: string,
): Array<{ nombre: string | null; tipo: string; datos: Buffer }> {
  const m = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType);
  if (!m) return [];
  const boundary = Buffer.from('--' + (m[1] ?? m[2]).trim());
  const partes: Array<{ nombre: string | null; tipo: string; datos: Buffer }> = [];
  let idx = buf.indexOf(boundary);
  while (idx !== -1) {
    const inicio = idx + boundary.length;
    if (buf.slice(inicio, inicio + 2).toString() === '--') break;
    const siguiente = buf.indexOf(boundary, inicio);
    if (siguiente === -1) break;
    let parte = buf.slice(inicio, siguiente);
    if (parte.slice(0, 2).toString() === '\r\n') parte = parte.slice(2);
    const sep = parte.indexOf('\r\n\r\n');
    if (sep !== -1) {
      const cab = parte.slice(0, sep).toString('utf8');
      let datos = parte.slice(sep + 4);
      if (datos.slice(-2).toString() === '\r\n') datos = datos.slice(0, -2);
      const tipo = /content-type:\s*([^\r\n;]+)/i.exec(cab)?.[1]?.trim().toLowerCase() ?? 'text/plain';
      const nombre = /name="([^"]*)"/i.exec(cab)?.[1] ?? null;
      partes.push({ nombre, tipo, datos });
    }
    idx = siguiente;
  }
  return partes;
}

export function parsearPush(
  buf: Buffer,
  contentType: string | null,
): { eventos: EventoHikvision[]; foto: Buffer | null } {
  const ct = contentType ?? '';
  if (ct.toLowerCase().includes('multipart/')) {
    const partes = partesMultipart(buf, ct);
    const eventos: EventoHikvision[] = [];
    let foto: Buffer | null = null;
    for (const p of partes) {
      if (p.tipo.startsWith('image/')) {
        if (!foto) foto = p.datos;
      } else {
        try {
          eventos.push(...parsearEventoPush(p.datos.toString('utf8'), p.tipo));
        } catch {
          /* parte no reconocida */
        }
      }
    }
    return { eventos, foto };
  }
  return { eventos: parsearEventoPush(buf.toString('utf8'), ct), foto: null };
}

/** Respuesta de POST /ISAPI/AccessControl/AcsEvent?format=json. */
export function parsearAcsEvent(json: unknown): { eventos: EventoHikvision[]; masResultados: boolean; posicion: number; total: number } {
  const raiz = (typeof json === 'string' ? JSON.parse(json) : json) as Record<string, unknown>;
  const acs = (raiz?.AcsEvent ?? raiz) as Record<string, unknown>;
  const lista = Array.isArray(acs?.InfoList) ? (acs.InfoList as Record<string, unknown>[]) : [];
  const eventos = lista.map((it) => ({
    employeeNo: str(it.employeeNoString) ?? str(it.employeeNo),
    nombre: str(it.name),
    tiempo: str(it.time),
    major: num(it.major),
    minor: num(it.minor),
    attendanceStatus: str(it.attendanceStatus),
    serialNo: str(it.serialNo),
    verifyMode: str(it.currentVerifyMode),
    puerta: num(it.doorNo),
    eventType: null,
    macAddress: null,
  }));
  const num_ = num(acs?.numOfMatches) ?? lista.length;
  return {
    eventos,
    masResultados: String(acs?.responseStatusStrg ?? '').toUpperCase() === 'MORE',
    posicion: num_ ,
    total: num(acs?.totalMatches) ?? lista.length,
  };
}

export function cuerpoBusquedaAcsEvent(opts: {
  searchId: string;
  posicion: number;
  maxResultados?: number;
  desde: string;
  hasta: string;
}): Record<string, unknown> {
  return {
    AcsEventCond: {
      searchID: opts.searchId,
      searchResultPosition: opts.posicion,
      maxResults: opts.maxResultados ?? 30,
      major: 5,
      minor: 0,
      startTime: opts.desde,
      endTime: opts.hasta,
    },
  };
}

/** Convierte la hora del equipo a ISO UTC. Si no trae zona, usa zonaMinutos (Venezuela -240). */
export function instanteEvento(tiempo: string | null, zonaMinutos = -240): string | null {
  if (!tiempo) return null;
  const t = tiempo.trim();
  const tieneZona = /(Z|[+-]\d{2}:?\d{2})$/i.test(t);
  if (tieneZona) {
    const d = new Date(t);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/.exec(t);
  if (!m) return null;
  const utc = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0)) - zonaMinutos * 60_000;
  return new Date(utc).toISOString();
}

export function tipoDesdeAttendanceStatus(s: string | null): TipoMarcaje | null {
  const v = (s ?? '').toLowerCase();
  if (v === 'checkin' || v === 'breakin' || v === 'overtimein') return 'entrada';
  if (v === 'checkout' || v === 'breakout' || v === 'overtimeout') return 'salida';
  return null;
}

/** Evento de persona autenticada: trae número de empleado y, si viene major, es 5. */
export function esEventoDeAcceso(e: EventoHikvision): boolean {
  if (!e.employeeNo) return false;
  if (e.major != null && e.major !== 5) return false;
  if (e.eventType && e.eventType !== 'AccessControllerEvent') return false;
  return true;
}

/** Normaliza cédulas/códigos para comparar: solo dígitos, sin ceros a la izquierda. */
export function normalizarIdentificador(v: string | null | undefined): string {
  const s = String(v ?? '').trim().toUpperCase();
  const digitos = s.replace(/\D/g, '');
  if (digitos) return digitos.replace(/^0+/, '') || '0';
  return s;
}
