export function trimBase(u: string): string {
  return u.trim().replace(/\/$/, '');
}

export function urlPublicaDesdeRequest(req: Request): string {
  const origin = trimBase(req.headers.get('origin') ?? '');
  if (origin && /^https?:\/\//i.test(origin)) return origin;
  return trimBase(
    process.env.NEXT_PUBLIC_BASE_URL ??
      process.env.NEXT_PUBLIC_APP_URL ??
      process.env.NEXT_PUBLIC_REGISTRO_ORIGEN ??
      'https://casainteligente.company',
  );
}

export function buildUrlContratoTrabajador(baseUrl: string, contratoId: string, token: string): string {
  const base = trimBase(baseUrl);
  return `${base}/registro/contrato-laboral/${encodeURIComponent(contratoId)}?token=${encodeURIComponent(token)}`;
}

export function mensajeWhatsappContratoObra(opts: {
  nombre: string;
  empresa: string;
  obra: string;
  url: string;
}): string {
  const primer = opts.nombre.trim().split(/\s+/)[0] || 'trabajador(a)';
  return [
    `Hola ${primer}. Te escribe RRHH de ${opts.empresa || 'la empresa'} por la obra ${opts.obra || ''}.`.trim(),
    'Revisa tu Contrato Individual de Trabajo por Obra Determinada, completa o corrige tus datos si hace falta, acepta el tratamiento de datos y firma en pantalla desde este enlace personal (no lo compartas):',
    opts.url,
    'El enlace caduca. La firma autógrafa y la huella se recogerán también el primer día de trabajo.',
  ].join('\n\n');
}

export function mensajeEmailContratoObra(opts: {
  nombre: string;
  empresa: string;
  obra: string;
  url: string;
}): { subject: string; text: string } {
  return {
    subject: `Contrato de trabajo — ${opts.obra || opts.empresa || 'obra determinada'}`,
    text: mensajeWhatsappContratoObra(opts).replace(/\*/g, ''),
  };
}
