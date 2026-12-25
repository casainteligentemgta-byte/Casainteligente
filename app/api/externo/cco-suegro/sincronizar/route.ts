/**
 * POST /api/externo/cco-suegro/sincronizar
 *
 * Recibe lotes del libro CCO V10 desde la app del suegro (botón «Publicar a Casa Inteligente»).
 * Autenticación: Authorization: Bearer <CCO_SUEGRO_SYNC_TOKEN> (clave propia, distinta de la de fotos).
 * Si la clave no está configurada, responde 503 (cerrado por defecto).
 *
 * Guarda con la RPC transaccional ci_upsert_cco_v10_lote (upsert por proyecto_id + cco_row_uid,
 * INGRESO → ci_inyecciones_capital sin duplicar). Nunca borra por lote.
 */
import { NextResponse } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { createSupabaseAdminOnlyClient } from '@/lib/supabase/adminOnlyClient';
import {
  CCO_V10_MAX_BYTES,
  CCO_V10_MAX_FILAS,
  normalizarLoteV10,
} from '@/lib/contabilidad/cco/sincronizarCcoV10';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

type Codigo =
  | 'PAYLOAD_INVALIDO'
  | 'NO_AUTORIZADO'
  | 'OBRA_NO_ENCONTRADA'
  | 'SNAPSHOT_BLOQUEADO'
  | 'SYNC_CERRADA'
  | 'LOTE_EXCEDIDO'
  | 'VALIDACION_FILAS'
  | 'ERROR_INTERNO'
  | 'SERVICIO_NO_DISPONIBLE';

function error(status: number, codigo: Codigo, mensaje: string, extra?: Record<string, unknown>) {
  return NextResponse.json({ ok: false, codigo, error: mensaje, ...(extra ?? {}) }, { status });
}

function revisarToken(req: Request): 'ok' | 'sin_configurar' | 'invalido' {
  const esperado = process.env.CCO_SUEGRO_SYNC_TOKEN?.trim() ?? '';
  if (!esperado) return 'sin_configurar';
  const recibido = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
  if (!recibido) return 'invalido';
  const a = Buffer.from(esperado);
  const b = Buffer.from(recibido);
  if (a.length !== b.length) return 'invalido';
  return timingSafeEqual(a, b) ? 'ok' : 'invalido';
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CuerpoSchema = z
  .object({
    obra_id: z.string().regex(UUID_RE, 'obra_id debe ser el UUID de la obra en Casa Inteligente.'),
    obra_nombre: z.string().max(200).optional().nullable(),
    obra_nombre_cco: z.string().max(200).optional().nullable(),
    admin_pct_global: z.union([z.number(), z.string()]).optional().nullable(),
    modo: z.enum(['snapshot_obra', 'upsert_lote']).default('upsert_lote'),
    sync_id: z.string().trim().min(1).max(120).optional().nullable(),
    lote_numero: z.number().int().min(1).optional().nullable(),
    total_lotes: z.number().int().min(1).optional().nullable(),
    es_ultimo_lote: z.boolean().optional().nullable(),
    total_esperado: z.number().int().min(0).optional().nullable(),
    dry_run: z.boolean().optional().nullable(),
    confirmar_reduccion: z.boolean().optional().nullable(),
    metadatos_obra: z.record(z.unknown()).optional().nullable(),
    registros: z.array(z.unknown()),
  })
  .passthrough();

function numeroONull(v: unknown): number | null {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export async function POST(req: Request) {
  const auth = revisarToken(req);
  if (auth === 'sin_configurar') {
    return error(503, 'SERVICIO_NO_DISPONIBLE', 'Sincronización no configurada.');
  }
  if (auth === 'invalido') {
    return error(401, 'NO_AUTORIZADO', 'Token inválido.');
  }

  const largo = Number(req.headers.get('content-length') ?? '0');
  if (Number.isFinite(largo) && largo > CCO_V10_MAX_BYTES) {
    return error(413, 'LOTE_EXCEDIDO', 'El cuerpo supera 2 MB.');
  }
  let texto: string;
  try {
    texto = await req.text();
  } catch {
    return error(400, 'PAYLOAD_INVALIDO', 'No se pudo leer el cuerpo.');
  }
  if (Buffer.byteLength(texto, 'utf8') > CCO_V10_MAX_BYTES) {
    return error(413, 'LOTE_EXCEDIDO', 'El cuerpo supera 2 MB.');
  }
  let json: unknown;
  try {
    json = JSON.parse(texto.replace(/^\uFEFF/, ''));
  } catch {
    return error(400, 'PAYLOAD_INVALIDO', 'JSON mal formado.');
  }

  const parsed = CuerpoSchema.safeParse(json);
  if (!parsed.success) {
    return error(400, 'PAYLOAD_INVALIDO', 'Faltan datos o tienen formato incorrecto.', {
      detalles: parsed.error.issues.map((i) => ({ campo: i.path.join('.'), mensaje: i.message })),
    });
  }
  const body = parsed.data;
  if (body.registros.length > CCO_V10_MAX_FILAS) {
    return error(413, 'LOTE_EXCEDIDO', 'Máximo ' + CCO_V10_MAX_FILAS + ' filas por petición.');
  }
  const syncId = body.sync_id?.trim() || null;
  if (body.modo === 'snapshot_obra' && !syncId) {
    return error(400, 'PAYLOAD_INVALIDO', 'snapshot_obra requiere sync_id (uno por publicación).');
  }
  if (body.modo === 'snapshot_obra' && body.total_esperado == null) {
    return error(400, 'PAYLOAD_INVALIDO', 'snapshot_obra requiere total_esperado (filas totales de la obra).');
  }

  const norm = normalizarLoteV10(body.registros);
  if (norm.errores.length > 0) {
    return error(422, 'VALIDACION_FILAS', 'Hay filas con errores. No se guardó nada del lote.', {
      detalles: norm.errores,
    });
  }

  const supabase = createSupabaseAdminOnlyClient();
  if (!supabase) {
    return error(503, 'SERVICIO_NO_DISPONIBLE', 'Servicio no disponible.');
  }

  const obraId = body.obra_id.toLowerCase();
  const { data: obra, error: obraErr } = await supabase
    .from('ci_proyectos')
    .select('id, nombre, nombre_proyecto')
    .eq('id', obraId)
    .maybeSingle();
  if (obraErr) {
    console.error('[cco-suegro/sincronizar] obra', obraErr.message);
    return error(500, 'ERROR_INTERNO', 'No se pudo verificar la obra.');
  }
  if (!obra) {
    return error(404, 'OBRA_NO_ENCONTRADA', 'La obra indicada no existe.');
  }

  const advertencias = [...norm.advertencias];
  const nombreCco = (body.obra_nombre_cco ?? '').trim();
  if (nombreCco) {
    const distintas = norm.filas.filter(
      (f) => f.obra != null && String(f.obra).trim().toUpperCase() !== nombreCco.toUpperCase(),
    ).length;
    if (distintas > 0) {
      advertencias.push({
        mensaje: distintas + ' fila(s) traen OBRA distinta de obra_nombre_cco (' + nombreCco + ').',
      });
    }
  }

  const loteNumero = body.lote_numero ?? 1;
  const esUltimo =
    body.es_ultimo_lote ??
    (body.total_lotes != null ? loteNumero >= body.total_lotes : body.modo === 'upsert_lote');

  const { data, error: rpcErr } = await supabase.rpc('ci_upsert_cco_v10_lote', {
    p_proyecto_id: obraId,
    p_registros: norm.filas,
    p_modo: body.modo,
    p_sync_id: syncId,
    p_lote_numero: loteNumero,
    p_es_ultimo_lote: esUltimo,
    p_total_esperado: body.total_esperado ?? null,
    p_dry_run: body.dry_run ?? false,
    p_confirmar_reduccion: body.confirmar_reduccion ?? false,
    p_admin_pct_global: numeroONull(body.admin_pct_global),
    p_metadatos: {
      ...(body.metadatos_obra ?? {}),
      obra_nombre: body.obra_nombre ?? null,
      obra_nombre_cco: body.obra_nombre_cco ?? null,
    },
  });

  if (rpcErr) {
    const msg = String(rpcErr.message ?? '');
    const m = /CCO_V10\|([A-Z_]+)\|([^]*)/.exec(msg);
    const codigo = m?.[1] ?? '';
    if (codigo === 'OBRA_NO_ENCONTRADA') return error(404, 'OBRA_NO_ENCONTRADA', 'La obra indicada no existe.');
    if (codigo === 'LOTE_EXCEDIDO') return error(413, 'LOTE_EXCEDIDO', m![2]);
    if (codigo === 'SYNC_CERRADA') return error(409, 'SYNC_CERRADA', m![2]);
    if (codigo === 'VALIDACION_FILAS') {
      let detalles: unknown = undefined;
      try {
        detalles = rpcErr.details ? JSON.parse(rpcErr.details) : undefined;
      } catch {
        detalles = undefined;
      }
      return error(422, 'VALIDACION_FILAS', 'Hay filas con errores. No se guardó nada del lote.', { detalles });
    }
    if (codigo === 'PAYLOAD_INVALIDO') return error(400, 'PAYLOAD_INVALIDO', m![2]);
    console.error('[cco-suegro/sincronizar] rpc', rpcErr.code, msg);
    return error(500, 'ERROR_INTERNO', 'No se pudo guardar el lote.');
  }

  const r = (data ?? {}) as Record<string, unknown>;
  const cierre = (r.cierre_snapshot as string | null) ?? null;
  const advRpc = Array.isArray(r.advertencias) ? (r.advertencias as unknown[]) : [];
  const respuesta = {
    ok: cierre !== 'bloqueado_reduccion',
    obra_id: obraId,
    modo: body.modo,
    sync_id: syncId,
    lote_numero: loteNumero,
    es_ultimo_lote: esUltimo,
    dry_run: Boolean(r.dry_run),
    cierre_snapshot: cierre,
    snapshot_id: r.snapshot_id ?? null,
    resumen: r.resumen ?? {},
    advertencias: [...advertencias, ...advRpc],
  };
  if (cierre === 'bloqueado_reduccion') {
    return NextResponse.json(
      {
        ...respuesta,
        codigo: 'SNAPSHOT_BLOQUEADO',
        error:
          'El lote se guardó, pero el snapshot retiraría más de la mitad de las filas. Reenviar el último lote con confirmar_reduccion = true y un sync_id nuevo.',
      },
      { status: 409 },
    );
  }
  return NextResponse.json(respuesta);
}

export async function GET() {
  return NextResponse.json(
    { ok: false, codigo: 'METODO_NO_PERMITIDO', error: 'Usa POST.' },
    { status: 405, headers: { Allow: 'POST' } },
  );
}
