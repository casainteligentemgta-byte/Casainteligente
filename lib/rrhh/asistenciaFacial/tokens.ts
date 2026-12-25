import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

/** Token aleatorio para URL (43 caracteres base64url). Solo se muestra una vez. */
export function generarToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashToken(token: string): string {
  return createHash('sha256').update(String(token ?? '').trim()).digest('hex');
}

export function pistaToken(token: string): string {
  const t = String(token ?? '');
  return t.length > 6 ? `…${t.slice(-6)}` : '…';
}

export function tokenConFormatoValido(token: string | null | undefined): boolean {
  return /^[A-Za-z0-9_-]{32,64}$/.test(String(token ?? '').trim());
}

export function hashPin(pin: string, salt = randomBytes(16).toString('hex')): string {
  const h = scryptSync(String(pin), salt, 32).toString('hex');
  return `scrypt$${salt}$${h}`;
}

export function verificarPin(pin: string, guardado: string): boolean {
  const [alg, salt, h] = String(guardado ?? '').split('$');
  if (alg !== 'scrypt' || !salt || !h) return false;
  const calc = scryptSync(String(pin), salt, 32);
  const ref = Buffer.from(h, 'hex');
  return calc.length === ref.length && timingSafeEqual(calc, ref);
}

export function pinConFormatoValido(pin: string): boolean {
  return /^\d{4,6}$/.test(String(pin ?? ''));
}

export function compararSecretos(a: string, b: string): boolean {
  const ha = createHash('sha256').update(String(a ?? '')).digest();
  const hb = createHash('sha256').update(String(b ?? '')).digest();
  return timingSafeEqual(ha, hb) && String(a ?? '').length > 0;
}
