/**
 * Envío de correo con Resend (misma integración que la Edge Function de vencimientos).
 * Si falta RESEND_API_KEY no se envía: el lote sigue y RRHH ve el aviso.
 */

export type ResultadoCorreo =
  | { ok: true; id?: string }
  | { ok: false; skipped: true; motivo: string }
  | { ok: false; skipped?: false; error: string };

export function resendConfigurado(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim());
}

export async function enviarCorreoContrato(opts: {
  to: string;
  subject: string;
  text: string;
  html?: string;
}): Promise<ResultadoCorreo> {
  const key = process.env.RESEND_API_KEY?.trim();
  if (!key) {
    return {
      ok: false,
      skipped: true,
      motivo: 'Falta RESEND_API_KEY. El correo no se envió; use el enlace o WhatsApp.',
    };
  }
  const from =
    process.env.RESEND_FROM?.trim() || 'Casa Inteligente <noreply@casainteligente.company>';
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [opts.to],
        subject: opts.subject,
        text: opts.text,
        html: opts.html ?? `<pre style="font-family:sans-serif;white-space:pre-wrap">${opts.text}</pre>`,
      }),
      signal: AbortSignal.timeout(12_000),
    });
    const json = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
    if (!res.ok) {
      return { ok: false, error: json.message ?? `Resend HTTP ${res.status}` };
    }
    return { ok: true, id: json.id };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}
