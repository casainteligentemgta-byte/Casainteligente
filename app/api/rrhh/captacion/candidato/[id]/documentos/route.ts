import { NextResponse } from 'next/server';
import { requireAlgunPermisoWeb } from '@/lib/auth/requirePermisoRoute';
import {
  esEstadoDocumentoCaptacion,
  esTipoDocumentoCaptacion,
  estadoTrasSubir,
  type EstadoDocumentoCaptacion,
} from '@/lib/rrhh/captacion/checklist';
import {
  esErrorTablaCaptacion,
  HINT_MIGRACION_425,
  sembrarChecklistSiFalta,
  storagePathDocumento,
} from '@/lib/rrhh/captacion/server';
import { WORKER_DOCS_BUCKET } from '@/lib/reclutamiento/personCandidateDocuments';
import { refStorageATexto, signedUrlRrhh } from '@/lib/storage/signedUrlRrhh';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { completarChecklistConHojaVida } from '@/lib/rrhh/captacion/documentosHojaVida';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type Ctx = { params: { id: string } };

const MIME_OK = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);
const MAX_BYTES = 8 * 1024 * 1024;

export async function GET(_req: Request, ctx: Ctx) {
  const acceso = await requireAlgunPermisoWeb(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const id = (ctx.params.id ?? '').trim();
  const seed = await sembrarChecklistSiFalta(admin.client, id);
  if (seed.error && esErrorTablaCaptacion(seed.error)) {
    return NextResponse.json({ error: seed.error, hint: HINT_MIGRACION_425 }, { status: 503 });
  }
  const { data, error } = await admin.client.from('rrhh_candidato_documentos_check').select('*').eq('empleado_id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const { data: emp } = await admin.client.from('ci_empleados').select('*').eq('id', id).maybeSingle();
  const items = await completarChecklistConHojaVida(
    admin.client,
    (emp ?? {}) as Record<string, unknown>,
    (data ?? []) as Array<{ tipo: string; estado: string; storage_path?: string | null; [k: string]: unknown }>,
  );
  return NextResponse.json({ documentos: items });
}

export async function POST(req: Request, ctx: Ctx) {
  const acceso = await requireAlgunPermisoWeb(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const empleadoId = (ctx.params.id ?? '').trim();
  if (!empleadoId) return NextResponse.json({ error: 'Falta el candidato' }, { status: 400 });

  const seed = await sembrarChecklistSiFalta(admin.client, empleadoId);
  if (seed.error && esErrorTablaCaptacion(seed.error)) {
    return NextResponse.json({ error: seed.error, hint: HINT_MIGRACION_425 }, { status: 503 });
  }

  const ct = req.headers.get('content-type') ?? '';
  if (ct.includes('multipart/form-data')) {
    const form = await req.formData();
    const tipoRaw = String(form.get('tipo') ?? '').trim();
    const file = form.get('file');
    if (!esTipoDocumentoCaptacion(tipoRaw)) {
      return NextResponse.json({ error: 'Tipo de documento no válido' }, { status: 400 });
    }
    if (!(file instanceof File) || file.size < 8) {
      return NextResponse.json({ error: 'Falta el archivo' }, { status: 400 });
    }
    if (file.size > MAX_BYTES) {
      return NextResponse.json({ error: 'El archivo supera 8 MB' }, { status: 400 });
    }
    const mime = file.type || 'application/octet-stream';
    if (!MIME_OK.has(mime)) {
      return NextResponse.json({ error: 'Solo PDF, JPG o PNG' }, { status: 400 });
    }
    const path = storagePathDocumento(empleadoId, tipoRaw, file.name || `${tipoRaw}.bin`);
    const buf = Buffer.from(await file.arrayBuffer());
    const { error: up } = await admin.client.storage.from(WORKER_DOCS_BUCKET).upload(path, buf, {
      contentType: mime,
      upsert: true,
    });
    if (up) return NextResponse.json({ error: up.message }, { status: 500 });
    const storageRef = refStorageATexto({ bucket: WORKER_DOCS_BUCKET, path });

    const { data: prev } = await admin.client
      .from('rrhh_candidato_documentos_check')
      .select('estado')
      .eq('empleado_id', empleadoId)
      .eq('tipo', tipoRaw)
      .maybeSingle();
    const estado = estadoTrasSubir((prev as { estado?: EstadoDocumentoCaptacion } | null)?.estado);

    const { error: upd } = await admin.client
      .from('rrhh_candidato_documentos_check')
      .update({
        estado,
        storage_path: storageRef,
        updated_at: new Date().toISOString(),
      } as never)
      .eq('empleado_id', empleadoId)
      .eq('tipo', tipoRaw);
    if (upd) return NextResponse.json({ error: upd.message }, { status: 500 });
    const signed = await signedUrlRrhh(admin.client, storageRef);
    return NextResponse.json({ ok: true, tipo: tipoRaw, estado, storage_path: storageRef, url: 'url' in signed ? signed.url : null });
  }

  let body: { tipo?: string; estado?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  const tipo = (body.tipo ?? '').trim();
  const estado = (body.estado ?? '').trim();
  if (!esTipoDocumentoCaptacion(tipo) || !esEstadoDocumentoCaptacion(estado)) {
    return NextResponse.json({ error: 'Tipo o estado no válido' }, { status: 400 });
  }
  if (estado === 'validado') {
    const { error } = await admin.client
      .from('rrhh_candidato_documentos_check')
      .update({
        estado: 'validado',
        validated_by: acceso.userId,
        validated_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      } as never)
      .eq('empleado_id', empleadoId)
      .eq('tipo', tipo);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, tipo, estado: 'validado' });
  }
  const { error } = await admin.client
    .from('rrhh_candidato_documentos_check')
    .update({ estado, updated_at: new Date().toISOString() } as never)
    .eq('empleado_id', empleadoId)
    .eq('tipo', tipo);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, tipo, estado });
}
