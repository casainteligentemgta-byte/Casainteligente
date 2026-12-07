import type { SupabaseClient } from '@supabase/supabase-js';
import type { TelegramMessageExtra } from '@/lib/telegram/botApi';
import {
  chatTelegramValido,
  escHtmlAviso,
  formatearFechaHoraCaracas,
  numeroDocumentoAviso,
  AVISO_RESERVADO,
} from '@/lib/telegram/avisoErrorCargaFactura';
import { esNumeroDocumentoPlaceholder } from '@/lib/almacen/documentoRecepcionCampo';

/**
 * Resumen diario de auditoría del canal de facturas por Telegram, para administración
 * (cron /api/cron/auditoria-canal-diaria, 08:00 Caracas).
 *
 * Incluye:
 *  - filas atascadas (pendiente / recibido / procesando / extraído / error) con más de N horas;
 *  - errores nuevos de las últimas 24 h y si al comprador le llegó el aviso (enviado / falló / sin aviso);
 *  - documentos sin número (S/N) recientes en la cola;
 *  - filas borradas con la papelera en las últimas 24 h (ci_facturas_canal_eliminadas).
 * Si no hay nada que reportar, no se envía nada.
 */

export const HORAS_ATASCADA_AUDITORIA = 24;
export const HORAS_VENTANA_AUDITORIA = 24;
export const DIAS_SIN_NUMERO_AUDITORIA = 7;
const MS_HORA = 60 * 60 * 1000;

/** «pendiente» en la cola real son recibido/procesando: se incluyen porque también se atascan. */
export const ESTADOS_ATASCABLES = ['pendiente', 'recibido', 'procesando', 'extraido', 'error'] as const;

const BASE_URL_DEFECTO = 'https://casainteligente.company';
const MAX_LINEAS = 10;

export type EstadoAvisoComprador = 'enviado' | 'fallo' | 'sin_aviso';

export type FilaCanalAuditoria = {
  id: string;
  estado: string;
  canal?: string | null;
  chat_id?: string | null;
  chat_label?: string | null;
  mensaje_error?: string | null;
  created_at: string;
  updated_at?: string | null;
  extracted?: Record<string, unknown> | null;
  aviso_error_enviado_at?: string | null;
  aviso_error_fallo?: string | null;
};

export type FilaEliminadaAuditoria = {
  pendiente_id: string;
  chat_label?: string | null;
  estado?: string | null;
  invoice_number?: string | null;
  supplier_name?: string | null;
  pendiente_created_at?: string | null;
  borrado_at: string;
  borrado_por?: string | null;
};

export type ItemAuditoria = {
  id: string;
  etiqueta: string;
  comprador: string | null;
  detalle: string | null;
  horas: number;
  aviso?: EstadoAvisoComprador;
  avisoFallo?: string | null;
};

export type ResumenAuditoriaCanal = {
  generadoAt: string;
  horasAtascada: number;
  atascadas: ItemAuditoria[];
  erroresNuevos: ItemAuditoria[];
  sinNumero: ItemAuditoria[];
  eliminadas: ItemAuditoria[];
  /** Tablas/columnas que faltan (migración 414 sin aplicar). */
  notas: string[];
};

function txt(v: unknown): string {
  return String(v ?? '').trim();
}

function horasDesde(iso: string | null | undefined, ahora: Date): number {
  const t = new Date(String(iso ?? '')).getTime();
  if (!Number.isFinite(t)) return 0;
  return Math.max(0, (ahora.getTime() - t) / MS_HORA);
}

export function textoHoras(horas: number): string {
  if (horas < 1) return 'menos de 1 h';
  if (horas < 48) return `${Math.round(horas)} h`;
  return `${Math.floor(horas / 24)} días`;
}

export function estadoAvisoComprador(row: {
  aviso_error_enviado_at?: string | null;
  aviso_error_fallo?: string | null;
}): EstadoAvisoComprador {
  const fallo = txt(row.aviso_error_fallo);
  if (row.aviso_error_enviado_at && (!fallo || fallo === AVISO_RESERVADO)) return 'enviado';
  if (fallo) return 'fallo';
  return 'sin_aviso';
}

function etiquetaFila(row: { extracted?: Record<string, unknown> | null; invoice_number?: string | null; supplier_name?: string | null }): string {
  const ex = (row.extracted ?? {}) as Record<string, unknown>;
  const numero = numeroDocumentoAviso((row.invoice_number ?? ex.invoice_number) as string | null);
  const proveedor = txt(row.supplier_name ?? ex.supplier_name);
  const esNota = txt(ex.document_kind) === 'nota_entrega_telegram';
  const doc = esNota ? 'Nota' : 'Factura';
  return `${doc} ${numero ?? 'sin número'}${proveedor ? ` · ${proveedor}` : ''}`;
}

function compradorDe(row: { chat_label?: string | null; chat_id?: string | null }): string | null {
  const label = txt(row.chat_label);
  if (label) return label;
  return chatTelegramValido(row.chat_id) ? `chat ${txt(row.chat_id)}` : null;
}

export function clasificarFilasCanal(
  filas: FilaCanalAuditoria[],
  ahora: Date,
  opts?: { horasAtascada?: number; horasVentana?: number; diasSinNumero?: number },
): Pick<ResumenAuditoriaCanal, 'atascadas' | 'erroresNuevos' | 'sinNumero'> {
  const horasAtascada = opts?.horasAtascada ?? HORAS_ATASCADA_AUDITORIA;
  const ventanaMs = (opts?.horasVentana ?? HORAS_VENTANA_AUDITORIA) * MS_HORA;
  const sinNumeroMs = (opts?.diasSinNumero ?? DIAS_SIN_NUMERO_AUDITORIA) * 24 * MS_HORA;
  const atascables = new Set<string>(ESTADOS_ATASCABLES);

  const atascadas: ItemAuditoria[] = [];
  const erroresNuevos: ItemAuditoria[] = [];
  const sinNumero: ItemAuditoria[] = [];

  for (const f of filas) {
    const estado = txt(f.estado).toLowerCase();
    // Para filas que siguen en la cola, desde que llegó la foto (updated_at se mueve con
    // cualquier edición o reintento).
    const horas = horasDesde(f.created_at, ahora);
    const base = {
      id: f.id,
      etiqueta: etiquetaFila(f),
      comprador: compradorDe(f),
    };

    if (atascables.has(estado) && horas >= horasAtascada) {
      atascadas.push({
        ...base,
        horas,
        detalle: estado === 'extraido' ? 'leída, falta confirmar' : estado === 'error' ? 'error' : `sin leer (${estado})`,
      });
    }

    if (estado === 'error') {
      const desde = f.updated_at || f.created_at;
      const cambio = new Date(desde).getTime();
      if (Number.isFinite(cambio) && ahora.getTime() - cambio <= ventanaMs) {
        const aviso = estadoAvisoComprador(f);
        erroresNuevos.push({
          ...base,
          horas: horasDesde(f.created_at, ahora),
          detalle: txt(f.mensaje_error).slice(0, 120) || null,
          aviso,
          avisoFallo: aviso === 'fallo' && txt(f.aviso_error_fallo) !== AVISO_RESERVADO ? txt(f.aviso_error_fallo) : null,
        });
      }
    }

    if (estado !== 'rechazado') {
      const ex = (f.extracted ?? {}) as Record<string, unknown>;
      const numero = txt(ex.invoice_number);
      const creada = new Date(f.created_at).getTime();
      const reciente = Number.isFinite(creada) && ahora.getTime() - creada <= sinNumeroMs;
      // Sin lectura todavía (extracted vacío) no cuenta como «sin número».
      const leida = Object.keys(ex).length > 0;
      if (reciente && leida && (!numero || esNumeroDocumentoPlaceholder(numero))) {
        sinNumero.push({ ...base, horas: horasDesde(f.created_at, ahora), detalle: estado });
      }
    }
  }

  const porHoras = (a: ItemAuditoria, b: ItemAuditoria) => b.horas - a.horas;
  return {
    atascadas: atascadas.sort(porHoras),
    erroresNuevos: erroresNuevos.sort(porHoras),
    sinNumero: sinNumero.sort(porHoras),
  };
}

export function itemsEliminadas(filas: FilaEliminadaAuditoria[], ahora: Date): ItemAuditoria[] {
  return filas.map((f) => ({
    id: f.pendiente_id,
    etiqueta: etiquetaFila(f),
    comprador: compradorDe(f),
    detalle: [
      f.estado ? `estaba «${f.estado}»` : null,
      formatearFechaHoraCaracas(f.borrado_at) ? `borrada ${formatearFechaHoraCaracas(f.borrado_at)}` : null,
      f.borrado_por ? `por ${f.borrado_por}` : null,
    ]
      .filter(Boolean)
      .join(', ') || null,
    horas: horasDesde(f.pendiente_created_at, ahora),
  }));
}

export function hayAlgoQueReportar(r: ResumenAuditoriaCanal): boolean {
  return r.atascadas.length + r.erroresNuevos.length + r.sinNumero.length + r.eliminadas.length > 0;
}

function urlFactura(base: string, id: string): string {
  return `${base}/contabilidad/compras/telegram/${id}`;
}

function lineasSeccion(
  titulo: string,
  items: ItemAuditoria[],
  base: string,
  opts?: { conAviso?: boolean; conLink?: boolean },
): string[] {
  if (!items.length) return [];
  const out = ['', `<b>${escHtmlAviso(titulo)}</b> (${items.length})`];
  for (const it of items.slice(0, MAX_LINEAS)) {
    const partes = [escHtmlAviso(it.etiqueta)];
    if (it.comprador) partes.push(escHtmlAviso(it.comprador));
    if (it.detalle) partes.push(escHtmlAviso(it.detalle));
    let linea = `• ${partes.join(' · ')}`;
    if (opts?.conAviso) {
      const marca =
        it.aviso === 'enviado'
          ? '✅ aviso al comprador enviado'
          : it.aviso === 'fallo'
            ? `⚠️ aviso al comprador falló${it.avisoFallo ? ` (${escHtmlAviso(it.avisoFallo.slice(0, 80))})` : ''}`
            : '❌ sin aviso al comprador';
      linea += ` — ${marca}`;
    } else if (opts?.conLink !== false) {
      linea += ` — ${textoHoras(it.horas)}`;
    }
    if (opts?.conLink !== false) linea += ` <a href="${urlFactura(base, it.id)}">abrir</a>`;
    out.push(linea);
  }
  if (items.length > MAX_LINEAS) out.push(`… y ${items.length - MAX_LINEAS} más`);
  return out;
}

export function construirMensajeAuditoriaCanal(
  r: ResumenAuditoriaCanal,
  baseUrl: string = BASE_URL_DEFECTO,
): string {
  const base = baseUrl.replace(/\/$/, '');
  const fecha = formatearFechaHoraCaracas(r.generadoAt);
  const partes: string[] = [
    `🔎 <b>Auditoría diaria · facturas del canal</b>${fecha ? `\n<i>${escHtmlAviso(fecha)} (hora Caracas)</i>` : ''}`,
  ];
  partes.push(
    ...lineasSeccion(`Atascadas (más de ${r.horasAtascada} h)`, r.atascadas, base),
    ...lineasSeccion('Errores nuevos (últimas 24 h)', r.erroresNuevos, base, { conAviso: true }),
    ...lineasSeccion('Documentos sin número (S/N)', r.sinNumero, base),
    ...lineasSeccion('Borradas con la papelera (últimas 24 h)', r.eliminadas, base, {
      conLink: false,
    }),
  );
  for (const n of r.notas) partes.push('', `<i>${escHtmlAviso(n)}</i>`);
  partes.push(
    '',
    '<i>Rescate de lecturas atascadas (cada 10 min): no guarda la hora de su última ejecución.</i>',
  );
  partes.push('', `<a href="${base}/contabilidad/compras/canal">Abrir Facturas del canal</a>`);
  return partes.join('\n');
}

const SELECT_AUDITORIA =
  'id,estado,canal,chat_id,chat_label,mensaje_error,created_at,updated_at,extracted,aviso_error_enviado_at,aviso_error_fallo';
const SELECT_AUDITORIA_BASICO =
  'id,estado,canal,chat_id,chat_label,mensaje_error,created_at,updated_at,extracted,aviso_error_enviado_at';

export async function recopilarAuditoriaCanal(
  supabase: SupabaseClient,
  ahora: Date = new Date(),
  opts?: { horasAtascada?: number },
): Promise<ResumenAuditoriaCanal> {
  const notas: string[] = [];
  const desde = new Date(ahora.getTime() - DIAS_SIN_NUMERO_AUDITORIA * 24 * MS_HORA).toISOString();

  let filas: FilaCanalAuditoria[] = [];
  {
    const sel = await supabase
      .from('ci_facturas_canal_pendientes')
      .select(SELECT_AUDITORIA)
      .gte('created_at', desde)
      .order('created_at', { ascending: false })
      .limit(1000);
    if (!sel.error) {
      filas = (sel.data ?? []) as unknown as FilaCanalAuditoria[];
    } else {
      const basico = await supabase
        .from('ci_facturas_canal_pendientes')
        .select(SELECT_AUDITORIA_BASICO)
        .gte('created_at', desde)
        .order('created_at', { ascending: false })
        .limit(1000);
      if (basico.error) throw new Error(basico.error.message);
      filas = (basico.data ?? []) as unknown as FilaCanalAuditoria[];
    }
  }
  // Las atascadas viejas (creadas hace más de 7 días) también cuentan.
  {
    const viejas = await supabase
      .from('ci_facturas_canal_pendientes')
      .select(SELECT_AUDITORIA_BASICO)
      .in('estado', [...ESTADOS_ATASCABLES])
      .lt('created_at', desde)
      .limit(500);
    if (!viejas.error) {
      const ids = new Set(filas.map((f) => f.id));
      for (const f of (viejas.data ?? []) as unknown as FilaCanalAuditoria[]) {
        if (!ids.has(f.id)) filas.push(f);
      }
    }
  }

  const ventanaEliminadas = new Date(ahora.getTime() - HORAS_VENTANA_AUDITORIA * MS_HORA).toISOString();
  let eliminadas: ItemAuditoria[] = [];
  {
    const sel = await supabase
      .from('ci_facturas_canal_eliminadas')
      .select(
        'pendiente_id,chat_label,estado,invoice_number,supplier_name,pendiente_created_at,borrado_at,borrado_por',
      )
      .gte('borrado_at', ventanaEliminadas)
      .order('borrado_at', { ascending: false })
      .limit(200);
    if (sel.error) {
      if (/ci_facturas_canal_eliminadas|PGRST20[05]|42P01|schema cache/i.test(sel.error.message)) {
        notas.push('Borrados con la papelera: sin registro (falta la migración 414).');
      } else {
        notas.push(`Borrados con la papelera: no se pudieron leer (${sel.error.message.slice(0, 80)}).`);
      }
    } else {
      eliminadas = itemsEliminadas((sel.data ?? []) as unknown as FilaEliminadaAuditoria[], ahora);
    }
  }

  const clasif = clasificarFilasCanal(filas, ahora, { horasAtascada: opts?.horasAtascada });
  return {
    generadoAt: ahora.toISOString(),
    horasAtascada: opts?.horasAtascada ?? HORAS_ATASCADA_AUDITORIA,
    ...clasif,
    eliminadas,
    notas,
  };
}

export async function destinatariosAuditoriaCanal(
  supabase: SupabaseClient,
): Promise<{ chatIds: string[]; fuente: string }> {
  const { listarAdministradoresSistemaTelegram } = await import('@/lib/compras/usuariosSistemaTelegram');
  const admins = await listarAdministradoresSistemaTelegram(supabase).catch(() => []);
  const ids = Array.from(
    new Set(admins.map((a) => chatTelegramValido(a.chatId)).filter((x): x is string => !!x)),
  );
  if (ids.length) return { chatIds: ids, fuente: 'ci_usuarios_sistema_telegram (Administrador)' };
  const ceo = chatTelegramValido(process.env.TELEGRAM_CHAT_ID);
  if (ceo) return { chatIds: [ceo], fuente: 'TELEGRAM_CHAT_ID' };
  return { chatIds: [], fuente: 'sin_destino' };
}

export type ResultadoEnvioAuditoria = {
  enviado: boolean;
  razon: string;
  destinatarios: number;
  enviados: number;
  errores: number;
  resumen: ResumenAuditoriaCanal;
};

export async function enviarAuditoriaCanalDiaria(
  supabase: SupabaseClient,
  opts?: {
    ahora?: Date;
    horasAtascada?: number;
    enviar?: (chatId: string, html: string, extra?: TelegramMessageExtra) => Promise<void>;
    baseUrl?: string;
  },
): Promise<ResultadoEnvioAuditoria> {
  const ahora = opts?.ahora ?? new Date();
  const resumen = await recopilarAuditoriaCanal(supabase, ahora, { horasAtascada: opts?.horasAtascada });
  const base = {
    resumen,
    destinatarios: 0,
    enviados: 0,
    errores: 0,
  };
  if (!hayAlgoQueReportar(resumen)) {
    return { ...base, enviado: false, razon: 'nada_que_reportar' };
  }
  const dest = await destinatariosAuditoriaCanal(supabase);
  if (!dest.chatIds.length) {
    return { ...base, enviado: false, razon: 'sin_destino' };
  }
  const texto = construirMensajeAuditoriaCanal(
    resumen,
    opts?.baseUrl ?? process.env.NEXT_PUBLIC_BASE_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? BASE_URL_DEFECTO,
  );
  const enviar =
    opts?.enviar ??
    (async (chatId: string, html: string, extra?: TelegramMessageExtra) => {
      const { sendTelegramMessage } = await import('@/lib/telegram/botApi');
      await sendTelegramMessage(chatId, html, extra);
    });

  let enviados = 0;
  let errores = 0;
  for (const chatId of dest.chatIds) {
    try {
      await enviar(chatId, texto, {
        parse_mode: 'HTML',
        contextoLogEspejo: '[Auditoría diaria · canal de facturas]',
      });
      enviados += 1;
    } catch (e) {
      errores += 1;
      console.warn('[auditoriaCanalDiaria] envío', e instanceof Error ? e.message : e);
    }
  }
  return {
    ...base,
    destinatarios: dest.chatIds.length,
    enviados,
    errores,
    enviado: enviados > 0,
    razon: enviados > 0 ? `enviado (${dest.fuente})` : 'fallo_envio',
  };
}
