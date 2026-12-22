import { NextResponse } from 'next/server';
import { requireAlgunPermisoWeb } from '@/lib/auth/requirePermisoRoute';
import { esBucketRrhhPrivado, parseRefStorage, signedUrlRrhh, SIGNED_URL_TTL_CORTA_SEG } from '@/lib/storage/signedUrlRrhh';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const acceso = await requireAlgunPermisoWeb(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;

  const q = new URL(req.url).searchParams;
  const raw = (q.get('ref') ?? q.get('url') ?? '').trim();
  const bucketQ = (q.get('bucket') ?? '').trim();
  const pathQ = (q.get('path') ?? '').trim();
  const ref = raw ? parseRefStorage(raw) : bucketQ && pathQ ? { bucket: bucketQ, path: pathQ } : null;
  if (!ref || !esBucketRrhhPrivado(ref.bucket)) {
    return NextResponse.json({ error: 'Referencia de archivo no permitida' }, { status: 400 });
  }
  const out = await signedUrlRrhh(admin.client, ref, SIGNED_URL_TTL_CORTA_SEG);
  if ('error' in out) return NextResponse.json({ error: out.error }, { status: 500 });
  return NextResponse.json({ url: out.url, expires_sec: SIGNED_URL_TTL_CORTA_SEG });
}
