/**
 * Antiduplicado Almacén → Contabilidad.
 *
 * Caso real (07-12 / 08-12): el comprador mandó la factura 00000262 por el canal y Luis la
 * confirmó (ya sumó stock). Al día siguiente el depositario registró la misma entrega como
 * nota de entrega por el bot de almacén; el sistema creó otra compra (NE-00000262, FRM_NOTA)
 * y sumó el stock otra vez.
 *
 * Antes de ci_registrar_ingreso_manual_campo (que es lo que suma el stock) se busca una compra
 * de la misma obra/almacén que ya ingresó stock y que coincida en:
 *   1. número de documento normalizado (sin NE-/SN-/EMG-/ING-, sin ceros a la izquierda, solo
 *      dígitos). Los números propios generados (NE-YYYYMMDD-XXXXXXXX, EMG-RF-YYYYMMDD-001, ING-…)
 *      y los genéricos (S/N, Si, 0…) NUNCA coinciden por número: no identifican un papel real.
 *   2. proveedor: RIF si los dos tienen uno útil; si no, nombre normalizado (primeras 2 palabras
 *      significativas, sin «C.A.» ni conectores: «LA TIENDA DEL PINTOR PAMPATAR, C.A» y
 *      «LA TIENDA DEL PINTOR PARA EL HOGAR C.A.» → TIENDA PINTOR).
 *   3. monto/líneas: una nota no trae precio, así que el «monto» se verifica por las líneas:
 *      mismos materiales y mismas cantidades que la compra existente (cantidades × los precios
 *      de esa compra = su total de líneas). Si las cantidades difieren (entrega parcial) no hay
 *      coincidencia y el ingreso sigue el camino normal.
 * Falla abierto: ante cualquier error de lectura devuelve null y el ingreso sigue como antes.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { esNumeroDocumentoPlaceholder } from '@/lib/almacen/documentoRecepcionCampo';
import { esNumeroDocumentoInternoGenerado } from '@/lib/almacen/numeroDocumentoInterno';
import { assertUbicacionPerteneceAProyecto } from '@/lib/almacen/validarUbicacionProyecto';
import {
  registrarRecepcionCampoDesdeConteo,
  type LineaConteoRecepcion,
} from '@/lib/almacen/registrarRecepcionCampoDesdeConteo';
import { esCompraAnuladaOPrestamo } from '@/lib/contabilidad/cuadroComprasMontos';

const RE_PREFIJO_TIPO = /^((NE|SN|EMG|ING|PREST)[-_\s]*)+/;
/** NE-20261201-BF04603F / SN-20261201-BF04603F (número propio de notas sin número). */
const RE_NUMERO_PROPIO = /^(NE|SN)-\d{8}-[A-Z0-9]{8}$/i;
const RE_PROPIO_SIN_PREFIJO = /^\d{8}-[A-Z0-9]{8}$/i;

function sinAcentosUpper(v: string | null | undefined): string {
  return String(v ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim();
}

/**
 * Número de documento comparable (solo dígitos, sin ceros a la izquierda) o null si el número
 * no identifica un papel real del proveedor (vacío, S/N, número propio generado, etc.).
 *   «NE-00000262», «00000262», «#262», «262» → «262»
 *   «NE-20261201-BF04603F», «EMG-RF-20261130-001», «S/N», «Si» → null
 */
export function numeroDocumentoComparable(numero: string | null | undefined): string | null {
  const raw = String(numero ?? '').trim();
  if (!raw) return null;
  if (esNumeroDocumentoPlaceholder(raw)) return null;
  if (esNumeroDocumentoInternoGenerado(raw)) return null;
  if (RE_NUMERO_PROPIO.test(raw)) return null;

  const up = sinAcentosUpper(raw).replace(/^#+/, '');
  const sinPrefijo = up.replace(RE_PREFIJO_TIPO, '');
  if (!sinPrefijo) return null;
  if (RE_PROPIO_SIN_PREFIJO.test(sinPrefijo)) return null;
  if (esNumeroDocumentoPlaceholder(sinPrefijo)) return null;

  const digitos = sinPrefijo.replace(/\D/g, '').replace(/^0+/, '');
  return digitos || null;
}

function rifNormalizado(v: string | null | undefined): string {
  return sinAcentosUpper(v).replace(/[^A-Z0-9]/g, '');
}

function rifUtil(v: string | null | undefined): boolean {
  const r = rifNormalizado(v);
  return r.length >= 5 && r !== 'SR' && !/^0+$/.test(r);
}

const STOP_NOMBRE = new Set([
  'DE', 'DEL', 'LA', 'LAS', 'EL', 'LOS', 'Y', 'E', 'EN', 'PARA', 'POR', 'AL', 'UN', 'UNA',
  'CA', 'C', 'A', 'SA', 'S', 'SRL', 'RL', 'R', 'L', 'COMPANIA', 'ANONIMA', 'LTDA', 'CIA',
]);
/** Palabras tan comunes que no distinguen a un proveedor (se saltan si hay otras). */
const GENERICAS_NOMBRE = new Set([
  'FERRETERIA', 'COMERCIAL', 'INVERSIONES', 'DISTRIBUIDORA', 'SUMINISTROS', 'CORPORACION',
  'MATERIALES', 'REPRESENTACIONES', 'SERVICIOS', 'GRUPO', 'EMPRESA', 'PROVEEDOR',
]);

/** Primeras palabras significativas del nombre (máx. 2), sin forma legal ni conectores. */
export function palabrasClaveProveedor(nombre: string | null | undefined): string[] {
  const tokens = sinAcentosUpper(nombre)
    .replace(/[^A-Z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t && !STOP_NOMBRE.has(t));
  const distintivas = tokens.filter((t) => !GENERICAS_NOMBRE.has(t));
  return (distintivas.length ? distintivas : tokens).slice(0, 2);
}

export type ProveedorRef = { rif?: string | null; nombre?: string | null };

/** RIF si ambos lo tienen (útil); si no, nombre normalizado por sus primeras palabras. */
export function mismoProveedorBlando(a: ProveedorRef, b: ProveedorRef): boolean {
  if (rifUtil(a.rif) && rifUtil(b.rif)) {
    return rifNormalizado(a.rif) === rifNormalizado(b.rif);
  }
  const pa = palabrasClaveProveedor(a.nombre);
  const pb = palabrasClaveProveedor(b.nombre);
  if (!pa.length || !pb.length) return false;
  const k = Math.min(pa.length, pb.length);
  for (let i = 0; i < k; i += 1) {
    if (pa[i] !== pb[i]) return false;
  }
  // Una sola palabra en común: debe ser larga para no confundir proveedores distintos.
  if (k === 1 && pa[0].length < 4) return false;
  return true;
}

export type LineaCantidad = { material_id?: string | null; cantidad?: number | string | null };
export type LineaCompraPrecio = LineaCantidad & { precio_unitario?: number | string | null };

function sumarPorMaterial(lineas: LineaCantidad[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const l of lineas) {
    const id = String(l.material_id ?? '').trim();
    const cant = Number(l.cantidad);
    if (!id || !Number.isFinite(cant) || cant <= 0) continue;
    out.set(id, (out.get(id) ?? 0) + cant);
  }
  return out;
}

export const TOLERANCIA_CANTIDAD = 0.005;
/** Tolerancia del monto: 1 % o 0,05 USD, lo que sea mayor. */
export function montoDentroDeTolerancia(a: number, b: number): boolean {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  return Math.abs(a - b) <= Math.max(0.05, 0.01 * Math.max(Math.abs(a), Math.abs(b)));
}

/**
 * Mismos materiales y cantidades. Una nota no trae precio, así que el monto se compara
 * valorando las cantidades de la recepción con los precios de la compra existente: si las
 * cantidades coinciden, el monto coincide con el total de líneas de esa compra (dentro de la
 * tolerancia). Devuelve el monto de referencia para informar.
 */
export function lineasRecepcionCoincidenConCompra(
  recepcion: LineaCantidad[],
  compra: LineaCompraPrecio[],
): { coincide: boolean; montoReferencia: number } {
  const r = sumarPorMaterial(recepcion);
  const c = sumarPorMaterial(compra);
  if (!r.size || !c.size) return { coincide: false, montoReferencia: 0 };
  if (r.size !== c.size) return { coincide: false, montoReferencia: 0 };
  for (const [id, cant] of Array.from(r.entries())) {
    const otra = c.get(id);
    if (otra == null || Math.abs(otra - cant) > TOLERANCIA_CANTIDAD) {
      return { coincide: false, montoReferencia: 0 };
    }
  }
  const precios = new Map<string, number>();
  for (const l of compra) {
    const id = String(l.material_id ?? '').trim();
    const p = Number(l.precio_unitario);
    if (id && Number.isFinite(p) && !precios.has(id)) precios.set(id, p);
  }
  let valorada = 0;
  let totalCompra = 0;
  for (const [id, cant] of Array.from(r.entries())) valorada += cant * (precios.get(id) ?? 0);
  for (const [id, cant] of Array.from(c.entries())) totalCompra += cant * (precios.get(id) ?? 0);
  return {
    coincide: montoDentroDeTolerancia(valorada, totalCompra),
    montoReferencia: valorada,
  };
}

export type CompraDuplicadaRecepcion = {
  id: string;
  purchase_invoice_id: string | null;
  invoice_number: string;
  supplier_name: string;
  origen: string | null;
  fecha: string | null;
  total_amount: number;
};

export type ParamsBuscarCompraDuplicada = {
  proyectoId: string;
  ubicacionId: string;
  numDoc: string;
  proveedorNombre: string;
  proveedorRif?: string | null;
  /** empresas.id del proveedor elegido en el bot: si no hay RIF, se toma de ahí. */
  proveedorId?: string | null;
  lineas: LineaCantidad[];
  /** Clave de idempotencia del ingreso: si la recepción ya existe, no se busca duplicado. */
  idempotencyKey?: string | null;
};

type FilaCompra = {
  id: string;
  purchase_invoice_id: string | null;
  invoice_number: string | null;
  supplier_rif: string | null;
  supplier_name: string | null;
  proyecto_id: string | null;
  ubicacion_destino_id: string | null;
  total_amount: number | string | null;
  origen: string | null;
  fecha: string | null;
  estado?: string | null;
  cco_estado?: string | null;
  notas?: string | null;
  ingresado_almacen_at: string | null;
};

const VENTANA_COMPRAS = 400;

/**
 * Compra ya registrada (con stock ya ingresado) de la misma obra/almacén que es la misma
 * entrega que la recepción que se va a registrar. null si no hay o si algo falla.
 */
export async function buscarCompraDuplicadaParaRecepcion(
  supabase: SupabaseClient,
  params: ParamsBuscarCompraDuplicada,
): Promise<CompraDuplicadaRecepcion | null> {
  try {
    const numero = numeroDocumentoComparable(params.numDoc);
    if (!numero) return null;
    const proyectoId = params.proyectoId.trim();
    const ubicacionId = params.ubicacionId.trim();
    if (!proyectoId || !ubicacionId) return null;

    const clave = params.idempotencyKey?.trim();
    if (clave) {
      const { data: previa } = await supabase
        .from('ci_recepciones_campo')
        .select('id')
        .eq('idempotency_key', clave)
        .maybeSingle();
      if (previa?.id) return null; // reintento de la misma recepción: la RPC es idempotente
    }

    let proveedorRif = params.proveedorRif?.trim() || '';
    const proveedorId = params.proveedorId?.trim();
    if (!proveedorRif && proveedorId) {
      const { data: emp } = await supabase
        .from('empresas')
        .select('rif')
        .eq('id', proveedorId)
        .maybeSingle();
      proveedorRif = String((emp as { rif?: string | null } | null)?.rif ?? '').trim();
    }

    const { data, error } = await supabase
      .from('contabilidad_compras')
      .select(
        'id, purchase_invoice_id, invoice_number, supplier_rif, supplier_name, proyecto_id, ubicacion_destino_id, total_amount, origen, fecha, estado, cco_estado, notas, ingresado_almacen_at',
      )
      .eq('proyecto_id', proyectoId)
      .not('ingresado_almacen_at', 'is', null)
      .order('created_at', { ascending: false })
      .limit(VENTANA_COMPRAS);
    if (error) {
      console.warn('[duplicadoRecepcionNota] compras:', error.message);
      return null;
    }

    const candidatas = ((data ?? []) as FilaCompra[]).filter((c) => {
      if (esCompraAnuladaOPrestamo(c)) return false;
      if (numeroDocumentoComparable(c.invoice_number) !== numero) return false;
      const ubi = String(c.ubicacion_destino_id ?? '').trim();
      if (ubi && ubi !== ubicacionId) return false;
      return mismoProveedorBlando(
        { rif: c.supplier_rif, nombre: c.supplier_name },
        { rif: proveedorRif, nombre: params.proveedorNombre },
      );
    });
    if (!candidatas.length) return null;

    const { data: lineasData, error: lnErr } = await supabase
      .from('contabilidad_compra_lineas')
      .select('compra_id, material_id, cantidad, precio_unitario')
      .in(
        'compra_id',
        candidatas.map((c) => c.id),
      );
    if (lnErr) {
      console.warn('[duplicadoRecepcionNota] líneas:', lnErr.message);
      return null;
    }
    const porCompra = new Map<string, LineaCompraPrecio[]>();
    for (const l of (lineasData ?? []) as Array<LineaCompraPrecio & { compra_id: string }>) {
      const lista = porCompra.get(String(l.compra_id)) ?? [];
      lista.push(l);
      porCompra.set(String(l.compra_id), lista);
    }

    for (const c of candidatas) {
      const { coincide } = lineasRecepcionCoincidenConCompra(
        params.lineas,
        porCompra.get(c.id) ?? [],
      );
      if (!coincide) continue;
      return {
        id: c.id,
        purchase_invoice_id: c.purchase_invoice_id ? String(c.purchase_invoice_id) : null,
        invoice_number: String(c.invoice_number ?? ''),
        supplier_name: String(c.supplier_name ?? ''),
        origen: c.origen ?? null,
        fecha: c.fecha ?? null,
        total_amount: Number(c.total_amount) || 0,
      };
    }
    return null;
  } catch (e) {
    console.warn('[duplicadoRecepcionNota]', e instanceof Error ? e.message : e);
    return null;
  }
}

/**
 * Deja la recepción de campo enlazada a la compra existente SIN sumar stock y SIN crear otra
 * compra (reutiliza registrarRecepcionCampoDesdeConteo). Queda como tipo `factura_canal` para
 * que no aparezca como «nota sin conciliar». Idempotente por clave.
 */
export async function registrarRecepcionEnlazadaACompra(
  supabase: SupabaseClient,
  params: {
    compra: CompraDuplicadaRecepcion;
    proyectoId: string;
    ubicacionId: string;
    proveedorNombre: string;
    numDoc: string;
    tipoRecepcion: string;
    soporteStoragePath?: string | null;
    observaciones?: string | null;
    idempotencyKey?: string | null;
    lineas: LineaConteoRecepcion[];
  },
): Promise<{ ok: true; recepcionId: string } | { ok: false; error: string }> {
  const ubiOk = await assertUbicacionPerteneceAProyecto(supabase, params.ubicacionId, params.proyectoId);
  if (!ubiOk.ok) return { ok: false, error: ubiOk.error };

  const r = await registrarRecepcionCampoDesdeConteo(supabase, {
    proyectoId: params.proyectoId,
    ubicacionId: params.ubicacionId,
    proveedorNombre: params.proveedorNombre,
    numDoc: params.numDoc,
    soporteStoragePath: params.soporteStoragePath,
    contabilidadCompraId: params.compra.id,
    idempotencyKey: params.idempotencyKey,
    observaciones:
      `Duplicado evitado: ${params.tipoRecepcion === 'nota_entrega' ? 'nota de entrega' : 'documento'} ` +
      `#${params.numDoc} ya registrado en la compra ${params.compra.invoice_number} ` +
      `(${params.compra.id.slice(0, 8)}…). Stock no sumado de nuevo.` +
      (params.observaciones?.trim() ? `\n${params.observaciones.trim()}` : ''),
    lineas: params.lineas,
  });
  return r.ok ? { ok: true, recepcionId: r.recepcionId } : r;
}

/** Tipos de recepción que se comparan contra compras existentes (no emergencia ni préstamo). */
export function tipoRecepcionConAntiduplicado(tipo: string | null | undefined): boolean {
  return tipo === 'nota_entrega' || tipo === 'factura_canal';
}
