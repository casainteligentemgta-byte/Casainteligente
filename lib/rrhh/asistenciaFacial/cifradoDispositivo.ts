import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

/**
 * Cifrado de la contraseña de las terminales Hikvision (AES-256-GCM).
 * Clave: ASISTENCIA_DISPOSITIVOS_KEY si existe; si no, se deriva de la clave service role del servidor.
 * Formato guardado: v1.<iv base64>.<tag base64>.<datos base64>
 */

function clave(): Buffer | null {
  const propia = process.env.ASISTENCIA_DISPOSITIVOS_KEY?.trim();
  const base = propia || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';
  if (!base) return null;
  return createHash('sha256').update('asistencia-dispositivos:' + base).digest();
}

export function cifrarSecreto(texto: string): string | null {
  const k = clave();
  if (!k) return null;
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', k, iv);
  const datos = Buffer.concat([c.update(texto, 'utf8'), c.final()]);
  return ['v1', iv.toString('base64'), c.getAuthTag().toString('base64'), datos.toString('base64')].join('.');
}

export function descifrarSecreto(guardado: string | null | undefined): string | null {
  const k = clave();
  if (!k || !guardado) return null;
  const [v, iv, tag, datos] = String(guardado).split('.');
  if (v !== 'v1' || !iv || !tag || datos == null) return null;
  try {
    const d = createDecipheriv('aes-256-gcm', k, Buffer.from(iv, 'base64'));
    d.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([d.update(Buffer.from(datos, 'base64')), d.final()]).toString('utf8');
  } catch {
    return null;
  }
}
