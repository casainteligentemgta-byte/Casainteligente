/**
 * Decide si una factura del canal en `extraido` está lista para que Luis la
 * confirme a mano, o si tiene alertas / campos por corregir.
 *
 * Puro: sin I/O ni confirmación automática.
 */

import {
  corregirAnioFechaDocumento,
  esFechaIsoValida,
} from '@/lib/almacen/corregirAnioFechaDocumento';
import { esEstadoDuplicadoCanal } from '@/lib/canal/estadosCanalFactura';
import { MENSAJE_FACTURA_DUPLICADA } from '@/lib/canal/facturaDuplicada';
import { esNotaEntregaCanal } from '@/lib/compras/notaEntregaCanal';
import {
  requiereRevisionPorAlertas,
  tieneRevisionManual,
  validarLecturaFactura,
} from '@/lib/compras/validarLecturaFactura';
import {
  auditoriaFechaCompra,
  fechaAnomalaRequiereAtencion,
} from '@/lib/contabilidad/auditoriaFechaCompra';
import {
  condicionPagoExtractedConfirmada,
  diasCreditoExtractedValido,
  formaPagoExtractedCompleta,
  monedaExtractedConfirmada,
  type AnomaliaFacturaCanal,
  type ExtractedCanalHeader,
} from '@/lib/contabilidad/extractedCanal';
import {
  esRifVenezolano,
  normalizarRifVenezolano,
  RIF_PENDIENTE_PLACEHOLDER,
} from '@/lib/contabilidad/rifVenezolano';

export type ColaFiltroCanal = 'todas' | 'listas' | 'revision';

export const ETIQUETA_COLA_TODAS = 'Todas';
export const ETIQUETA_COLA_LISTAS = 'Listas para confirmar';
export const ETIQUETA_COLA_REVISION = 'Requieren revisión';

export type MotivoRevisionFacturaCanal =
  | 'no_extraido'
  | 'ya_confirmada'
  | 'sin_extracted'
  | 'nota_entrega'
  | 'alertas_lectura'
  | 'fecha_invalida'
  | 'fecha_sospechosa'
  | 'fecha_invertida'
  | 'proveedor_invalido'
  | 'rif_dudoso'
  | 'monto_cero'
  | 'duplicado'
  | 'sin_numero'
  | 'sin_moneda'
  | 'sin_forma_pago'
  | 'sin_obra'
  | 'sin_almacen';

export type PendienteParaListaConfirmar = {
  id: string;
  estado?: string | null;
  proyecto_id?: string | null;
  ubicacion_destino_id?: string | null;
  purchase_invoice_id?: string | null;
  mensaje_error?: string | null;
  requiere_revision?: boolean | null;
  extracted?: ExtractedCanalHeader | null;
};

export type EvaluacionListaConfirmar = {
  lista: boolean;
  motivos: MotivoRevisionFacturaCanal[];
  mensajes: string[];
};

export type ResumenColaListaConfirmar = {
  listas: number;
  revision: number;
  extraido: number;
};

const PROVEEDOR_FALSO_RE =
  /^(demostraci[oó]n|demostracion|demo|test|prueba|sample|example|sin\s*proveedor|n\/?a|xxx+|proveedor|desconocido|unknown|null|undefined)$/i;

export const MENSAJE_MOTIVO_REVISION: Record<MotivoRevisionFacturaCanal, string> = {
  no_extraido: 'Aún no está extraída; no se puede confirmar.',
  ya_confirmada: 'Ya está vinculada a una compra.',
  sin_extracted: 'Sin datos extraídos. Revise la imagen o reprocese.',
  nota_entrega: 'Es una nota de entrega: complete precios y datos antes de confirmar.',
  alertas_lectura: 'Hay alertas de lectura. Corrija los datos o márquela como revisada.',
  fecha_invalida: 'La fecha no es válida (use AAAA-MM-DD).',
  fecha_sospechosa: 'La fecha es rara (año lejano o muy alejada de hoy). Verifíquela.',
  fecha_invertida: 'La fecha parece invertida (día/mes). Verifíquela.',
  proveedor_invalido: 'Proveedor sin identificar o mal leído.',
  rif_dudoso: 'El RIF es dudoso o no parece venezolano.',
  monto_cero: 'El monto quedó en 0.',
  duplicado: 'Documento duplicado: no se confirma.',
  sin_numero: 'Falta el número de factura.',
  sin_moneda: 'Falta indicar si está en bolívares o dólares.',
  sin_forma_pago: 'Falta la forma de pago (contado / crédito).',
  sin_obra: 'Falta la obra.',
  sin_almacen: 'Falta el almacén de ingreso.',
};

function txt(v: unknown): string {
  return String(v ?? '').trim();
}

function normNombre(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[.,;:()\-_/]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function parseColaFiltroCanal(raw: string | null | undefined): ColaFiltroCanal {
  const v = String(raw ?? '').trim().toLowerCase();
  if (v === 'listas' || v === 'lista' || v === 'listas_para_confirmar') return 'listas';
  if (v === 'revision' || v === 'revisión' || v === 'requiere_revision') return 'revision';
  return 'todas';
}

export function esEstadoExtraido(estado?: string | null): boolean {
  return String(estado ?? '').trim().toLowerCase() === 'extraido';
}

export function proveedorFacturaSospechoso(nombre?: string | null): boolean {
  const n = normNombre(txt(nombre));
  if (!n) return true;
  if (n.length < 3) return true;
  return PROVEEDOR_FALSO_RE.test(n);
}

export function rifFacturaDudoso(rif?: string | null): boolean {
  const raw = txt(rif);
  if (!raw) return true;
  if (/^SIN[-_]?RIF$/i.test(raw)) return true;
  if (raw === RIF_PENDIENTE_PLACEHOLDER) return true;
  if (!esRifVenezolano(raw)) return true;
  const digits = normalizarRifVenezolano(raw).replace(/\D/g, '');
  if (!digits || /^0+$/.test(digits)) return true;
  return false;
}

export function fechaPareceInvertida(fechaIso: string, ref: Date = new Date()): boolean {
  const s = txt(fechaIso).slice(0, 10);
  if (!esFechaIsoValida(s)) return false;
  const [y, m, d] = s.split('-').map(Number) as [number, number, number];
  if (d > 12 || m === d) return false;
  const swapped = `${y}-${String(d).padStart(2, '0')}-${String(m).padStart(2, '0')}`;
  if (!esFechaIsoValida(swapped)) return false;

  const hoy = ref.toISOString().slice(0, 10);
  const dist = (iso: string) =>
    Math.abs(
      (new Date(`${iso}T12:00:00.000Z`).getTime() - new Date(`${hoy}T12:00:00.000Z`).getTime()) /
        (24 * 60 * 60 * 1000),
    );
  const orig = dist(s);
  const alt = dist(swapped);
  return orig >= 14 && alt < orig / 2 && alt <= 90;
}

export function clavePosibleDuplicado(p: PendienteParaListaConfirmar): string | null {
  const num = txt(p.extracted?.invoice_number).toLowerCase();
  if (!num) return null;
  const rif = normalizarRifVenezolano(p.extracted?.supplier_rif);
  if (!rif || rifFacturaDudoso(p.extracted?.supplier_rif)) return null;
  return `${rif}|${num}`;
}

export function clavesDuplicadasEnCola(pendientes: PendienteParaListaConfirmar[]): Set<string> {
  const counts = new Map<string, number>();
  for (const p of pendientes) {
    const k = clavePosibleDuplicado(p);
    if (!k) continue;
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const out = new Set<string>();
  Array.from(counts.entries()).forEach(([k, n]) => {
    if (n > 1) out.add(k);
  });
  return out;
}

function mensajeSugiereDuplicado(mensaje?: string | null): boolean {
  const m = txt(mensaje);
  if (!m) return false;
  if (m === MENSAJE_FACTURA_DUPLICADA) return true;
  return /\bduplicad/i.test(m);
}

function alertasPersistidas(extracted: ExtractedCanalHeader | null | undefined): AnomaliaFacturaCanal[] {
  return (extracted?.anomalias ?? []).filter((a) => a && a.severidad === 'alerta');
}

export type OpcionesEvaluacionListaConfirmar = {
  ahora?: Date;
  clavesDuplicado?: Set<string>;
};

function agregar(
  motivos: MotivoRevisionFacturaCanal[],
  mensajes: string[],
  motivo: MotivoRevisionFacturaCanal,
  extra?: string,
) {
  if (motivos.includes(motivo)) return;
  motivos.push(motivo);
  mensajes.push(extra?.trim() || MENSAJE_MOTIVO_REVISION[motivo]);
}

/**
 * Una factura está lista para confirmar solo si está en `extraido`, no está
 * vinculada a una compra, no es un duplicado y pasa las validaciones básicas.
 * Nunca confirma sola. El estado `duplicado` (y rechazos marcados como tal)
 * nunca entra en «Listas para confirmar».
 */
export function evaluarFacturaListaConfirmar(
  p: PendienteParaListaConfirmar,
  opts?: OpcionesEvaluacionListaConfirmar,
): EvaluacionListaConfirmar {
  const motivos: MotivoRevisionFacturaCanal[] = [];
  const mensajes: string[] = [];
  const ahora = opts?.ahora ?? new Date();
  const extracted = p.extracted ?? null;

  if (txt(p.purchase_invoice_id)) {
    agregar(motivos, mensajes, 'ya_confirmada');
    return { lista: false, motivos, mensajes };
  }

  if (esEstadoDuplicadoCanal(p)) {
    agregar(motivos, mensajes, 'duplicado');
    return { lista: false, motivos, mensajes };
  }

  if (!esEstadoExtraido(p.estado)) {
    agregar(motivos, mensajes, 'no_extraido');
    return { lista: false, motivos, mensajes };
  }

  if (!extracted) {
    agregar(motivos, mensajes, 'sin_extracted');
    return { lista: false, motivos, mensajes };
  }

  if (esNotaEntregaCanal(extracted as Record<string, unknown>)) {
    agregar(motivos, mensajes, 'nota_entrega');
  }

  const manual = tieneRevisionManual(extracted);
  const alertasCalc = validarLecturaFactura(extracted);
  const alertasGuardadas = alertasPersistidas(extracted);
  if (!manual && (alertasCalc.length > 0 || alertasGuardadas.length > 0 || p.requiere_revision === true || requiereRevisionPorAlertas(extracted))) {
    const detalle = (alertasGuardadas.length ? alertasGuardadas : alertasCalc)
      .slice(0, 2)
      .map((a) => a.mensaje)
      .filter(Boolean)
      .join(' ');
    agregar(motivos, mensajes, 'alertas_lectura', detalle || undefined);
  }

  const fecha = txt(extracted.date).slice(0, 10);
  const fechaConfirmada = Boolean(extracted.fecha_auditoria_confirmada);
  if (!fecha || !esFechaIsoValida(fecha)) {
    agregar(motivos, mensajes, 'fecha_invalida');
  } else if (!fechaConfirmada) {
    const audit = auditoriaFechaCompra(fecha, ahora);
    const anioCorregido = corregirAnioFechaDocumento(fecha, ahora);
    if (anioCorregido !== fecha || fechaAnomalaRequiereAtencion(audit.nivel)) {
      agregar(motivos, mensajes, 'fecha_sospechosa', audit.mensaje || undefined);
    }
    if (fechaPareceInvertida(fecha, ahora)) {
      agregar(motivos, mensajes, 'fecha_invertida');
    }
  }

  if (proveedorFacturaSospechoso(extracted.supplier_name)) {
    const nombre = txt(extracted.supplier_name);
    agregar(
      motivos,
      mensajes,
      'proveedor_invalido',
      nombre
        ? `Proveedor mal leído («${nombre}»). Identifíquelo antes de confirmar.`
        : undefined,
    );
  }

  if (rifFacturaDudoso(extracted.supplier_rif)) {
    agregar(motivos, mensajes, 'rif_dudoso');
  }

  const total = extracted.total_amount != null ? Number(extracted.total_amount) : NaN;
  const esNota = esNotaEntregaCanal(extracted as Record<string, unknown>);
  if (!esNota && !(Number.isFinite(total) && total > 0)) {
    agregar(motivos, mensajes, 'monto_cero');
  }

  const clave = clavePosibleDuplicado(p);
  if (mensajeSugiereDuplicado(p.mensaje_error) || (clave && opts?.clavesDuplicado?.has(clave))) {
    agregar(
      motivos,
      mensajes,
      'duplicado',
      'Parece un duplicado (mismo RIF y número).',
    );
  }

  if (!txt(extracted.invoice_number)) {
    agregar(motivos, mensajes, 'sin_numero');
  }
  if (!monedaExtractedConfirmada(extracted.moneda)) {
    agregar(motivos, mensajes, 'sin_moneda');
  }
  if (!formaPagoExtractedCompleta(extracted) || !condicionPagoExtractedConfirmada(extracted.condicion_pago) || !diasCreditoExtractedValido(extracted)) {
    agregar(motivos, mensajes, 'sin_forma_pago');
  }
  if (!txt(p.proyecto_id)) {
    agregar(motivos, mensajes, 'sin_obra');
  }
  if (!txt(p.ubicacion_destino_id)) {
    agregar(motivos, mensajes, 'sin_almacen');
  }

  return { lista: motivos.length === 0, motivos, mensajes };
}

export function evaluacionesColaListaConfirmar(
  pendientes: PendienteParaListaConfirmar[],
  opts?: { ahora?: Date },
): Map<string, EvaluacionListaConfirmar> {
  const clavesDuplicado = clavesDuplicadasEnCola(pendientes);
  const out = new Map<string, EvaluacionListaConfirmar>();
  for (const p of pendientes) {
    out.set(p.id, evaluarFacturaListaConfirmar(p, { ahora: opts?.ahora, clavesDuplicado }));
  }
  return out;
}

export function resumirColaListaConfirmar(
  pendientes: PendienteParaListaConfirmar[],
  opts?: { ahora?: Date },
): ResumenColaListaConfirmar {
  const extraido = pendientes.filter((p) => esEstadoExtraido(p.estado)).length;
  const listas = filtrarPendientesColaConfirmar(pendientes, 'listas', opts).length;
  const revision = filtrarPendientesColaConfirmar(pendientes, 'revision', opts).length;
  return { listas, revision, extraido };
}

export function filtrarPendientesColaConfirmar<T extends PendienteParaListaConfirmar>(
  pendientes: T[],
  cola: ColaFiltroCanal,
  opts?: { ahora?: Date },
): T[] {
  if (cola === 'todas') return pendientes;
  const evals = evaluacionesColaListaConfirmar(pendientes, opts);
  return pendientes.filter((p) => {
    const ev = evals.get(p.id);
    if (cola === 'listas') {
      return Boolean(ev?.lista) && !esEstadoDuplicadoCanal(p);
    }
    if (esEstadoDuplicadoCanal(p)) return false;
    if (!esEstadoExtraido(p.estado) && String(p.estado ?? '').toLowerCase() !== 'error') {
      return false;
    }
    return Boolean(ev) && !ev!.lista;
  });
}

export function etiquetaMotivoRevision(motivo: MotivoRevisionFacturaCanal): string {
  return MENSAJE_MOTIVO_REVISION[motivo];
}
