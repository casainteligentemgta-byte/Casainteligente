import type { SupabaseClient } from '@supabase/supabase-js';
import { assertUbicacionPerteneceAProyecto } from '@/lib/almacen/validarUbicacionProyecto';
import { sincronizarContabilidadDesdeRecepcionCampo } from '@/lib/contabilidad/sincronizarContabilidadDesdeRecepcionCampo';
import { resolverEntidadIdDesdeProyecto } from '@/lib/contabilidad/resolverEntidadProyecto';
import { resolverUsuarioAuthDesdeTelegram } from '@/lib/telegram/resolverUsuarioAuthTelegram';
import {
  buscarViajeGranelDuplicado,
  type ViajeGranelDedup,
} from '@/lib/camiones-granel/dedupViajeGranel';
import { normalizarPlaca, placaValida, redondearM3 } from '@/lib/camiones-granel/normalizarPlaca';
import { yyyymmddCaracasDesdeIso } from '@/lib/camiones-granel/fechaCaracas';

export const ORIGEN_VIAJE_GRANEL = 'Camión a granel';
export const TIPO_RECEPCION_VIAJE_GRANEL = 'nota_entrega' as const;

export type ParamsRegistrarViajeGranel = {
  proyectoId: string;
  ubicacionId: string;
  placa: string;
  materialId: string;
  materialNombre: string;
  m3: number;
  proveedorNombre: string;
  proveedorId?: string | null;
  fotoPlacaPath: string;
  fotoCamionPath: string;
  fotoMaterialPath: string;
  idempotencyKey: string;
  createdBy?: string | null;
  chatId?: string | null;
  capacidadHabitualM3?: number | null;
  overrideDuplicado?: boolean;
  fechaEmision?: string | null;
};

export type ResultadoRegistrarViajeGranel =
  | {
      ok: true;
      viajeId: string;
      recepcionCampoId: string;
      contabilidadCompraId: string | null;
      camionId: string;
      yaExistia: boolean;
    }
  | { ok: false; error: string; duplicado?: ViajeGranelDedup };

async function asegurarCamionGranel(
  supabase: SupabaseClient,
  params: {
    placa: string;
    capacidadHabitualM3?: number | null;
    proveedorNombre: string;
  },
): Promise<{ ok: true; camionId: string } | { ok: false; error: string }> {
  const { data: existente, error: selErr } = await supabase
    .from('ci_camiones_granel')
    .select('id, capacidad_habitual_m3, proveedor_sugerido')
    .eq('placa', params.placa)
    .maybeSingle();

  if (selErr && !/ci_camiones_granel|does not exist|schema cache/i.test(selErr.message ?? '')) {
    return { ok: false, error: selErr.message };
  }

  const now = new Date().toISOString();
  const capacidad =
    params.capacidadHabitualM3 != null && params.capacidadHabitualM3 > 0
      ? redondearM3(params.capacidadHabitualM3)
      : null;
  const proveedor = params.proveedorNombre.trim();

  if (existente?.id) {
    const patch: Record<string, unknown> = { updated_at: now };
    if (capacidad != null && Number(existente.capacidad_habitual_m3) !== capacidad) {
      patch.capacidad_habitual_m3 = capacidad;
    }
    if (proveedor && proveedor !== String(existente.proveedor_sugerido ?? '').trim()) {
      patch.proveedor_sugerido = proveedor;
    }
    if (Object.keys(patch).length > 1) {
      await supabase.from('ci_camiones_granel').update(patch).eq('id', existente.id);
    }
    return { ok: true, camionId: String(existente.id) };
  }

  const { data: creado, error: insErr } = await supabase
    .from('ci_camiones_granel')
    .insert({
      placa: params.placa,
      capacidad_habitual_m3: capacidad,
      proveedor_sugerido: proveedor,
      created_at: now,
      updated_at: now,
    })
    .select('id')
    .single();

  if (insErr || !creado?.id) {
    return { ok: false, error: insErr?.message ?? 'No se pudo guardar el camión.' };
  }
  return { ok: true, camionId: String(creado.id) };
}

function numDocViaje(placa: string, fechaIso: string): string {
  const ymd = yyyymmddCaracasDesdeIso(fechaIso) || fechaIso.replace(/-/g, '').slice(0, 8);
  return `CAM-${placa}-${ymd}`;
}

/**
 * Alta de un viaje a granel: 1 recepción de campo + 1 línea M3 + stock una sola vez
 * (RPC ci_registrar_ingreso_manual_campo) + compra provisional.
 */
export async function registrarViajeGranel(
  supabase: SupabaseClient,
  params: ParamsRegistrarViajeGranel,
): Promise<ResultadoRegistrarViajeGranel> {
  const placa = normalizarPlaca(params.placa);
  if (!placaValida(placa)) {
    return { ok: false, error: 'La placa no es válida. Use 4 a 12 letras o números.' };
  }
  const m3 = redondearM3(params.m3);
  if (!(m3 > 0)) {
    return { ok: false, error: 'Indique los m³ del viaje (mayor a 0).' };
  }
  const fotoPlaca = params.fotoPlacaPath.trim();
  const fotoCamion = params.fotoCamionPath.trim();
  const fotoMaterial = params.fotoMaterialPath.trim();
  if (!fotoPlaca || !fotoCamion || !fotoMaterial) {
    return { ok: false, error: 'Las tres fotos (placa, camión y material) son obligatorias.' };
  }
  const materialId = params.materialId.trim();
  const proyectoId = params.proyectoId.trim();
  const ubicacionId = params.ubicacionId.trim();
  const idempotencyKey = params.idempotencyKey.trim();
  if (!proyectoId || !ubicacionId || !materialId || !idempotencyKey) {
    return { ok: false, error: 'Faltan obra, almacén, material o clave de registro.' };
  }

  const { data: ya } = await supabase
    .from('ci_viajes_granel')
    .select('id, recepcion_campo_id, contabilidad_compra_id, camion_id')
    .eq('idempotency_key', idempotencyKey)
    .maybeSingle();
  if (ya?.id) {
    return {
      ok: true,
      viajeId: String(ya.id),
      recepcionCampoId: String(ya.recepcion_campo_id ?? ''),
      contabilidadCompraId: ya.contabilidad_compra_id ? String(ya.contabilidad_compra_id) : null,
      camionId: String(ya.camion_id ?? ''),
      yaExistia: true,
    };
  }

  if (!params.overrideDuplicado) {
    const duplicado = await buscarViajeGranelDuplicado(supabase, {
      proyectoId,
      placa,
      materialId,
      m3,
    });
    if (duplicado) {
      return {
        ok: false,
        error:
          'Ya hay un viaje igual (misma obra, placa, material y m³) en los últimos 10 minutos. Confirme si es otro viaje.',
        duplicado,
      };
    }
  }

  const ubiOk = await assertUbicacionPerteneceAProyecto(supabase, ubicacionId, proyectoId);
  if (!ubiOk.ok) return { ok: false, error: ubiOk.error };

  const camion = await asegurarCamionGranel(supabase, {
    placa,
    capacidadHabitualM3: params.capacidadHabitualM3 ?? m3,
    proveedorNombre: params.proveedorNombre,
  });
  if (!camion.ok) return camion;

  let usuarioId: string | null = null;
  if (params.chatId) {
    usuarioId = await resolverUsuarioAuthDesdeTelegram(supabase, params.chatId);
  }

  const fecha = params.fechaEmision?.trim() || new Date().toISOString().slice(0, 10);
  const proveedorNombre = params.proveedorNombre.trim() || 'Proveedor a granel';
  const numDoc = numDocViaje(placa, fecha);
  const materialNombre = params.materialNombre.trim() || 'Material a granel';

  const rpcArgs = {
    p_proyecto_id: proyectoId,
    p_ubicacion_id: ubicacionId,
    p_proveedor_id: params.proveedorId?.trim() || null,
    p_tipo: TIPO_RECEPCION_VIAJE_GRANEL,
    p_num_doc: numDoc,
    p_lineas: [
      {
        material_id: materialId,
        cantidad: m3,
        unidad: 'M3',
        descripcion: materialNombre,
        observaciones: `Origen: ${ORIGEN_VIAJE_GRANEL} · placa ${placa}`,
      },
    ],
    p_usuario_id: usuarioId,
    p_idempotency_key: idempotencyKey,
    p_proveedor_nombre: proveedorNombre,
    p_soporte_storage_path: fotoPlaca,
    p_soporte_file_name: 'placa.jpg',
    p_soporte_mime_type: 'image/jpeg',
  };

  const { data: recepcionIdRaw, error: rpcErr } = await supabase.rpc(
    'ci_registrar_ingreso_manual_campo',
    rpcArgs as never,
  );

  if (rpcErr) {
    return { ok: false, error: rpcErr.message ?? 'No se pudo registrar la recepción en campo.' };
  }
  const recepcionCampoId = String(recepcionIdRaw ?? '');
  if (!recepcionCampoId) {
    return { ok: false, error: 'No se obtuvo ID de recepción de campo.' };
  }

  await supabase
    .from('ci_recepciones_campo')
    .update({
      proveedor_nombre: proveedorNombre,
      observaciones: `${ORIGEN_VIAJE_GRANEL} · placa ${placa} · ${m3} m³`,
      soporte_storage_path: fotoPlaca,
    } as never)
    .eq('id', recepcionCampoId);

  const entidadId = await resolverEntidadIdDesdeProyecto(supabase, proyectoId);
  const sync = await sincronizarContabilidadDesdeRecepcionCampo(supabase, {
    recepcionCampoId,
    proyectoId,
    ubicacionId,
    entidadId,
    proveedorNombre,
    numDoc,
    tipoRecepcion: TIPO_RECEPCION_VIAJE_GRANEL,
    lineas: [
      {
        material_id: materialId,
        material_nombre: materialNombre,
        unidad: 'M3',
        cantidad: m3,
      },
    ],
    soporteStoragePath: fotoPlaca,
    fechaEmision: fecha,
  }).catch((e) => ({
    ok: false as const,
    error: e instanceof Error ? e.message : 'Error al sincronizar contabilidad',
  }));

  const contabilidadCompraId = sync.ok && !('sinContabilidad' in sync && sync.sinContabilidad)
    ? String(sync.compraId || '') || null
    : null;

  const { data: viaje, error: viajeErr } = await supabase
    .from('ci_viajes_granel')
    .insert({
      proyecto_id: proyectoId,
      ubicacion_id: ubicacionId,
      camion_id: camion.camionId,
      placa,
      material_id: materialId,
      material_nombre: materialNombre,
      m3,
      proveedor_nombre: proveedorNombre,
      proveedor_id: params.proveedorId?.trim() || null,
      foto_placa_path: fotoPlaca,
      foto_camion_path: fotoCamion,
      foto_material_path: fotoMaterial,
      recepcion_campo_id: recepcionCampoId,
      contabilidad_compra_id: contabilidadCompraId,
      stock_aplicado: true,
      override_duplicado: Boolean(params.overrideDuplicado),
      created_by: params.createdBy?.trim() || params.chatId?.trim() || null,
      idempotency_key: idempotencyKey,
      created_at: new Date().toISOString(),
    })
    .select('id')
    .single();

  if (viajeErr) {
    if (/duplicate|unique|idempotency/i.test(viajeErr.message ?? '')) {
      const { data: prev } = await supabase
        .from('ci_viajes_granel')
        .select('id, recepcion_campo_id, contabilidad_compra_id, camion_id')
        .eq('idempotency_key', idempotencyKey)
        .maybeSingle();
      if (prev?.id) {
        return {
          ok: true,
          viajeId: String(prev.id),
          recepcionCampoId: String(prev.recepcion_campo_id ?? recepcionCampoId),
          contabilidadCompraId: prev.contabilidad_compra_id
            ? String(prev.contabilidad_compra_id)
            : contabilidadCompraId,
          camionId: String(prev.camion_id ?? camion.camionId),
          yaExistia: true,
        };
      }
    }
    return { ok: false, error: viajeErr.message ?? 'No se pudo guardar el viaje.' };
  }

  return {
    ok: true,
    viajeId: String((viaje as { id: string }).id),
    recepcionCampoId,
    contabilidadCompraId,
    camionId: camion.camionId,
    yaExistia: false,
  };
}
