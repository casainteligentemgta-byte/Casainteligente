import { randomUUID } from 'crypto';
import { NextResponse } from 'next/server';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { WORKER_DOCS_BUCKET } from '@/lib/reclutamiento/personCandidateDocuments';
import { buscarEnlace, enlaceVencido, hashIp, ipDeRequest, permitirIntento } from '@/lib/rrhh/postulaciones/postulacionesServer';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const MAX_BYTES = 6 * 1024 * 1024;
const MIMES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'application/pdf': 'pdf',
};

/**
 * POST multipart /api/postulacion/[token]/archivo  (campos: archivo, tipo = foto | cedula | cv | campo_c_<clave>)
 * Guarda el archivo en el bucket privado worker-docs y devuelve la ruta para adjuntarla al enviar.
 */
export async function POST(req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const db = admin.client;

  const { enlace } = await buscarEnlace(db, token);
  if (!enlace || !enlace.activo || enlaceVencido(enlace)) return NextResponse.json({ error: 'Enlace no válido' }, { status: 404 });

  const ipHash = hashIp(ipDeRequest(req));
  if (!(await permitirIntento(db, ipHash, 'archivo', 20, 60))) {
    return NextResponse.json({ error: 'Demasiados archivos enviados. Espera un rato.' }, { status: 429 });
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: 'No se recibió el archivo.' }, { status: 400 });
  }
  const file = form.get('archivo');
  const tipo = String(form.get('tipo') ?? '');
  if (!(file instanceof File)) return NextResponse.json({ error: 'No se recibió el archivo.' }, { status: 400 });
  const esCampo = /^campo_c_[a-zA-Z0-9_]{1,50}$/.test(tipo);
  if (!['foto', 'selfie', 'cedula', 'cv'].includes(tipo) && !esCampo) return NextResponse.json({ error: 'Tipo de archivo inválido.' }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: 'El archivo pesa más de 6 MB.' }, { status: 413 });
  const ext = MIMES[file.type];
  if (!ext || (tipo !== 'cv' && !esCampo && ext === 'pdf') || (tipo === 'selfie' && !file.type.startsWith('image/'))) {
    return NextResponse.json({ error: 'Formato no permitido. Usa una foto (JPG, PNG) o, para el CV, un PDF.' }, { status: 415 });
  }

  const path = `postulaciones/${enlace.id}/${tipo}-${randomUUID()}.${ext}`;
  const buf = Buffer.from(await file.arrayBuffer());
  const { error } = await db.storage.from(WORKER_DOCS_BUCKET).upload(path, buf, { contentType: file.type, upsert: false });
  if (error) return NextResponse.json({ error: 'No se pudo guardar el archivo. Intenta de nuevo.' }, { status: 500 });

  return NextResponse.json({ ok: true, archivo: { tipo, path, nombre: file.name.slice(0, 120), mime: file.type } });
}
