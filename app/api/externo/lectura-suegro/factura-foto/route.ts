/**
 * GET /api/externo/lectura-suegro/factura-foto?factura_id=<uuid>
 *
 * Acceso externo de solo lectura para la app contable del suegro.
 * Pide la cabecera: Authorization: Bearer <LECTURA_SUEGRO_FOTOS_TOKEN>
 * Devuelve un enlace firmado temporal (15 min) de la foto o PDF de esa factura,
 * solo si la factura es visible en lectura_suegro.factura_fotos
 * (sin anuladas y sin la nota duplicada NE-00000262).
 * No entrega ningún otro archivo ni permite modificar nada.
 */
import { NextResponse } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import { createSupabaseAdminOnlyClient } from '@/lib/supabase/adminOnlyClient';
import { createProcurementDocumentSignedUrl } from '@/lib/almacen/procurementDocumentStorage';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EXPIRA_SEG = 900;

function tokenValido(req: Request): boolean {
  const esperado = process.env.LECTURA_SUEGRO_FOTOS_TOKEN?.trim() ?? '';
  const recibido = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
  if (!esperado || !recibido) return false;
  const a = Buffer.from(esperado);
  const b = Buffer.from(recibido);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Detecta que Storage no encontró el archivo. createProcurementDocumentSignedUrl traduce
 * «Object not found» a un mensaje amigable, así que se reconocen ambos textos.
 * «Bucket not found» no cuenta: es un problema de configuración y sigue siendo 500.
 */
function archivoNoEncontrado(msg: string): boolean {
  if (/bucket not found|bucket .* no existe/i.test(msg)) return false;
  return /object not found|not found|\b404\b|ya no está en Storage/i.test(msg);
}

export async function GET(req: Request) {
  if (!tokenValido(req)) {
    return NextResponse.json({ ok: false, error: 'No autorizado.' }, { status: 401 });
  }
  const facturaId = new URL(req.url).searchParams.get('factura_id')?.trim() ?? '';
  if (!UUID_RE.test(facturaId)) {
    return NextResponse.json({ ok: false, error: 'factura_id inválido.' }, { status: 400 });
  }
  const supabase = createSupabaseAdminOnlyClient();
  if (!supabase) {
    return NextResponse.json({ ok: false, error: 'Servicio no disponible.' }, { status: 503 });
  }
  // Solo facturas visibles para el suegro: mismo filtro que lectura_suegro.factura_fotos
  // (sin anuladas y sin la nota duplicada NE-00000262). Se consulta contabilidad_compras
  // directamente para no tener que exponer el esquema lectura_suegro en la API web.
  const { data, error } = await supabase
    .from('contabilidad_compras')
    .select('id, cco_estado, document_storage_path, document_file_name')
    .eq('id', facturaId)
    .neq('id', '497b25c5-8af5-448f-b72c-57fbce1a9a20')
    .maybeSingle();
  if (error) {
    console.error('[lectura-suegro/factura-foto]', error.message);
    return NextResponse.json({ ok: false, error: 'No se pudo consultar la factura.' }, { status: 500 });
  }
  if (data && String(data.cco_estado ?? '') === 'ANULADO') {
    return NextResponse.json({ ok: false, error: 'Factura no encontrada o sin foto.' }, { status: 404 });
  }
  const ruta = String(data?.document_storage_path ?? '').trim();
  if (!ruta) {
    return NextResponse.json({ ok: false, error: 'Factura no encontrada o sin foto.' }, { status: 404 });
  }
  try {
    const url = await createProcurementDocumentSignedUrl(supabase, ruta, EXPIRA_SEG);
    return NextResponse.json({
      ok: true,
      url,
      expira_en_segundos: EXPIRA_SEG,
      archivo_nombre: data?.document_file_name ?? ruta.split('/').pop() ?? null,
    });
  } catch (e) {
    // Si el archivo ya no existe en el bucket, es un 404 (no hay foto), no un fallo del servicio.
    const msg = e instanceof Error ? e.message : String(e ?? '');
    if (archivoNoEncontrado(msg)) {
      return NextResponse.json({ ok: false, error: 'Factura no encontrada o sin foto.' }, { status: 404 });
    }
    return NextResponse.json({ ok: false, error: 'No se pudo abrir la foto.' }, { status: 500 });
  }
}
