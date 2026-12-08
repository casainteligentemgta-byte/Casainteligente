import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { claveIdempotenciaRecepcionCampo, esUuid } from '@/lib/almacen/documentoRecepcionCampo';
import { resolverNumeroDocumentoRecepcionUnico } from '@/lib/almacen/numeroDocumentoInterno';
import {
  aplicarSalidaOrigenPrestamo,
  esTipoRecepcionPrestamo,
  etiquetaOrigenPrestamo,
  observacionesPrestamoRecepcion,
  persistirMetadatosPrestamoRecepcion,
} from '@/lib/almacen/prestamoRecepcionCampo';
import { limpiarBorradorRecepcionPorToken, obtenerBorradorRecepcionPorToken } from '@/lib/almacen/recepcionBorradorTelegram';
import type { PayloadRecepcionManualApi, TipoRecepcionCampo } from '@/lib/almacen/recepcionCampoTypes';
import { esFormaIngresoRecepcion } from '@/lib/almacen/formaIngresoRecepcion';
import { validarRequisitosNotaEntrega } from '@/lib/almacen/validarRecepcionCampoPayload';
import { assertUbicacionPerteneceAProyecto } from '@/lib/almacen/validarUbicacionProyecto';
import { sincronizarContabilidadDesdeRecepcionCampo } from '@/lib/contabilidad/sincronizarContabilidadDesdeRecepcionCampo';
import { marcarNotaPrecargadaIngresada } from '@/lib/almacen/notasPrecargadas';
import {
  buscarCompraDuplicadaParaRecepcion,
  registrarRecepcionEnlazadaACompra,
  tipoRecepcionConAntiduplicado,
} from '@/lib/contabilidad/duplicadoRecepcionNota';
import { actualizarProcuraDesdeRecepcionCampo } from '@/lib/procuras/actualizarProcuraDesdeRecepcion';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';

import { requireAlgunPermisoWeb } from '@/lib/auth/requirePermisoRoute';
export const dynamic = 'force-dynamic';

const TIPOS_VALIDOS = new Set(['nota_entrega', 'emergencia', 'factura_canal', 'prestamo']);
const PERMISOS_RECEPCION = ['almacen.ingreso', 'compra.registrar'] as const;

export async function POST(req: Request) {
  let body: PayloadRecepcionManualApi;
  try {
    body = (await req.json()) as PayloadRecepcionManualApi;
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }

  const proyectoId = body.proyecto_id?.trim() ?? '';
  const ubicacionId = body.ubicacion_id?.trim() ?? '';
  const tipo = body.tipo?.trim() ?? '';

  const acceso = await requireAlgunPermisoWeb(PERMISOS_RECEPCION, { proyectoId: proyectoId || null });
  if (!acceso.ok) return acceso.response;

  if (!esUuid(proyectoId) || !esUuid(ubicacionId)) {
    return NextResponse.json({ error: 'Proyecto y ubicación de ingreso son obligatorios.' }, { status: 400 });
  }
  if (!TIPOS_VALIDOS.has(tipo)) {
    return NextResponse.json({ error: 'Tipo de recepción inválido.' }, { status: 400 });
  }

  const lineasRaw = Array.isArray(body.lineas) ? body.lineas : [];
  const lineas = lineasRaw
    .map((l) => {
      const formaRaw = String(l.forma_ingreso ?? 'sin_nota').trim();
      const forma = esFormaIngresoRecepcion(formaRaw) ? formaRaw : 'sin_nota';
      return {
        material_id: String(l.material_id ?? '').trim(),
        cantidad: Number(l.cantidad),
        unidad: String(l.unidad ?? 'UND').trim() || 'UND',
        descripcion: String(l.descripcion ?? '').trim(),
        observaciones: String(l.observaciones ?? '').trim() || null,
        forma_ingreso: forma,
        soporte_storage_path: String(l.soporte_storage_path ?? '').trim() || null,
        soporte_file_name: String(l.soporte_file_name ?? '').trim() || null,
        soporte_mime_type: String(l.soporte_mime_type ?? '').trim() || null,
      };
    })
    .filter((l) => esUuid(l.material_id) && Number.isFinite(l.cantidad) && l.cantidad > 0);

  if (!lineas.length) {
    return NextResponse.json(
      { error: 'Agregue al menos un material con cantidad mayor a cero.' },
      { status: 400 },
    );
  }

  const proveedorId = body.proveedor_id?.trim();
  if (proveedorId && !esUuid(proveedorId)) {
    return NextResponse.json({ error: 'proveedor_id inválido.' }, { status: 400 });
  }

  const procuraId = body.procura_id?.trim() ?? '';
  if (procuraId && !esUuid(procuraId)) {
    return NextResponse.json({ error: 'procura_id inválido.' }, { status: 400 });
  }

  const origenPrestamoUbicacionId = String(body.origen_prestamo_ubicacion_id ?? '').trim();
  const origenPrestamoTexto = String(body.origen_prestamo_texto ?? '').trim();
  if (esTipoRecepcionPrestamo(tipo) && !origenPrestamoUbicacionId && !origenPrestamoTexto) {
    return NextResponse.json(
      { error: 'Indique el origen del préstamo (obra/almacén del sistema o un texto, p. ej. Juan Griego).' },
      { status: 400 },
    );
  }
  if (origenPrestamoUbicacionId && !esUuid(origenPrestamoUbicacionId)) {
    return NextResponse.json({ error: 'origen_prestamo_ubicacion_id inválido.' }, { status: 400 });
  }
  const soportePath = String(body.soporte_storage_path ?? '').trim();
  const requisitoNota = validarRequisitosNotaEntrega({
    tipo,
    proveedorNombre: String(body.proveedor_nombre ?? '').trim(),
    soportePath,
  });
  if (requisitoNota) {
    return NextResponse.json({ error: requisitoNota }, { status: 400 });
  }

  const auth = await createClient();
  const {
    data: { user },
  } = await auth.auth.getUser();

  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const supabase = admin.client;

  const ubiOk = await assertUbicacionPerteneceAProyecto(supabase, ubicacionId, proyectoId);
  if (!ubiOk.ok) {
    return NextResponse.json({ error: ubiOk.error }, { status: 400 });
  }

  const borradorToken = body.borrador_token?.trim();
  if (borradorToken) {
    try {
      const borrador = await obtenerBorradorRecepcionPorToken(supabase, borradorToken);
      if (borrador?.recepcion_registrada_id) {
        return NextResponse.json(
          {
            error: 'Esta recepción ya fue registrada desde Telegram o la app. No repita el ingreso.',
            recepcion_id: borrador.recepcion_registrada_id,
            ya_existia: true,
          },
          { status: 409 },
        );
      }
    } catch {
      /* continuar si no se puede leer borrador */
    }
  }

  const clave = claveIdempotenciaRecepcionCampo({
    recepcion_campo_idempotency_key: body.idempotency_key,
    recepcion_campo_token: borradorToken,
  });
  const precargaId = String(body.precarga_id ?? '').trim();
  const tipoRecepcion = tipo as TipoRecepcionCampo;
  const docResuelto = await resolverNumeroDocumentoRecepcionUnico(supabase, {
    tipo: tipoRecepcion,
    numDoc: String(body.num_doc ?? '').trim() || (esTipoRecepcionPrestamo(tipo) ? 'S/N' : 'S/N'),
    proyectoId,
  });

  let origenNombreUbicacion: string | null = null;
  if (origenPrestamoUbicacionId) {
    const { data: origenUbi } = await supabase
      .from('inv_ubicaciones')
      .select('nombre')
      .eq('id', origenPrestamoUbicacionId)
      .maybeSingle();
    origenNombreUbicacion =
      String((origenUbi as { nombre?: string } | null)?.nombre ?? '').trim() || null;
  }
  const origenLabel = etiquetaOrigenPrestamo({
    origenUbicacionNombre: origenNombreUbicacion,
    origenTexto: origenPrestamoTexto,
  });
  const proveedorNombre =
    String(body.proveedor_nombre ?? '').trim() ||
    (esTipoRecepcionPrestamo(tipo) ? `Préstamo · ${origenLabel}` : '');

  const rpcArgs = {
    p_proyecto_id: proyectoId,
    p_ubicacion_id: ubicacionId,
    p_proveedor_id: proveedorId || null,
    p_tipo: tipoRecepcion,
    p_num_doc: docResuelto.numDoc,
    p_lineas: lineas,
    p_usuario_id: user?.id ?? null,
    p_procura_id: procuraId || null,
    p_idempotency_key: clave.key,
    p_precarga_id: esUuid(precargaId) ? precargaId : null,
    p_proveedor_nombre: proveedorNombre || null,
    p_soporte_storage_path: soportePath || null,
    p_soporte_file_name: body.soporte_file_name?.trim() || null,
    p_soporte_mime_type: body.soporte_mime_type?.trim() || null,
  };

  // Antiduplicado: la misma entrega (nº de documento, proveedor y cantidades) ya ingresó stock
  // por otra vía (p. ej. la factura del comprador por el canal): se enlaza sin sumar stock.
  if (tipoRecepcionConAntiduplicado(tipo) && !docResuelto.generado) {
    const compraDuplicada = await buscarCompraDuplicadaParaRecepcion(supabase, {
      proyectoId,
      ubicacionId,
      numDoc: docResuelto.numDoc,
      proveedorNombre,
      proveedorId: proveedorId || null,
      lineas,
      idempotencyKey: clave.key,
    });
    if (compraDuplicada) {
      const enlazada = await registrarRecepcionEnlazadaACompra(supabase, {
        compra: compraDuplicada,
        proyectoId,
        ubicacionId,
        proveedorNombre: proveedorNombre || 'Proveedor',
        numDoc: docResuelto.numDoc,
        tipoRecepcion: tipo,
        soporteStoragePath: soportePath || null,
        observaciones: body.observaciones,
        idempotencyKey: clave.key,
        lineas: lineas.map((l) => ({
          material_id: l.material_id,
          cantidad: l.cantidad,
          unidad: l.unidad,
          descripcion: l.descripcion || 'Material',
        })),
      });
      if (!enlazada.ok) {
        return NextResponse.json({ error: enlazada.error }, { status: 400 });
      }
      if (esUuid(precargaId)) {
        try {
          await marcarNotaPrecargadaIngresada(supabase, precargaId, enlazada.recepcionId);
        } catch {
          /* no bloquear: la recepción ya quedó enlazada */
        }
      }
      if (borradorToken) {
        try {
          await limpiarBorradorRecepcionPorToken(supabase, borradorToken, enlazada.recepcionId);
        } catch {
          /* no bloquear */
        }
      }
      return NextResponse.json({
        ok: true,
        success: true,
        recepcion_id: enlazada.recepcionId,
        estado: 'registrado',
        num_doc: docResuelto.numDoc,
        documento_interno: false,
        lineas_registradas: lineas.length,
        duplicado_evitado: true,
        mensaje:
          `Esta entrega ya estaba registrada en la compra ${compraDuplicada.invoice_number}. ` +
          'Se enlazó la recepción a esa compra: no se sumó stock otra vez ni se creó otra compra.',
        contabilidad: { ok: true, compra_id: compraDuplicada.id, provisional: false },
      });
    }
  }

  let { data: recepcionId, error: rpcErr } = await supabase.rpc(
    'ci_registrar_ingreso_manual_campo',
    rpcArgs as never,
  );
  if (rpcErr && esTipoRecepcionPrestamo(tipo) && /tipo inválido|prestamo/i.test(rpcErr.message ?? '')) {
    const retry = await supabase.rpc('ci_registrar_ingreso_manual_campo', {
      ...rpcArgs,
      p_tipo: 'emergencia',
    } as never);
    recepcionId = retry.data;
    rpcErr = retry.error;
  }

  if (rpcErr) {
    const msg = rpcErr.message ?? 'Error al registrar ingreso';
    if (/does not exist|ci_registrar_ingreso_manual_campo/i.test(msg)) {
      return NextResponse.json(
        { error: 'RPC no disponible. Aplique migración 386_frm_idempotencia_ubicacion_bcv.sql.' },
        { status: 503 },
      );
    }
    return NextResponse.json({ error: msg }, { status: 400 });
  }

  const id = String(recepcionId ?? '');
  if (!id) {
    return NextResponse.json({ error: 'No se obtuvo ID de recepción.' }, { status: 500 });
  }

  const patch: Record<string, unknown> = {};
  if (proveedorNombre) patch.proveedor_nombre = proveedorNombre;
  if (body.soporte_storage_path?.trim()) {
    patch.soporte_storage_path = body.soporte_storage_path.trim();
    patch.soporte_file_name = body.soporte_file_name?.trim() || null;
    patch.soporte_mime_type = body.soporte_mime_type?.trim() || null;
  }
  if (body.observaciones?.trim()) patch.observaciones = body.observaciones.trim();

  if (Object.keys(patch).length > 0) {
    await supabase.from('ci_recepciones_campo').update(patch as never).eq('id', id);
  }

  if (borradorToken) {
    try {
      await limpiarBorradorRecepcionPorToken(supabase, borradorToken, id);
    } catch {
      /* no bloquear registro si falla limpieza del estado Telegram */
    }
  }

  let contabilidad: {
    ok: boolean;
    compra_id?: string;
    provisional?: boolean;
    error?: string;
    sync_pendiente?: boolean;
    reintentar_path?: string;
  } | undefined;

  const lineasConta = lineas.map((l) => ({
    material_id: l.material_id,
    material_nombre: l.descripcion || 'Material',
    unidad: l.unidad,
    cantidad: l.cantidad,
  }));

  let prestamo:
    | { origen: string; salida_pendiente: boolean; motivo?: string }
    | undefined;

  if (esTipoRecepcionPrestamo(tipo)) {
    const salida = await aplicarSalidaOrigenPrestamo(supabase, {
      origenUbicacionId: origenPrestamoUbicacionId || null,
      origenTexto: origenPrestamoTexto || origenLabel,
      destinoNombre: undefined,
      recepcionId: id,
      lineas,
    });
    const obsPrestamo = observacionesPrestamoRecepcion({
      origen: origenLabel,
      salidaPendiente: salida.pendiente,
      extra: body.observaciones,
    });
    await persistirMetadatosPrestamoRecepcion(supabase, {
      recepcionId: id,
      origenUbicacionId: origenPrestamoUbicacionId || null,
      origenTexto: origenPrestamoTexto || (origenPrestamoUbicacionId ? null : origenLabel),
      salidaPendiente: salida.pendiente,
      observaciones: obsPrestamo,
      numDoc: docResuelto.numDoc,
      numDocUsuario: docResuelto.numDocUsuario,
      documentoInterno: docResuelto.generado,
    });
    prestamo = {
      origen: origenLabel,
      salida_pendiente: salida.pendiente,
      ...(salida.pendiente ? { motivo: salida.motivo } : {}),
    };
    contabilidad = undefined;
  } else {
    const conta = await sincronizarContabilidadDesdeRecepcionCampo(supabase, {
      recepcionCampoId: id,
      proyectoId,
      ubicacionId,
      proveedorNombre: proveedorNombre || 'Proveedor',
      numDoc: docResuelto.numDoc,
      tipoRecepcion: tipoRecepcion,
      lineas: lineasConta,
      soporteStoragePath: body.soporte_storage_path?.trim() || null,
    });

    contabilidad = conta.ok
      ? { ok: true, compra_id: conta.compraId, provisional: conta.provisional }
      : {
          ok: false,
          error: conta.error,
          sync_pendiente: true,
          reintentar_path: `/api/almacen/recepcion/${id}/reintentar-contabilidad`,
        };
  }

  const procura = await actualizarProcuraDesdeRecepcionCampo(supabase, {
    recepcionId: id,
    procuraId: procuraId || null,
  });

  return NextResponse.json({
    ok: true,
    success: true,
    recepcion_id: id,
    estado: 'registrado',
    num_doc: docResuelto.numDoc,
    documento_interno: docResuelto.generado,
    lineas_registradas: lineas.length,
    ...(prestamo ? { prestamo } : {}),
    ...(contabilidad ? { contabilidad } : {}),
    ...(procura.actualizado || procura.error
      ? {
          procura: {
            actualizado: procura.actualizado,
            ticket: procura.ticket,
            estado: procura.estadoNuevo,
            cantidad_recibida: procura.cantidadRecibida,
            cantidad_solicitada: procura.cantidadSolicitada,
            telegram: procura.telegram,
            error: procura.error,
          },
        }
      : {}),
  });
}
