import type { SupabaseClient } from '@supabase/supabase-js';
import { PROCUREMENT_DOCUMENTS_BUCKET } from '@/lib/almacen/procurementDocumentStorage';
import { asegurarAlmacenObra } from '@/lib/almacen/ubicacionesInventario';
import {
  asegurarMaterialDesdeCatalogoBase,
  listarCatalogoBase,
  type ItemCatalogoBase,
} from '@/lib/compras/catalogoBase';
import { crearMaterialParaLineaCompra } from '@/lib/almacen/resolverMaterialParaCompra';
import { resolverEntidadIdDesdeProyecto } from '@/lib/contabilidad/resolverEntidadProyecto';
import { extraerPlacaDesdeFotoTanque } from '@/lib/telegram/extractAguaGemini';
import { getGeminiApiKey } from '@/lib/gemini/client';
import { answerCallbackQuery, sendTelegramMessage } from '@/lib/telegram/botApi';
import {
  getTelegramEstado,
  setTelegramContexto,
  type TelegramEstado,
} from '@/lib/telegram/estados';
import {
  MENSAJE_SIN_OBRA_DEPOSITARIO,
  alcanceObrasDepositarioParaChat,
  exigirObraPermitidaDepositario,
  filtrarUbicacionesPorAlcanceDepositario,
} from '@/lib/telegram/obrasDepositarioTelegram';
import { registrarViajeGranel } from '@/lib/camiones-granel/registrarViajeGranel';
import { buscarViajeGranelDuplicado } from '@/lib/camiones-granel/dedupViajeGranel';
import { normalizarPlaca, placaValida, redondearM3 } from '@/lib/camiones-granel/normalizarPlaca';

export const PREFIX_CAMION_GRANEL = 'cmg:';
export const CONTEXTO_CAMION_GRANEL = 'camion_granel' as const;

const PAGE_SIZE = 8;

export type PasoCamionGranel =
  | 'almacen'
  | 'foto_placa'
  | 'confirmar_placa'
  | 'foto_camion'
  | 'foto_material'
  | 'material'
  | 'material_nuevo'
  | 'm3'
  | 'proveedor'
  | 'confirmar'
  | 'duplicado';

export type MetadataCamionGranel = {
  flujo?: 'camion_granel';
  paso?: PasoCamionGranel;
  idempotency_key?: string;
  ubicacion_id?: string;
  ubicacion_nombre?: string;
  proyecto_nombre?: string;
  entidad_id?: string;
  foto_placa_path?: string;
  foto_camion_path?: string;
  foto_material_path?: string;
  placa?: string;
  placa_ia?: string | null;
  camion_id?: string;
  capacidad_m3?: number | null;
  material_id?: string;
  material_nombre?: string;
  material_page?: number;
  m3?: number;
  proveedor_nombre?: string;
  proveedor_sugerido?: string;
  override_duplicado?: boolean;
};

export function esCallbackCamionGranel(data: string): boolean {
  return data.startsWith(PREFIX_CAMION_GRANEL);
}

export function esFlujoCamionGranel(estado: TelegramEstado): boolean {
  return (
    estado.contexto === CONTEXTO_CAMION_GRANEL ||
    String((estado.metadata as MetadataCamionGranel | undefined)?.flujo) === 'camion_granel'
  );
}

function meta(estado: TelegramEstado): MetadataCamionGranel {
  return (estado.metadata ?? {}) as MetadataCamionGranel;
}

function escHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function truncar(s: string, max = 32): string {
  const t = s.trim();
  return t.length <= max ? t : `${t.slice(0, max - 1)}…`;
}

async function patchMeta(
  supabase: SupabaseClient,
  chatId: string,
  estado: TelegramEstado,
  extra: Partial<MetadataCamionGranel> & { proyecto_id?: string | null },
): Promise<TelegramEstado> {
  const { proyecto_id, ...rest } = extra;
  return setTelegramContexto(supabase, chatId, {
    contexto: CONTEXTO_CAMION_GRANEL,
    ...(proyecto_id !== undefined ? { proyecto_id } : {}),
    metadata: { ...meta(estado), flujo: 'camion_granel', ...rest },
  });
}

type AlmacenOpcion = {
  id: string;
  nombre: string;
  proyectoId: string;
  proyectoNombre: string;
};

async function listarAlmacenesPermitidos(
  supabase: SupabaseClient,
  chatId: string,
): Promise<{ almacenes: AlmacenOpcion[]; vacioDepositario: boolean }> {
  const alcance = await alcanceObrasDepositarioParaChat(supabase, chatId);
  const { data: proyectos } = await supabase
    .from('ci_proyectos')
    .select('id, nombre')
    .or('obra_estado_legacy.is.null,obra_estado_legacy.eq.activa')
    .limit(400);
  const obras = (proyectos ?? []).map((p) => ({
    id: String(p.id),
    nombre: String(p.nombre ?? 'Obra').trim() || 'Obra',
  }));
  const permitidas =
    alcance === null || alcance === 'todas' ? obras : obras.filter((o) => alcance.has(o.id));
  if (!permitidas.length) {
    return {
      almacenes: [],
      vacioDepositario: alcance !== null && alcance !== 'todas',
    };
  }

  for (const obra of permitidas.slice(0, 40)) {
    try {
      await asegurarAlmacenObra(supabase, obra.id, obra.nombre);
    } catch {
      /* el picker sigue con lo que haya */
    }
  }

  const { data: ubis } = await supabase
    .from('inv_ubicaciones')
    .select('id, nombre, ci_proyecto_id, tipo, activo')
    .eq('activo', true)
    .in('tipo', ['almacen_central', 'almacen_movil'])
    .limit(800);

  const nombres = new Map(permitidas.map((o) => [o.id, o.nombre]));
  const idsPermitidos = new Set(permitidas.map((o) => o.id));
  const almacenes: AlmacenOpcion[] = [];
  for (const u of ubis ?? []) {
    const proyectoId = String((u as { ci_proyecto_id?: string | null }).ci_proyecto_id ?? '').trim();
    if (!proyectoId || !idsPermitidos.has(proyectoId)) continue;
    almacenes.push({
      id: String(u.id),
      nombre: String(u.nombre ?? 'Almacén').trim() || 'Almacén',
      proyectoId,
      proyectoNombre: nombres.get(proyectoId) ?? 'Obra',
    });
  }
  const filtrados = filtrarUbicacionesPorAlcanceDepositario(
    almacenes.map((a) => ({ ...a, ci_proyecto_id: a.proyectoId })),
    alcance,
  );
  const byId = new Map(almacenes.map((a) => [a.id, a]));
  return {
    almacenes: filtrados
      .map((f) => byId.get(String((f as { id: string }).id)))
      .filter((a): a is AlmacenOpcion => Boolean(a))
      .sort((a, b) =>
        a.proyectoNombre.localeCompare(b.proyectoNombre, 'es') || a.nombre.localeCompare(b.nombre, 'es'),
      ),
    vacioDepositario: false,
  };
}

async function enviarPickerAlmacen(
  supabase: SupabaseClient,
  chatId: string,
  page = 0,
): Promise<void> {
  const { almacenes, vacioDepositario } = await listarAlmacenesPermitidos(supabase, chatId);
  if (!almacenes.length) {
    await sendTelegramMessage(
      chatId,
      vacioDepositario
        ? MENSAJE_SIN_OBRA_DEPOSITARIO
        : '⚠️ No hay almacenes de obra disponibles. Crea o activa un almacén en la app.',
      { parse_mode: 'HTML' },
    );
    return;
  }
  if (almacenes.length === 1) {
    const unico = almacenes[0]!;
    await aplicarAlmacen(supabase, chatId, unico, await getTelegramEstado(supabase, chatId));
    return;
  }
  const totalPages = Math.max(1, Math.ceil(almacenes.length / PAGE_SIZE));
  const safePage = Math.min(Math.max(0, page), totalPages - 1);
  const slice = almacenes.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);
  const rows: Array<Array<{ text: string; callback_data: string }>> = slice.map((a) => [
    {
      text: truncar(`${a.proyectoNombre} · ${a.nombre}`, 40),
      callback_data: `${PREFIX_CAMION_GRANEL}ubi:${a.id}`,
    },
  ]);
  if (totalPages > 1) {
    const nav: Array<{ text: string; callback_data: string }> = [];
    if (safePage > 0) nav.push({ text: '◀', callback_data: `${PREFIX_CAMION_GRANEL}ubp:${safePage - 1}` });
    nav.push({
      text: `${safePage + 1}/${totalPages}`,
      callback_data: `${PREFIX_CAMION_GRANEL}ubp:${safePage}`,
    });
    if (safePage < totalPages - 1) {
      nav.push({ text: '▶', callback_data: `${PREFIX_CAMION_GRANEL}ubp:${safePage + 1}` });
    }
    rows.push(nav);
  }
  await sendTelegramMessage(
    chatId,
    '🚛 <b>Camión a granel</b>\n\n1️⃣ Elige el <b>almacén de tu obra</b> donde descarga el camión:',
    { parse_mode: 'HTML', reply_markup: { inline_keyboard: rows } },
  );
}

async function aplicarAlmacen(
  supabase: SupabaseClient,
  chatId: string,
  almacen: AlmacenOpcion,
  estado: TelegramEstado,
): Promise<void> {
  if (!(await exigirObraPermitidaDepositario(supabase, chatId, almacen.proyectoId))) return;
  const entidadId = await resolverEntidadIdDesdeProyecto(supabase, almacen.proyectoId);
  const key = meta(estado).idempotency_key?.trim() || crypto.randomUUID();
  await patchMeta(supabase, chatId, estado, {
    paso: 'foto_placa',
    proyecto_id: almacen.proyectoId,
    ubicacion_id: almacen.id,
    ubicacion_nombre: almacen.nombre,
    proyecto_nombre: almacen.proyectoNombre,
    entidad_id: entidadId ?? undefined,
    idempotency_key: key,
  });
  await sendTelegramMessage(
    chatId,
    `✅ Almacén: <b>${escHtml(almacen.nombre)}</b> · ${escHtml(almacen.proyectoNombre)}\n\n` +
      '2️⃣ Envía la <b>foto de la placa</b> del camión (obligatoria).',
    { parse_mode: 'HTML' },
  );
}

export async function manejarComandoCamionGranelTelegram(
  supabase: SupabaseClient,
  chatId: string,
): Promise<void> {
  await setTelegramContexto(supabase, chatId, {
    contexto: CONTEXTO_CAMION_GRANEL,
    proyecto_id: null,
    pending_factura_id: null,
    metadata: { flujo: 'camion_granel', paso: 'almacen', idempotency_key: crypto.randomUUID() },
    reemplazarMetadata: true,
  });
  await enviarPickerAlmacen(supabase, chatId, 0);
}

type MaterialOpcion = {
  kind: 'base' | 'inventario';
  id: string;
  nombre: string;
  unidad: string;
};

function esM3(unidad: string): boolean {
  return /^m\s*3$|^m³$/i.test(unidad.trim().replace('³', '3'));
}

async function listarMaterialesGranel(
  supabase: SupabaseClient,
  proyectoId: string,
): Promise<MaterialOpcion[]> {
  const catalogo = await listarCatalogoBase(supabase);
  const m3Base = catalogo.filter((i) => i.unidad.toUpperCase() === 'M3');
  const agregados = m3Base.filter((i) => i.categoria_orden === 2);
  const otros = m3Base.filter((i) => i.categoria_orden !== 2);
  const ordenados = [...agregados, ...otros];
  const out: MaterialOpcion[] = ordenados.map((i) => ({
    kind: 'base',
    id: i.id,
    nombre: i.nombre,
    unidad: i.unidad,
  }));
  const seen = new Set(ordenados.map((i) => i.nombre.trim().toLowerCase()));

  const entidadId = await resolverEntidadIdDesdeProyecto(supabase, proyectoId);
  let q = supabase.from('global_inventory').select('id,name,unit').neq('is_active', false).limit(800);
  q = entidadId ? q.eq('entidad_id', entidadId) : q.eq('proyecto_id', proyectoId);
  const { data } = await q;
  for (const row of data ?? []) {
    const unidad = String(row.unit ?? 'UND');
    if (!esM3(unidad)) continue;
    const nombre = String(row.name ?? '').trim();
    if (!nombre || seen.has(nombre.toLowerCase())) continue;
    seen.add(nombre.toLowerCase());
    out.push({ kind: 'inventario', id: String(row.id), nombre, unidad });
  }
  return out;
}

async function enviarPickerMaterial(
  supabase: SupabaseClient,
  chatId: string,
  proyectoId: string,
  page = 0,
): Promise<void> {
  const items = await listarMaterialesGranel(supabase, proyectoId);
  const totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const safePage = Math.min(Math.max(0, page), totalPages - 1);
  const slice = items.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);
  const rows: Array<Array<{ text: string; callback_data: string }>> = slice.map((i) => [
    {
      text: truncar(`${i.nombre} (m³)`, 40),
      callback_data: `${PREFIX_CAMION_GRANEL}${i.kind === 'base' ? 'mcb' : 'mgi'}:${i.id}`,
    },
  ]);
  rows.push([{ text: '➕ Nuevo material (m³)', callback_data: `${PREFIX_CAMION_GRANEL}mnew` }]);
  if (totalPages > 1) {
    const nav: Array<{ text: string; callback_data: string }> = [];
    if (safePage > 0) nav.push({ text: '◀', callback_data: `${PREFIX_CAMION_GRANEL}mp:${safePage - 1}` });
    nav.push({ text: `${safePage + 1}/${totalPages}`, callback_data: `${PREFIX_CAMION_GRANEL}mp:${safePage}` });
    if (safePage < totalPages - 1) {
      nav.push({ text: '▶', callback_data: `${PREFIX_CAMION_GRANEL}mp:${safePage + 1}` });
    }
    rows.push(nav);
  }
  await sendTelegramMessage(
    chatId,
    '5️⃣ Elige el <b>material a granel</b> (primero agregados en m³) o crea uno nuevo:',
    { parse_mode: 'HTML', reply_markup: { inline_keyboard: rows } },
  );
}

async function cargarCamionConocido(
  supabase: SupabaseClient,
  placa: string,
): Promise<{ capacidad: number | null; proveedor: string; id: string | null }> {
  const { data } = await supabase
    .from('ci_camiones_granel')
    .select('id, capacidad_habitual_m3, proveedor_sugerido')
    .eq('placa', placa)
    .maybeSingle();
  if (!data) return { capacidad: null, proveedor: '', id: null };
  const cap = Number(data.capacidad_habitual_m3);
  return {
    id: String(data.id),
    capacidad: Number.isFinite(cap) && cap > 0 ? cap : null,
    proveedor: String(data.proveedor_sugerido ?? '').trim(),
  };
}

async function subirFotoViaje(
  supabase: SupabaseClient,
  key: string,
  etiqueta: 'placa' | 'camion' | 'material',
  buffer: Buffer,
  mimeType: string,
  ext: string,
): Promise<string> {
  const storagePath = `camiones-granel/${key}/${Date.now()}-${etiqueta}.${ext || 'jpg'}`;
  const { error } = await supabase.storage
    .from(PROCUREMENT_DOCUMENTS_BUCKET)
    .upload(storagePath, buffer, { contentType: mimeType || 'image/jpeg', upsert: true });
  if (error) throw new Error(error.message);
  return storagePath;
}

async function pedirM3(
  supabase: SupabaseClient,
  chatId: string,
  estado: TelegramEstado,
): Promise<void> {
  const m = meta(estado);
  const cap = m.capacidad_m3 != null && m.capacidad_m3 > 0 ? redondearM3(m.capacidad_m3) : null;
  const botones = cap
    ? [[{ text: `Usar ${cap} m³ (capacidad)`, callback_data: `${PREFIX_CAMION_GRANEL}m3def` }]]
    : [];
  await sendTelegramMessage(
    chatId,
    cap
      ? `6️⃣ ¿Cuántos <b>m³</b> trajo el camión?\nCapacidad habitual: <b>${cap} m³</b>. Confirma o escribe otro número.`
      : '6️⃣ Escribe los <b>m³</b> que trajo el camión (ej. <code>12</code> o <code>8.5</code>).',
    { parse_mode: 'HTML', reply_markup: botones.length ? { inline_keyboard: botones } : undefined },
  );
}

async function pedirProveedor(
  supabase: SupabaseClient,
  chatId: string,
  estado: TelegramEstado,
): Promise<void> {
  const sugerido = meta(estado).proveedor_sugerido?.trim();
  const botones = sugerido
    ? [[{ text: `Usar ${truncar(sugerido, 28)}`, callback_data: `${PREFIX_CAMION_GRANEL}provok` }]]
    : [];
  await sendTelegramMessage(
    chatId,
    sugerido
      ? `7️⃣ Proveedor sugerido: <b>${escHtml(sugerido)}</b>\nConfirma o escribe otro nombre.`
      : '7️⃣ Escribe el <b>proveedor</b> (cantera / arenero).',
    { parse_mode: 'HTML', reply_markup: botones.length ? { inline_keyboard: botones } : undefined },
  );
}

async function enviarResumen(
  supabase: SupabaseClient,
  chatId: string,
  estado: TelegramEstado,
): Promise<void> {
  const m = meta(estado);
  const texto =
    '📋 <b>Confirmar viaje a granel</b>\n\n' +
    `🏗 Obra: ${escHtml(m.proyecto_nombre ?? '—')}\n` +
    `🏭 Almacén: ${escHtml(m.ubicacion_nombre ?? '—')}\n` +
    `🚛 Placa: <b>${escHtml(m.placa ?? '—')}</b>\n` +
    `📦 Material: ${escHtml(m.material_nombre ?? '—')}\n` +
    `📐 ${m.m3 ?? '—'} m³\n` +
    `🏢 Proveedor: ${escHtml(m.proveedor_nombre ?? '—')}\n\n` +
    '📷 3 fotos listas (placa, camión, material).\n' +
    '<i>Al confirmar entra el stock una sola vez y se crea la compra provisional. Una factura de varios viajes se vincula después, sin volver a sumar stock.</i>';
  await sendTelegramMessage(chatId, texto, {
    parse_mode: 'HTML',
    reply_markup: {
      inline_keyboard: [[{ text: '✅ Registrar viaje', callback_data: `${PREFIX_CAMION_GRANEL}ok` }]],
    },
  });
}

async function ejecutarRegistro(
  supabase: SupabaseClient,
  chatId: string,
  estado: TelegramEstado,
  override: boolean,
): Promise<void> {
  const m = meta(estado);
  const proyectoId = estado.proyecto_id;
  if (!proyectoId || !m.ubicacion_id || !m.placa || !m.material_id || !m.m3 || !m.idempotency_key) {
    await sendTelegramMessage(chatId, '❌ Faltan datos. Use <code>/camion</code> y empiece de nuevo.', {
      parse_mode: 'HTML',
    });
    return;
  }
  if (!(await exigirObraPermitidaDepositario(supabase, chatId, proyectoId))) return;

  if (!override) {
    const dup = await buscarViajeGranelDuplicado(supabase, {
      proyectoId,
      placa: m.placa,
      materialId: m.material_id,
      m3: m.m3,
    });
    if (dup) {
      await patchMeta(supabase, chatId, estado, { paso: 'duplicado' });
      await sendTelegramMessage(
        chatId,
        '⚠️ <b>Posible duplicado</b>\n\n' +
          `Ya hay un viaje igual (placa ${escHtml(m.placa)}, ${escHtml(m.material_nombre ?? 'material')}, ${m.m3} m³) en los últimos 10 minutos.\n\n` +
          'Si es <b>otro viaje</b> (el mismo camión volvió), confirma. Si fue un toque doble, cancela.',
        {
          parse_mode: 'HTML',
          reply_markup: {
            inline_keyboard: [
              [{ text: '✅ Es otro viaje', callback_data: `${PREFIX_CAMION_GRANEL}dup` }],
              [{ text: '↩️ Cancelar', callback_data: `${PREFIX_CAMION_GRANEL}can` }],
            ],
          },
        },
      );
      return;
    }
  }

  const result = await registrarViajeGranel(supabase, {
    proyectoId,
    ubicacionId: m.ubicacion_id,
    placa: m.placa,
    materialId: m.material_id,
    materialNombre: m.material_nombre ?? 'Material a granel',
    m3: m.m3,
    proveedorNombre: m.proveedor_nombre ?? '',
    fotoPlacaPath: m.foto_placa_path ?? '',
    fotoCamionPath: m.foto_camion_path ?? '',
    fotoMaterialPath: m.foto_material_path ?? '',
    idempotencyKey: m.idempotency_key,
    createdBy: chatId,
    chatId,
    capacidadHabitualM3: m.capacidad_m3 ?? m.m3,
    overrideDuplicado: override,
  });

  if (!result.ok) {
    if (result.duplicado) {
      await patchMeta(supabase, chatId, estado, { paso: 'duplicado' });
      await sendTelegramMessage(
        chatId,
        `⚠️ ${escHtml(result.error)}\n\nSi es otro viaje, confirma.`,
        {
          parse_mode: 'HTML',
          reply_markup: {
            inline_keyboard: [
              [{ text: '✅ Es otro viaje', callback_data: `${PREFIX_CAMION_GRANEL}dup` }],
              [{ text: '↩️ Cancelar', callback_data: `${PREFIX_CAMION_GRANEL}can` }],
            ],
          },
        },
      );
      return;
    }
    await sendTelegramMessage(chatId, `❌ ${escHtml(result.error)}`, { parse_mode: 'HTML' });
    return;
  }

  await setTelegramContexto(supabase, chatId, {
    contexto: 'menu',
    proyecto_id: null,
    metadata: {},
    reemplazarMetadata: true,
  });
  await sendTelegramMessage(
    chatId,
    result.yaExistia
      ? '✅ Este viaje ya estaba registrado (misma clave). El stock no se duplicó.'
      : `✅ <b>Viaje registrado</b>\n🚛 ${escHtml(m.placa ?? '')} · ${escHtml(m.material_nombre ?? '')} · <b>${m.m3} m³</b>\n` +
        '📦 Stock en almacén + compra provisional.\n' +
        'La factura de varios viajes se vincula después, sin volver a sumar stock.',
    { parse_mode: 'HTML' },
  );
}

async function aplicarMaterialInventario(
  supabase: SupabaseClient,
  chatId: string,
  estado: TelegramEstado,
  materialId: string,
  nombre: string,
): Promise<void> {
  await patchMeta(supabase, chatId, estado, {
    paso: 'm3',
    material_id: materialId,
    material_nombre: nombre,
  });
  await sendTelegramMessage(chatId, `✅ Material: <b>${escHtml(nombre)}</b> (m³)`, { parse_mode: 'HTML' });
  await pedirM3(supabase, chatId, await getTelegramEstado(supabase, chatId));
}

export async function manejarCallbackCamionGranel(
  supabase: SupabaseClient,
  params: { chatId: string; callbackId: string; data: string },
): Promise<boolean> {
  if (!esCallbackCamionGranel(params.data)) return false;
  const estado = await getTelegramEstado(supabase, params.chatId);
  if (!esFlujoCamionGranel(estado)) {
    await answerCallbackQuery(params.callbackId, 'El flujo ya no está activo. Use /camion.', true);
    return true;
  }
  const raw = params.data.slice(PREFIX_CAMION_GRANEL.length);
  const m = meta(estado);

  if (raw.startsWith('ubp:')) {
    await answerCallbackQuery(params.callbackId);
    await enviarPickerAlmacen(supabase, params.chatId, Number(raw.slice(4)) || 0);
    return true;
  }
  if (raw.startsWith('ubi:')) {
    const id = raw.slice(4);
    const { almacenes } = await listarAlmacenesPermitidos(supabase, params.chatId);
    const hit = almacenes.find((a) => a.id === id);
    if (!hit) {
      await answerCallbackQuery(params.callbackId, 'Almacén no disponible', true);
      return true;
    }
    await answerCallbackQuery(params.callbackId, hit.nombre);
    await aplicarAlmacen(supabase, params.chatId, hit, estado);
    return true;
  }
  if (raw === 'okpl') {
    const placa = normalizarPlaca(m.placa ?? m.placa_ia ?? '');
    if (!placaValida(placa)) {
      await answerCallbackQuery(params.callbackId, 'Placa inválida. Escríbala.', true);
      await patchMeta(supabase, params.chatId, estado, { paso: 'confirmar_placa' });
      await sendTelegramMessage(params.chatId, '✏️ Escribe la placa (ej. <code>ABC12D</code>).', {
        parse_mode: 'HTML',
      });
      return true;
    }
    await answerCallbackQuery(params.callbackId);
    const conocido = await cargarCamionConocido(supabase, placa);
    await patchMeta(supabase, params.chatId, estado, {
      paso: 'foto_camion',
      placa,
      camion_id: conocido.id ?? undefined,
      capacidad_m3: conocido.capacidad,
      proveedor_sugerido: conocido.proveedor || undefined,
    });
    const extra = conocido.id
      ? `\nCamión conocido: ${conocido.capacidad ? `${conocido.capacidad} m³` : 'sin capacidad'} · ${conocido.proveedor || 'sin proveedor'}.`
      : '';
    await sendTelegramMessage(
      params.chatId,
      `✅ Placa: <b>${escHtml(placa)}</b>${escHtml(extra)}\n\n3️⃣ Envía la <b>foto del camión</b> (obligatoria).`,
      { parse_mode: 'HTML' },
    );
    return true;
  }
  if (raw === 'edpl') {
    await answerCallbackQuery(params.callbackId);
    await patchMeta(supabase, params.chatId, estado, { paso: 'confirmar_placa' });
    await sendTelegramMessage(params.chatId, '✏️ Escribe la placa correcta (ej. <code>ABC12D</code>).', {
      parse_mode: 'HTML',
    });
    return true;
  }
  if (raw.startsWith('mp:')) {
    await answerCallbackQuery(params.callbackId);
    if (!estado.proyecto_id) return true;
    await enviarPickerMaterial(supabase, params.chatId, estado.proyecto_id, Number(raw.slice(3)) || 0);
    return true;
  }
  if (raw === 'mnew') {
    await answerCallbackQuery(params.callbackId);
    await patchMeta(supabase, params.chatId, estado, { paso: 'material_nuevo' });
    await sendTelegramMessage(
      params.chatId,
      '✏️ Escribe el <b>nombre del material nuevo</b>. Se creará en m³.',
      { parse_mode: 'HTML' },
    );
    return true;
  }
  if (raw.startsWith('mcb:') || raw.startsWith('mgi:')) {
    const esBase = raw.startsWith('mcb:');
    const id = raw.slice(4);
    await answerCallbackQuery(params.callbackId);
    if (!estado.proyecto_id) return true;
    if (esBase) {
      const items = await listarCatalogoBase(supabase);
      const item: ItemCatalogoBase | undefined = items.find((i) => i.id === id);
      if (!item) {
        await sendTelegramMessage(params.chatId, '⚠️ Material del catálogo no encontrado.', {
          parse_mode: 'HTML',
        });
        return true;
      }
      const entidadId = await resolverEntidadIdDesdeProyecto(supabase, estado.proyecto_id);
      const mat = await asegurarMaterialDesdeCatalogoBase(supabase, item, {
        proyectoId: estado.proyecto_id,
        entidadId,
      });
      if (!mat) {
        await sendTelegramMessage(params.chatId, '❌ No se pudo crear/encontrar el material en el catálogo de la obra.', {
          parse_mode: 'HTML',
        });
        return true;
      }
      await aplicarMaterialInventario(supabase, params.chatId, estado, mat.id, mat.name);
      return true;
    }
    const { data } = await supabase.from('global_inventory').select('id,name,unit').eq('id', id).maybeSingle();
    if (!data) {
      await sendTelegramMessage(params.chatId, '⚠️ Material no encontrado.', { parse_mode: 'HTML' });
      return true;
    }
    await aplicarMaterialInventario(
      supabase,
      params.chatId,
      estado,
      String(data.id),
      String(data.name ?? 'Material'),
    );
    return true;
  }
  if (raw === 'm3def') {
    const cap = m.capacidad_m3 != null ? redondearM3(m.capacidad_m3) : 0;
    if (!(cap > 0)) {
      await answerCallbackQuery(params.callbackId, 'Escriba los m³', true);
      return true;
    }
    await answerCallbackQuery(params.callbackId);
    await patchMeta(supabase, params.chatId, estado, { paso: 'proveedor', m3: cap });
    await pedirProveedor(supabase, params.chatId, await getTelegramEstado(supabase, params.chatId));
    return true;
  }
  if (raw === 'provok') {
    const nombre = m.proveedor_sugerido?.trim();
    if (!nombre) {
      await answerCallbackQuery(params.callbackId, 'Escriba el proveedor', true);
      return true;
    }
    await answerCallbackQuery(params.callbackId);
    await patchMeta(supabase, params.chatId, estado, { paso: 'confirmar', proveedor_nombre: nombre });
    await enviarResumen(supabase, params.chatId, await getTelegramEstado(supabase, params.chatId));
    return true;
  }
  if (raw === 'ok') {
    await answerCallbackQuery(params.callbackId);
    await ejecutarRegistro(supabase, params.chatId, estado, Boolean(m.override_duplicado));
    return true;
  }
  if (raw === 'dup') {
    await answerCallbackQuery(params.callbackId);
    await patchMeta(supabase, params.chatId, estado, { override_duplicado: true, paso: 'confirmar' });
    await ejecutarRegistro(supabase, params.chatId, await getTelegramEstado(supabase, params.chatId), true);
    return true;
  }
  if (raw === 'can') {
    await answerCallbackQuery(params.callbackId);
    await setTelegramContexto(supabase, params.chatId, {
      contexto: 'menu',
      proyecto_id: null,
      metadata: {},
      reemplazarMetadata: true,
    });
    await sendTelegramMessage(params.chatId, '↩️ Viaje cancelado. Use <code>/camion</code> si quiere registrar otro.', {
      parse_mode: 'HTML',
    });
    return true;
  }

  await answerCallbackQuery(params.callbackId);
  return true;
}

export async function manejarTextoCamionGranel(
  supabase: SupabaseClient,
  chatId: string,
  texto: string,
): Promise<boolean> {
  const estado = await getTelegramEstado(supabase, chatId);
  if (!esFlujoCamionGranel(estado)) return false;
  const m = meta(estado);
  const paso = m.paso;
  const t = texto.trim();
  if (!t) return true;

  if (paso === 'confirmar_placa') {
    const placa = normalizarPlaca(t);
    if (!placaValida(placa)) {
      await sendTelegramMessage(
        chatId,
        '❌ Placa inválida. Use 4 a 12 letras o números (ej. <code>ABC12D</code>).',
        { parse_mode: 'HTML' },
      );
      return true;
    }
    const conocido = await cargarCamionConocido(supabase, placa);
    await patchMeta(supabase, chatId, estado, {
      paso: 'foto_camion',
      placa,
      camion_id: conocido.id ?? undefined,
      capacidad_m3: conocido.capacidad,
      proveedor_sugerido: conocido.proveedor || undefined,
    });
    const extra = conocido.id
      ? `\nCamión conocido: ${conocido.capacidad ? `${conocido.capacidad} m³` : 'sin capacidad'} · ${conocido.proveedor || 'sin proveedor'}.`
      : '';
    await sendTelegramMessage(
      chatId,
      `✅ Placa: <b>${escHtml(placa)}</b>${escHtml(extra)}\n\n3️⃣ Envía la <b>foto del camión</b> (obligatoria).`,
      { parse_mode: 'HTML' },
    );
    return true;
  }

  if (paso === 'material_nuevo') {
    if (t.length < 3) {
      await sendTelegramMessage(chatId, '❌ El nombre es muy corto. Escriba el material (mín. 3 letras).', {
        parse_mode: 'HTML',
      });
      return true;
    }
    const proyectoId = estado.proyecto_id;
    if (!proyectoId) return true;
    const entidadId = await resolverEntidadIdDesdeProyecto(supabase, proyectoId);
    try {
      const id = await crearMaterialParaLineaCompra(supabase, {
        descripcion: t,
        unidad: 'M3',
        precio_unitario: 0,
        fecha: new Date().toISOString().slice(0, 10),
        proyectoId,
        entidadId,
      });
      await aplicarMaterialInventario(supabase, chatId, estado, id, t.trim());
    } catch (e) {
      await sendTelegramMessage(
        chatId,
        `❌ No se pudo crear el material: ${escHtml(e instanceof Error ? e.message : 'error')}`,
        { parse_mode: 'HTML' },
      );
    }
    return true;
  }

  if (paso === 'm3') {
    const n = Number(t.replace(',', '.').replace(/[^\d.]/g, ''));
    if (!Number.isFinite(n) || n <= 0) {
      await sendTelegramMessage(chatId, '❌ Escribe un número de m³ (ej. <code>12</code> o <code>8.5</code>).', {
        parse_mode: 'HTML',
      });
      return true;
    }
    await patchMeta(supabase, chatId, estado, { paso: 'proveedor', m3: redondearM3(n) });
    await pedirProveedor(supabase, chatId, await getTelegramEstado(supabase, chatId));
    return true;
  }

  if (paso === 'proveedor') {
    if (t.length < 2) {
      await sendTelegramMessage(chatId, '❌ Escribe el nombre del proveedor.', { parse_mode: 'HTML' });
      return true;
    }
    await patchMeta(supabase, chatId, estado, { paso: 'confirmar', proveedor_nombre: t });
    await enviarResumen(supabase, chatId, await getTelegramEstado(supabase, chatId));
    return true;
  }

  if (paso === 'foto_placa' || paso === 'foto_camion' || paso === 'foto_material') {
    await sendTelegramMessage(chatId, '📷 En este paso hace falta una <b>foto</b>, no texto.', {
      parse_mode: 'HTML',
    });
    return true;
  }

  return true;
}

export async function manejarFotoCamionGranel(params: {
  supabase: SupabaseClient;
  chatId: string;
  buffer: Buffer;
  mimeType: string;
  ext: string;
}): Promise<boolean> {
  const estado = await getTelegramEstado(params.supabase, params.chatId);
  if (!esFlujoCamionGranel(estado)) return false;
  const m = meta(estado);
  const key = m.idempotency_key?.trim() || crypto.randomUUID();
  const paso = m.paso;

  try {
    if (paso === 'foto_placa') {
      const path = await subirFotoViaje(
        params.supabase,
        key,
        'placa',
        params.buffer,
        params.mimeType,
        params.ext,
      );
      let placaIa: string | null = null;
      if (getGeminiApiKey()) {
        try {
          const ext = await extraerPlacaDesdeFotoTanque(params.buffer, params.mimeType);
          placaIa = ext.placa_vehiculo;
        } catch (err) {
          console.warn('[telegram /camion placa]', err);
        }
      }
      const placa = normalizarPlaca(placaIa);
      await patchMeta(params.supabase, params.chatId, estado, {
        paso: 'confirmar_placa',
        idempotency_key: key,
        foto_placa_path: path,
        placa_ia: placa,
        placa: placa ?? undefined,
      });
      if (placaValida(placa)) {
        await sendTelegramMessage(
          params.chatId,
          `📷 Placa leída: <b>${escHtml(placa)}</b>\n¿Es correcta?`,
          {
            parse_mode: 'HTML',
            reply_markup: {
              inline_keyboard: [
                [{ text: '✅ Confirmar placa', callback_data: `${PREFIX_CAMION_GRANEL}okpl` }],
                [{ text: '✏️ Corregir', callback_data: `${PREFIX_CAMION_GRANEL}edpl` }],
              ],
            },
          },
        );
      } else {
        await sendTelegramMessage(
          params.chatId,
          '📷 Foto de placa recibida. No se leyó con claridad. Escribe la placa (ej. <code>ABC12D</code>).',
          { parse_mode: 'HTML' },
        );
      }
      return true;
    }

    if (paso === 'foto_camion') {
      const path = await subirFotoViaje(
        params.supabase,
        key,
        'camion',
        params.buffer,
        params.mimeType,
        params.ext,
      );
      await patchMeta(params.supabase, params.chatId, estado, {
        paso: 'foto_material',
        foto_camion_path: path,
      });
      await sendTelegramMessage(
        params.chatId,
        '4️⃣ Envía la <b>foto del material</b> (arena, piedra, etc.). Obligatoria.',
        { parse_mode: 'HTML' },
      );
      return true;
    }

    if (paso === 'foto_material') {
      const path = await subirFotoViaje(
        params.supabase,
        key,
        'material',
        params.buffer,
        params.mimeType,
        params.ext,
      );
      await patchMeta(params.supabase, params.chatId, estado, {
        paso: 'material',
        foto_material_path: path,
      });
      if (!estado.proyecto_id) {
        await sendTelegramMessage(params.chatId, '⚠️ Falta la obra. Use <code>/camion</code>.', {
          parse_mode: 'HTML',
        });
        return true;
      }
      await enviarPickerMaterial(params.supabase, params.chatId, estado.proyecto_id, 0);
      return true;
    }

    await sendTelegramMessage(params.chatId, 'En este paso no hace falta foto. Siga las instrucciones.', {
      parse_mode: 'HTML',
    });
    return true;
  } catch (err) {
    const detalle = err instanceof Error ? err.message.slice(0, 160) : 'Error';
    await sendTelegramMessage(
      params.chatId,
      `❌ No se pudo guardar la foto: <code>${escHtml(detalle)}</code>`,
      { parse_mode: 'HTML' },
    );
    return true;
  }
}
