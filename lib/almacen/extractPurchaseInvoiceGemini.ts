import {
  GEMINI_PROCUREMENT_DEFAULT_MODEL,
  procurementModelCandidates,
} from '@/lib/almacen/geminiProcurementModels';
import {
  EXTRACTION_PROMPT,
  PROMPT_ALBUM_PARTES,
  promptExtraccionConHint,
} from '@/lib/almacen/extractPurchaseInvoicePrompt';
import { geminiGenerateWithDocument } from '@/lib/gemini/client';
import { calcularConfidenceScoreOcr } from '@/lib/canal/calcularConfidenceScoreOcr';
import {
  LIMITE_MS_FUNCION_VERCEL,
  MODELO_RELECTURA_OCR,
  aplicarPoliticaRelecturaOcr,
  type RelecturaOcrMeta,
} from '@/lib/compras/validarLecturaFactura';
import {
  hoyIsoCaracas,
  normalizarFechaDocumentoOcr,
} from '@/lib/almacen/corregirAnioFechaDocumento';

export { PROMPT_ALBUM_PARTES, promptExtraccionConHint };

export type ExtractedInvoiceQuantityPart = {
  quantity: number;
  unit: string;
  label: string;
};

export type ExtractedInvoiceItem = {
  description: string;
  item_code: string;
  unit: string;
  quantity: number;
  unit_price: number;
  quantity_present?: boolean;
  quantity_raw?: string;
  quantity_parts?: ExtractedInvoiceQuantityPart[];
};

export type ExtractedPurchaseInvoice = {
  invoice_number: string;
  supplier_rif: string;
  supplier_name: string;
  /** Receptor (a nombre de quién está la factura), si figura en el documento. */
  receptor_nombre?: string;
  receptor_rif?: string;
  date: string;
  total_amount: number | null;
  items: ExtractedInvoiceItem[];
  /** Confianza OCR 0–100 (Gemini + heurística estructural). */
  confidence_score?: number;
  /** "nota_entrega" si la IA detectó nota de entrega; "factura" si es fiscal. */
  document_kind?: string;
};

const ALLOWED_MIME = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/heic',
  'image/heif',
]);

const MAX_BYTES = 12 * 1024 * 1024;

const ITEMS_ONLY_PROMPT = `Solo extrae la TABLA DE DETALLE / líneas de productos de esta factura o nota venezolana (la foto puede estar rotada: oriéntala mentalmente).

Devuelve items[] SOLO con filas que tengan cantidad visible:
- description, item_code (si hay), unit (de la celda, no del encabezado), quantity, quantity_present, quantity_raw, quantity_parts, unit_price.
- IGNORA renglones preimpresos sin cantidad manuscrita. NO inventes quantity=1.
- Si hay cantidades compuestas (p. ej. «4 pallet» y «1/2 saco»), llena quantity_parts y quantity_raw.

No incluyas totales ni IVA como ítems.`;

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    invoice_number: {
      type: 'string',
      description: 'Número de factura o control fiscal exacto como en el documento',
    },
    supplier_rif: {
      type: 'string',
      description: 'RIF del emisor/proveedor, ej. J-12345678-9',
    },
    supplier_name: {
      type: 'string',
      description: 'Razón social o nombre del proveedor emisor',
    },
    receptor_nombre: {
      type: 'string',
      description: 'Cliente o comprador a nombre de quien está la factura (no el emisor); "" si no figura',
    },
    receptor_rif: {
      type: 'string',
      description: 'RIF del cliente o comprador a nombre de quien está la factura; "" si no figura',
    },
    date: {
      type: 'string',
      description: 'Fecha de emisión YYYY-MM-DD',
    },
    total_amount: {
      type: 'number',
      description: 'Monto total de la factura; 0 si no aparece',
    },
    confidence_score: {
      type: 'number',
      description: 'Confianza global de la extracción OCR entre 0 y 100',
    },
    items: {
      type: 'array',
      description:
        'Todas las líneas de la tabla de detalle de la factura; no puede estar vacía si hay tabla visible',
      items: {
        type: 'object',
        properties: {
          description: {
            type: 'string',
            description: 'Descripción o nombre del producto/servicio en esa fila',
          },
          item_code: {
            type: 'string',
            description: 'Código o referencia del artículo en la factura',
          },
          unit: {
            type: 'string',
            description:
              'Unidad de medida de esa fila (UND, KG, PALLET, SACO, etc.). Vacío si la celda está vacía; no copies el encabezado de columna.',
          },
          quantity: {
            type: 'number',
            description:
              'Cantidad numérica leída en esa fila. 0 si no hay cantidad visible. Nunca inventes 1.',
          },
          quantity_present: {
            type: 'boolean',
            description: 'true solo si hay una cantidad visible (manuscrita o impresa) en esa fila',
          },
          quantity_raw: {
            type: 'string',
            description: 'Texto de la(s) cantidad(es) tal cual, p. ej. «4 pallet y 1/2 saco»',
          },
          quantity_parts: {
            type: 'array',
            description: 'Cada cantidad compuesta de la fila (4 pallet + 1/2 saco → dos elementos)',
            items: {
              type: 'object',
              properties: {
                quantity: { type: 'number' },
                unit: { type: 'string' },
                label: { type: 'string' },
              },
            },
          },
          unit_price: { type: 'number', description: 'Precio unitario' },
        },
        required: ['description', 'item_code', 'unit', 'quantity', 'unit_price'],
      },
    },
    document_kind: {
      type: 'string',
      description:
        'nota_entrega si el documento es una nota de entrega (título o sin precios); factura si es factura fiscal con precios',
    },
  },
  required: ['invoice_number', 'supplier_rif', 'supplier_name', 'date', 'items'],
};

const ITEMS_ONLY_SCHEMA = {
  type: 'object',
  properties: {
    items: RESPONSE_SCHEMA.properties.items,
  },
  required: ['items'],
};

const HEADER_ONLY_PROMPT = `Extrae SOLO la cabecera de esta factura o nota de entrega venezolana (puede ser UNA página de un PDF).

Devuelve:
- invoice_number (nº factura/control; "" si no aparece en esta página)
- supplier_rif (emisor; "" si no)
- supplier_name (emisor; "" si no)
- date (YYYY-MM-DD; "" si no; si el año es dudoso — p. ej. 2020 — usa el año civil actual)
- total_amount (total en Bs si aparece en esta página; 0 si no hay total visible — p. ej. página de continuación)

NO inventes. NO listes ítems. El proveedor es quien EMITE, no el comprador.
Si esta página es solo detalle/continuación sin encabezado, deja invoice_number vacío y copia el emisor solo si es legible.`;

const HEADER_ONLY_SCHEMA = {
  type: 'object',
  properties: {
    invoice_number: { type: 'string' },
    supplier_rif: { type: 'string' },
    supplier_name: { type: 'string' },
    date: { type: 'string' },
    total_amount: { type: 'number' },
  },
  required: ['invoice_number', 'supplier_rif', 'supplier_name', 'date', 'total_amount'],
};

export function mimeFromFile(file: { type: string; name: string }): string | null {
  const t = file.type?.trim().toLowerCase();
  if (t && ALLOWED_MIME.has(t)) return t;
  const ext = file.name.split('.').pop()?.toLowerCase();
  if (ext === 'pdf') return 'application/pdf';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'gif') return 'image/gif';
  if (ext === 'heic') return 'image/heic';
  return null;
}

function normalizeDate(raw: unknown): string {
  const corregida = normalizarFechaDocumentoOcr(raw);
  if (corregida) return corregida;
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (s) {
    const d = new Date(s);
    if (!Number.isNaN(d.getTime())) {
      const iso = d.toISOString().split('T')[0];
      return normalizarFechaDocumentoOcr(iso) || iso;
    }
  }
  return hoyIsoCaracas();
}

function toNumber(v: unknown, fallback = 0): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') {
    const normalized = v.trim().replace(/\s/g, '');
    const n = Number(
      normalized.includes(',') && normalized.includes('.')
        ? normalized.replace(/\./g, '').replace(',', '.')
        : normalized.replace(',', '.')
    );
    if (Number.isFinite(n)) return n;
  }
  return fallback;
}

function pickString(source: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const v = source[key];
    if (typeof v === 'string' && v.trim()) return v.trim();
    if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  }
  return '';
}

function asRecord(v: unknown): Record<string, unknown> | null {
  if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
  return null;
}

/** Aplana respuestas anidadas o con claves en español que devuelve el modelo. */
export function flattenInvoicePayload(parsed: Record<string, unknown>): Record<string, unknown> {
  let flat: Record<string, unknown> = { ...parsed };

  const mergeBlock = (block: Record<string, unknown>) => {
    flat = { ...flat, ...block };
  };

  for (const key of [
    'header',
    'encabezado',
    'factura',
    'datos_factura',
    'invoice',
    'documento',
    'metadata',
    'emisor',
  ]) {
    const block = asRecord(parsed[key]);
    if (block) mergeBlock(block);
  }

  for (const key of ['proveedor', 'supplier', 'vendedor', 'emisor', 'issuer']) {
    const party = asRecord(parsed[key]) ?? asRecord(flat[key]);
    if (!party) continue;
    if (!pickString(flat, ['supplier_name'])) {
      flat.supplier_name =
        pickString(party, [
          'supplier_name',
          'nombre',
          'name',
          'razon_social',
          'razón_social',
          'razonSocial',
          'nombre_comercial',
          'empresa',
        ]) || flat.supplier_name;
    }
    if (!pickString(flat, ['supplier_rif'])) {
      flat.supplier_rif =
        pickString(party, [
          'supplier_rif',
          'rif',
          'documento',
          'nit',
          'identificacion',
          'identificación',
        ]) || flat.supplier_rif;
    }
  }

  if (!pickString(flat, ['invoice_number'])) {
    flat.invoice_number = pickString(flat, [
      'numero',
      'nro',
      'correlativo',
      'numero_control',
      'control',
    ]);
  }
  if (!pickString(flat, ['supplier_name'])) {
    flat.supplier_name = pickString(flat, ['razon_social', 'razón_social', 'emisor_nombre']);
  }
  if (!pickString(flat, ['supplier_rif'])) {
    flat.supplier_rif = pickString(flat, ['rif_emisor', 'documento_fiscal']);
  }

  return flat;
}

const ITEM_ARRAY_KEYS = [
  'items',
  'lineas',
  'line_items',
  'lineItems',
  'detalles',
  'detalle',
  'productos',
  'renglones',
  'articulos',
  'artículos',
  'rows',
  'conceptos',
  'partidas',
  'lista_items',
  'detalle_factura',
  'cuerpo',
];

function looksLikeLineItem(obj: unknown): boolean {
  const r = asRecord(obj);
  if (!r) return false;
  return Boolean(
    r.description ??
      r.descripcion ??
      r.descripción ??
      r.producto ??
      r.articulo ??
      r.artículo ??
      r.cantidad ??
      r.quantity ??
      r.precio ??
      r.unit_price ??
      r.subtotal
  );
}

/** Recolecta filas de ítems aunque vengan anidadas o con claves en español. */
export function collectInvoiceItemRows(root: Record<string, unknown>): unknown[] {
  const rows: unknown[] = [];
  const seen = new WeakSet<object>();

  const pushRows = (arr: unknown[]) => {
    for (const row of arr) {
      if (row && typeof row === 'object' && !seen.has(row as object)) {
        seen.add(row as object);
        rows.push(row);
      }
    }
  };

  const visit = (node: unknown, depth = 0) => {
    if (!node || depth > 4) return;
    if (Array.isArray(node)) {
      if (node.length > 0 && looksLikeLineItem(node[0])) pushRows(node);
      return;
    }
    const rec = asRecord(node);
    if (!rec) return;
    for (const key of ITEM_ARRAY_KEYS) {
      const val = rec[key];
      if (Array.isArray(val)) pushRows(val);
      else if (asRecord(val)) visit(val, depth + 1);
    }
  };

  visit(root);
  for (const key of ITEM_ARRAY_KEYS) {
    if (Array.isArray(root[key])) pushRows(root[key] as unknown[]);
  }

  return rows;
}

function parseRowToItem(row: unknown): ExtractedInvoiceItem | null {
  const r = row as Record<string, unknown>;
  const descParts = [
    pickString(r, [
      'description',
      'descripcion',
      'descripción',
      'detalle',
      'concepto',
      'producto',
      'articulo',
      'artículo',
      'name',
      'nombre',
      'material',
      'item',
      'servicio',
    ]),
  ].filter(Boolean);

  const item_code = pickString(r, [
    'item_code',
    'itemCode',
    'codigo',
    'código',
    'code',
    'sku',
    'referencia',
    'ref',
    'cod',
  ]);

  let description = descParts.join(' ').trim();
  if (!description && item_code) description = item_code;
  if (!description) return null;

  const unitRaw = pickString(r, ['unit', 'unidad', 'um', 'uom', 'medida']);
  const unitLooksHeader =
    !unitRaw ||
    /^(cantidad|cant\.?|und\.?|unidad(es)?|u\.?m\.?|descripci[oó]n|art[ií]culo|material|concepto|detalle|item)$/i.test(
      unitRaw,
    );
  const unit = unitLooksHeader ? '' : unitRaw;

  const quantityRawText = pickString(r, [
    'quantity_raw',
    'cantidad_raw',
    'cantidad_texto',
    'qty_raw',
    'cantidad_leida',
  ]);

  const quantityPartsRaw = r.quantity_parts ?? r.cantidades ?? r.quantities;
  const quantity_parts: ExtractedInvoiceQuantityPart[] = Array.isArray(quantityPartsRaw)
    ? quantityPartsRaw
        .map((p) => {
          const rec = asRecord(p);
          if (!rec) return null;
          const q = toNumber(rec.quantity ?? rec.cantidad ?? rec.qty, NaN);
          if (!Number.isFinite(q) || q <= 0) return null;
          const u = pickString(rec, ['unit', 'unidad', 'um']);
          const label = pickString(rec, ['label', 'etiqueta', 'texto']) || `${q}${u ? ` ${u}` : ''}`;
          return { quantity: q, unit: u.toUpperCase().slice(0, 32), label };
        })
        .filter((p): p is ExtractedInvoiceQuantityPart => p != null)
    : [];

  const quantityParsed = toNumber(
    r.quantity ?? r.cantidad ?? r.cant ?? r.qty ?? r.uds,
    NaN,
  );
  const quantityFromParts = quantity_parts[0]?.quantity;
  const quantity =
    Number.isFinite(quantityParsed) && quantityParsed > 0
      ? quantityParsed
      : quantityFromParts && quantityFromParts > 0
        ? quantityFromParts
        : 0;

  const quantityPresentRaw = r.quantity_present ?? r.tiene_cantidad ?? r.cantidad_presente;
  const quantity_present =
    typeof quantityPresentRaw === 'boolean'
      ? quantityPresentRaw
      : quantity > 0 || quantity_parts.length > 0;

  let unitPrice = toNumber(
    r.unit_price ??
      r.unitPrice ??
      r.precio_unitario ??
      r.precioUnitario ??
      r.precio ??
      r.p_unitario ??
      r.p_unit ??
      r.pu,
    -1
  );

  if (unitPrice < 0) {
    const subtotal = toNumber(
      r.subtotal ?? r.monto ?? r.importe ?? r.total_linea ?? r.total ?? r.line_total,
      -1
    );
    unitPrice = subtotal >= 0 && quantity > 0 ? subtotal / quantity : 0;
  }

  return {
    description,
    item_code,
    unit: unit.toUpperCase().slice(0, 12),
    quantity,
    unit_price: Math.max(0, unitPrice),
    quantity_present,
    ...(quantityRawText ? { quantity_raw: quantityRawText } : {}),
    ...(quantity_parts.length ? { quantity_parts } : {}),
  };
}

export function parseExtractedPurchaseInvoice(text: string): ExtractedPurchaseInvoice {
  let parsed: Record<string, unknown>;
  try {
    const cleaned = text
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/```\s*$/i, '')
      .trim();
    const jsonStart = cleaned.indexOf('{');
    const jsonEnd = cleaned.lastIndexOf('}');
    const slice =
      jsonStart >= 0 && jsonEnd > jsonStart ? cleaned.slice(jsonStart, jsonEnd + 1) : cleaned;
    parsed = JSON.parse(slice) as Record<string, unknown>;
  } catch {
    throw new Error('La IA devolvió un formato no válido. Intente con otra imagen o PDF más legible.');
  }

  const flat = flattenInvoicePayload(parsed);
  const fromRoot = collectInvoiceItemRows(parsed);
  const rawItems = fromRoot.length > 0 ? fromRoot : collectInvoiceItemRows(flat);

  const items: ExtractedInvoiceItem[] = rawItems
    .map(parseRowToItem)
    .filter((x): x is ExtractedInvoiceItem => x !== null);

  const invoice_number = pickString(flat, [
    'invoice_number',
    'invoiceNumber',
    'numero_factura',
    'número_factura',
    'numeroFactura',
    'nro_factura',
    'n_factura',
    'factura',
    'factura_numero',
    'numero_documento',
    'numero_control',
    'nro_control',
    'control_fiscal',
    'numero',
    'number',
  ]);

  const supplier_rif = pickString(flat, [
    'supplier_rif',
    'supplierRif',
    'rif',
    'rif_proveedor',
    'rif_emisor',
    'documento',
    'nit',
  ]);

  const supplier_name = pickString(flat, [
    'supplier_name',
    'supplierName',
    'proveedor',
    'nombre_proveedor',
    'razon_social',
    'razón_social',
    'razonSocial',
    'nombre_comercial',
    'emisor',
    'vendedor',
    'empresa',
    'nombre',
  ]);

  const dateRaw =
    flat.date ?? flat.fecha ?? flat.fecha_emision ?? flat.issue_date ?? flat.fechaEmision;

  const totalRaw =
    flat.total_amount ??
    flat.totalAmount ??
    flat.total ??
    flat.monto_total ??
    flat.gran_total ??
    flat.importe_total;

  const confidenceRaw =
    flat.confidence_score ?? flat.confidenceScore ?? flat.ocr_confidence;

  const receptor_nombre = pickString(flat, ['receptor_nombre', 'cliente_nombre', 'comprador_nombre']);
  const receptor_rif = pickString(flat, ['receptor_rif', 'cliente_rif', 'comprador_rif']);

  const kindRaw = pickString(flat, ['document_kind', 'tipo_documento', 'tipo']).toLowerCase();
  const flagNota =
    flat.es_nota_entrega === true ||
    flat.es_nota_entrega === 'true' ||
    /\bnota/.test(kindRaw);
  const document_kind = flagNota ? 'nota_entrega' : kindRaw === 'factura' ? 'factura' : undefined;

  const base = {
    invoice_number,
    supplier_rif,
    supplier_name,
    ...(receptor_nombre ? { receptor_nombre } : {}),
    ...(receptor_rif ? { receptor_rif } : {}),
    ...(document_kind ? { document_kind } : {}),
    date: normalizeDate(dateRaw),
    total_amount:
      totalRaw != null && totalRaw !== '' ? toNumber(totalRaw, 0) : null,
    items,
  };

  const ocrHint =
    confidenceRaw != null && confidenceRaw !== ''
      ? toNumber(confidenceRaw, 0)
      : undefined;

  return {
    ...base,
    confidence_score: calcularConfidenceScoreOcr(base, ocrHint),
  };
}

export type ArchivoExtraccionFactura = {
  buffer: Buffer;
  mimeType: string;
  fileName: string;
};

export type ResultadoExtraccionFactura = {
  data: ExtractedPurchaseInvoice;
  fromGemini: boolean;
  modelUsed: string;
  relectura_ocr?: RelecturaOcrMeta;
};

export async function extractPurchaseInvoiceFromFile(file: {
  buffer: Buffer;
  mimeType: string;
  fileName: string;
  /** Hint corto (perfil/correcciones de este proveedor) inyectado al prompt. */
  hintProveedor?: string | null;
  startedAt?: number;
  deadlineAt?: number;
}): Promise<ResultadoExtraccionFactura> {
  return extractPurchaseInvoiceFromFiles({
    files: [{ buffer: file.buffer, mimeType: file.mimeType, fileName: file.fileName }],
    hintProveedor: file.hintProveedor,
    startedAt: file.startedAt,
    deadlineAt: file.deadlineAt,
  });
}

/** Varias fotos/PDF de la misma factura (álbum Telegram), en orden. */
export async function extractPurchaseInvoiceFromFiles(params: {
  files: ArchivoExtraccionFactura[];
  hintProveedor?: string | null;
  startedAt?: number;
  deadlineAt?: number;
}): Promise<ResultadoExtraccionFactura> {
  const files = params.files.filter((f) => f?.buffer?.length);
  if (files.length === 0) {
    throw new Error('No hay archivo para leer la factura.');
  }
  for (const file of files) {
    if (file.buffer.length > MAX_BYTES) {
      throw new Error('El archivo supera el límite de 12 MB.');
    }
  }

  if (!process.env.GEMINI_API_KEY?.trim()) {
    throw new Error(
      'GEMINI_API_KEY no está configurada. Añádala en .env.local para usar el modo IA.'
    );
  }

  const documents = files.map((f) => ({
    mimeType: f.mimeType,
    base64: f.buffer.toString('base64'),
  }));
  const album = files.length > 1;
  const models = procurementModelCandidates();
  let text = '';
  let modelUsed = '';
  let lastError: Error | null = null;

  const prompt = promptExtraccionConHint(params.hintProveedor, album);

  for (const model of models) {
    try {
      text = await callGeminiExtract(model, documents, prompt);
      modelUsed = model;
      console.info('[extractPurchaseInvoiceGemini] OK con modelo', model, 'partes', files.length);
      break;
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      const retryable = (err as { retryable?: boolean }).retryable === true;
      if (!retryable) break;
    }
  }

  if (!text) {
    throw (
      lastError ??
      new Error(
        `No se pudo conectar con Gemini. Pruebe GEMINI_PROCUREMENT_MODEL=${GEMINI_PROCUREMENT_DEFAULT_MODEL}.`
      )
    );
  }

  let extracted = parseExtractedPurchaseInvoice(text);

  if (extracted.items.length === 0) {
    console.info('[extractPurchaseInvoiceGemini] Sin ítems en 1.er pase; reintento solo detalle…');
    try {
      const itemsPrompt = album ? `${ITEMS_ONLY_PROMPT}\n${PROMPT_ALBUM_PARTES}` : ITEMS_ONLY_PROMPT;
      const itemsText = await callGeminiExtract(
        modelUsed || models[0],
        documents,
        itemsPrompt,
        ITEMS_ONLY_SCHEMA,
      );
      const itemsPass = parseExtractedPurchaseInvoice(itemsText);
      if (itemsPass.items.length > 0) {
        extracted = { ...extracted, items: itemsPass.items };
      }
    } catch (itemsErr) {
      console.warn('[extractPurchaseInvoiceGemini] 2.º pase ítems falló:', itemsErr);
    }
  }

  if (
    !extracted.invoice_number &&
    !extracted.supplier_name &&
    extracted.items.length === 0
  ) {
    console.warn('[extractPurchaseInvoiceGemini] respuesta vacía, raw:', text.slice(0, 500));
    throw new Error(
      'No se pudieron leer datos del documento. Use una foto más nítida o un PDF con texto seleccionable.'
    );
  }

  const startedAt = params.startedAt ?? Date.now();
  const deadlineAt = params.deadlineAt ?? startedAt + LIMITE_MS_FUNCION_VERCEL;
  const remainingMs = deadlineAt - Date.now();
  const modeloInicial = modelUsed;

  const conRelectura = await aplicarPoliticaRelecturaOcr({
    primera: { data: extracted, modelUsed },
    remainingMs,
    releer: async () => {
      console.info(
        '[extractPurchaseInvoiceGemini] Re-lectura de calidad con',
        MODELO_RELECTURA_OCR,
        'tras',
        modeloInicial,
      );
      const text2 = await callGeminiExtract(MODELO_RELECTURA_OCR, documents, prompt);
      let segunda = parseExtractedPurchaseInvoice(text2);
      if (segunda.items.length === 0 && extracted.items.length === 0) {
        try {
          const itemsPrompt = album ? `${ITEMS_ONLY_PROMPT}\n${PROMPT_ALBUM_PARTES}` : ITEMS_ONLY_PROMPT;
          const itemsText = await callGeminiExtract(
            MODELO_RELECTURA_OCR,
            documents,
            itemsPrompt,
            ITEMS_ONLY_SCHEMA,
          );
          const itemsPass = parseExtractedPurchaseInvoice(itemsText);
          if (itemsPass.items.length > 0) {
            segunda = { ...segunda, items: itemsPass.items };
          }
        } catch (itemsErr) {
          console.warn('[extractPurchaseInvoiceGemini] re-lectura ítems falló:', itemsErr);
        }
      }
      return { data: segunda, modelUsed: MODELO_RELECTURA_OCR };
    },
  });

  return {
    data: conRelectura.data,
    fromGemini: true,
    modelUsed: conRelectura.modelUsed,
    relectura_ocr: {
      ...conRelectura.relectura,
      modelo_inicial: modeloInicial,
    },
  };
}

/**
 * OCR barato: solo cabecera (sin ítems). Ideal para emparejar / páginas de PDF.
 */
export async function extractPurchaseInvoiceHeaderFromFile(file: {
  buffer: Buffer;
  mimeType: string;
  fileName: string;
}): Promise<{ data: ExtractedPurchaseInvoice; fromGemini: boolean; modelUsed: string }> {
  if (file.buffer.length > MAX_BYTES) {
    throw new Error('El archivo supera el límite de 12 MB.');
  }
  if (!process.env.GEMINI_API_KEY?.trim()) {
    throw new Error(
      'GEMINI_API_KEY no está configurada. Añádala en .env.local para usar el modo IA.',
    );
  }

  const base64 = file.buffer.toString('base64');
  const models = procurementModelCandidates();
  let text = '';
  let modelUsed = '';
  let lastError: Error | null = null;

  for (const model of models) {
    try {
      text = await geminiGenerateWithDocument({
        model,
        prompt: HEADER_ONLY_PROMPT,
        mimeType: file.mimeType,
        base64,
        systemInstruction:
          'Eres un lector de cabecera de facturas venezolanas. Responde SOLO JSON de cabecera, sin ítems.',
        temperature: 0,
        maxOutputTokens: 768,
        responseSchema: HEADER_ONLY_SCHEMA,
      });
      modelUsed = model;
      break;
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      const retryable = (err as { retryable?: boolean }).retryable === true;
      if (!retryable) break;
    }
  }

  if (!text) {
    throw (
      lastError ??
      new Error('No se pudo leer la cabecera de la factura con Gemini.')
    );
  }

  const extracted = parseExtractedPurchaseInvoice(text);
  const data: ExtractedPurchaseInvoice = {
    ...extracted,
    items: [],
  };

  if (!data.invoice_number && !data.supplier_name && data.total_amount == null) {
    throw new Error(
      'No se pudieron leer datos de cabecera. Use una foto más nítida o un PDF legible.',
    );
  }

  return { data, fromGemini: true, modelUsed };
}

async function callGeminiExtract(
  model: string,
  documents: Array<{ mimeType: string; base64: string }>,
  prompt: string = EXTRACTION_PROMPT,
  schema: object = RESPONSE_SCHEMA,
): Promise<string> {
  const first = documents[0];
  if (!first) {
    throw new Error('No hay archivo para leer la factura.');
  }
  try {
    return await geminiGenerateWithDocument({
      model,
      prompt,
      mimeType: first.mimeType,
      base64: first.base64,
      documents,
      systemInstruction:
        'Eres un OCR experto en facturas fiscales venezolanas. Extraes cada fila de la tabla de detalle sin omitir productos.',
      temperature: 0,
      maxOutputTokens: 16384,
      responseSchema: schema,
    });
  } catch (err) {
    const retryable = (err as { retryable?: boolean }).retryable === true;
    const status = (err as { status?: number }).status;
    console.error('[extractPurchaseInvoiceGemini]', model, status, err);
    throw Object.assign(err instanceof Error ? err : new Error(String(err)), {
      retryable,
      status,
    });
  }
}
