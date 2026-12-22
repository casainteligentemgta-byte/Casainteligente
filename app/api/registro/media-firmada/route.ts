import { NextResponse } from 'next/server';
import { esBucketRrhhPrivado, parseRefStorage, signedUrlRrhh, SIGNED_URL_TTL_CORTA_SEG } from '@/lib/storage/signedUrlRrhh';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * URL firmada para el candidato/trabajador con su token (sin sesión).
 * Solo entrega archivos de ese expediente o de la vacante del token de captación.
 */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const token = (q.get('token') ?? '').trim();
  const raw = (q.get('ref') ?? q.get('url') ?? '').trim();
  const bucketQ = (q.get('bucket') ?? '').trim();
  const pathQ = (q.get('path') ?? '').trim();
  if (!token || token.length < 8) {
    return NextResponse.json({ error: 'Token requerido' }, { status: 401 });
  }
  const ref = raw ? parseRefStorage(raw) : bucketQ && pathQ ? { bucket: bucketQ, path: pathQ } : null;
  if (!ref || !esBucketRrhhPrivado(ref.bucket)) {
    return NextResponse.json({ error: 'Referencia no permitida' }, { status: 400 });
  }

  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const db = admin.client;

  const porRegistro = await db
    .from('ci_empleados')
    .select('id,token_registro,token,recruitment_need_id')
    .eq('token_registro', token)
    .maybeSingle();
  const porToken = porRegistro.data
    ? porRegistro
    : await db.from('ci_empleados').select('id,token_registro,token,recruitment_need_id').eq('token', token).maybeSingle();

  let permitido = false;
  const empleado = (porToken.data ?? null) as { id: string; recruitment_need_id?: string | null } | null;
  if (empleado?.id) {
    permitido =
      ref.path.startsWith(`${empleado.id}/`) ||
      ref.path.includes(`/${empleado.id}/`) ||
      ref.path.includes(`captacion/${empleado.id}/`);
  }

  if (!permitido) {
    const { data: need } = await db
      .from('recruitment_needs')
      .select('id,captacion_token')
      .eq('captacion_token', token)
      .maybeSingle();
    const n = need as { id: string } | null;
    if (n?.id && ref.path.includes(n.id)) permitido = true;
  }

  if (!permitido) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 403 });
  }

  const out = await signedUrlRrhh(db, ref, SIGNED_URL_TTL_CORTA_SEG);
  if ('error' in out) return NextResponse.json({ error: out.error }, { status: 500 });
  return NextResponse.json({ url: out.url, expires_sec: SIGNED_URL_TTL_CORTA_SEG });
}
