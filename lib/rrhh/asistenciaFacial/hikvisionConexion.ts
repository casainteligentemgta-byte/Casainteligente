import { createHash, randomBytes } from 'node:crypto';
import http from 'node:http';
import https from 'node:https';
import { isIP } from 'node:net';

/**
 * Prueba de conexión con una terminal Hikvision por ISAPI (GET /ISAPI/System/deviceInfo),
 * con autenticación Digest (o Basic si el equipo la pide).
 *
 * Nota: la terminal suele estar en la red local de la obra. Desde Vercel solo se alcanza si
 * la obra expone el equipo (IP pública, VPN o túnel). Si no, la prueba informa que no hubo respuesta.
 */

export type ResultadoConexion = {
  ok: boolean;
  mensaje: string;
  modelo?: string | null;
  serie?: string | null;
};

const md5 = (s: string) => createHash('md5').update(s).digest('hex');

/** Host válido: IP o nombre DNS, sin esquema, ruta ni credenciales. */
export function hostValido(host: string): boolean {
  const h = host.trim();
  if (!h || h.length > 253) return false;
  if (isIP(h)) return true;
  return /^(?=.{1,253}$)([a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/.test(h);
}

/** Bloquea destinos que no son una terminal (metadatos de nube, etc.). */
export function hostPermitido(host: string): boolean {
  const h = host.trim().toLowerCase();
  if (h === '169.254.169.254' || h.startsWith('169.254.') || h === 'metadata.google.internal') return false;
  return hostValido(h);
}

type Respuesta = { status: number; headers: http.IncomingHttpHeaders; body: string };

function pedir(url: URL, headers: Record<string, string>, timeoutMs: number): Promise<Respuesta> {
  return new Promise((resolve, reject) => {
    const lib = url.protocol === 'https:' ? https : http;
    const req = lib.request(
      url,
      { method: 'GET', headers, timeout: timeoutMs, rejectUnauthorized: false } as https.RequestOptions,
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (c) => {
          if (body.length < 20000) body += c;
        });
        res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }));
      },
    );
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    req.end();
  });
}

function parseReto(h: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /(\w+)=(?:"([^"]*)"|([^,]*))/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(h))) out[m[1].toLowerCase()] = (m[2] ?? m[3] ?? '').trim();
  return out;
}

function cabeceraDigest(reto: Record<string, string>, usuario: string, clave: string, metodo: string, uri: string): string {
  const realm = reto.realm ?? '';
  const nonce = reto.nonce ?? '';
  const qop = (reto.qop ?? '').split(',').map((s) => s.trim()).includes('auth') ? 'auth' : '';
  const ha1 = md5(usuario + ':' + realm + ':' + clave);
  const ha2 = md5(metodo + ':' + uri);
  let response: string;
  let extra = '';
  if (qop) {
    const nc = '00000001';
    const cnonce = randomBytes(8).toString('hex');
    response = md5([ha1, nonce, nc, cnonce, qop, ha2].join(':'));
    extra = ', qop=' + qop + ', nc=' + nc + ', cnonce="' + cnonce + '"';
  } else {
    response = md5([ha1, nonce, ha2].join(':'));
  }
  return (
    'Digest username="' + usuario + '", realm="' + realm + '", nonce="' + nonce + '", uri="' + uri + '", response="' + response + '"' +
    extra + (reto.opaque ? ', opaque="' + reto.opaque + '"' : '') + (reto.algorithm ? ', algorithm=' + reto.algorithm : '')
  );
}

function etiqueta(body: string, tag: string): string | null {
  const m = new RegExp('<' + tag + '>([^<]*)</' + tag + '>').exec(body) || new RegExp('"' + tag + '"\\s*:\\s*"([^"]*)"').exec(body);
  return m ? m[1].trim() : null;
}

export async function probarConexionHikvision(opts: {
  host: string;
  puerto: number;
  https: boolean;
  usuario: string;
  clave: string;
  timeoutMs?: number;
}): Promise<ResultadoConexion> {
  if (!hostPermitido(opts.host)) return { ok: false, mensaje: 'La IP o el host no es válido.' };
  const timeoutMs = opts.timeoutMs ?? 8000;
  const ruta = '/ISAPI/System/deviceInfo';
  const url = new URL((opts.https ? 'https://' : 'http://') + opts.host.trim() + ':' + opts.puerto + ruta);
  try {
    let r = await pedir(url, {}, timeoutMs);
    if (r.status === 401) {
      const retoTxt = String(r.headers['www-authenticate'] ?? '');
      if (/^digest/i.test(retoTxt)) {
        const reto = parseReto(retoTxt.replace(/^digest\s+/i, ''));
        r = await pedir(url, { Authorization: cabeceraDigest(reto, opts.usuario, opts.clave, 'GET', ruta) }, timeoutMs);
      } else {
        const basic = Buffer.from(opts.usuario + ':' + opts.clave).toString('base64');
        r = await pedir(url, { Authorization: 'Basic ' + basic }, timeoutMs);
      }
    }
    if (r.status === 401 || r.status === 403) return { ok: false, mensaje: 'El equipo respondió, pero rechazó el usuario o la contraseña.' };
    if (r.status >= 200 && r.status < 300) {
      const modelo = etiqueta(r.body, 'model');
      const serie = etiqueta(r.body, 'serialNumber');
      return { ok: true, mensaje: 'Conexión correcta' + (modelo ? ' con ' + modelo : '') + '.', modelo, serie };
    }
    return { ok: false, mensaje: 'El equipo respondió con código ' + r.status + '.' };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/timeout/i.test(msg)) {
      return { ok: false, mensaje: 'Sin respuesta a tiempo. Si la terminal está en la red local de la obra, el servidor no puede alcanzarla.' };
    }
    return { ok: false, mensaje: 'No se pudo conectar con el equipo (' + msg.slice(0, 120) + ').' };
  }
}
