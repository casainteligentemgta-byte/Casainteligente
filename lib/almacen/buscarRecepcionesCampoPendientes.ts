import type { SupabaseClient } from '@supabase/supabase-js';

export type LineaRecepcionPendiente = {
  descripcion: string;
  cantidad: number | null;
  unidad: string | null;
};

export type RecepcionCampoPendienteConciliacion = {
  id: string;
  num_doc: string;
  tipo: string;
  proveedor_nombre: string;
  created_at: string;
  /** Materiales de la nota/emergencia, para comparar con la factura en la alerta. */
  lineas: LineaRecepcionPendiente[];
};

/** Líneas de las recepciones (descripción o nombre del material). Falla suave: sin líneas. */
export async function cargarLineasRecepcionesCampo(
  supabase: SupabaseClient,
  recepcionIds: string[],
): Promise<Map<string, LineaRecepcionPendiente[]>> {
  const out = new Map<string, LineaRecepcionPendiente[]>();
  const ids = recepcionIds.filter(Boolean);
  if (!ids.length) return out;

  const { data, error } = await supabase
    .from('ci_recepciones_campo_lineas')
    .select('recepcion_id,descripcion,cantidad,unidad,material_id,orden')
    .in('recepcion_id', ids)
    .order('orden', { ascending: true })
    .limit(500);
  if (error || !data) return out;

  const filas = data as {
    recepcion_id: string;
    descripcion: string | null;
    cantidad: number | string | null;
    unidad: string | null;
    material_id: string | null;
  }[];

  const sinDescripcion = Array.from(
    new Set(filas.filter((f) => !String(f.descripcion ?? '').trim() && f.material_id).map((f) => String(f.material_id))),
  );
  const nombres = new Map<string, string>();
  if (sinDescripcion.length) {
    const { data: mats } = await supabase
      .from('global_inventory')
      .select('id,name')
      .in('id', sinDescripcion);
    for (const m of (mats ?? []) as { id: string; name: string | null }[]) {
      nombres.set(String(m.id), String(m.name ?? ''));
    }
  }

  for (const f of filas) {
    const descripcion =
      String(f.descripcion ?? '').trim() || nombres.get(String(f.material_id ?? '')) || '';
    if (!descripcion) continue;
    const cantidad = f.cantidad == null || f.cantidad === '' ? null : Number(f.cantidad);
    const lista = out.get(String(f.recepcion_id)) ?? [];
    lista.push({
      descripcion,
      cantidad: Number.isFinite(cantidad) ? cantidad : null,
      unidad: f.unidad ?? null,
    });
    out.set(String(f.recepcion_id), lista);
  }
  return out;
}

export async function buscarRecepcionesCampoPendientes(
  supabase: SupabaseClient,
  params: {
    proyectoId: string;
    proveedorId?: string | null;
    proveedorNombre?: string | null;
  },
): Promise<RecepcionCampoPendienteConciliacion[]> {
  const proyectoId = params.proyectoId.trim();
  if (!proyectoId) return [];

  let query = supabase
    .from('ci_recepciones_campo')
    .select('id,num_doc,tipo,proveedor_nombre,created_at,proveedor_id')
    .eq('proyecto_id', proyectoId)
    .eq('estado', 'registrado')
    .is('factura_canal_pendiente_id', null)
    .in('tipo', ['nota_entrega', 'emergencia'])
    .order('created_at', { ascending: false })
    .limit(20);

  const proveedorId = params.proveedorId?.trim();
  if (proveedorId) {
    query = query.eq('proveedor_id', proveedorId);
  } else {
    const nombre = params.proveedorNombre?.trim();
    if (nombre && nombre.length >= 3) {
      query = query.ilike('proveedor_nombre', `%${nombre}%`);
    } else {
      return [];
    }
  }

  const { data, error } = await query;
  if (error) {
    if (/ci_recepciones_campo|42P01|does not exist/i.test(error.message ?? '')) {
      return [];
    }
    throw new Error(error.message);
  }

  const filas = (data ?? []) as {
    id: string;
    num_doc: string | null;
    tipo: string | null;
    proveedor_nombre: string | null;
    created_at: string | null;
  }[];
  const lineas = await cargarLineasRecepcionesCampo(
    supabase,
    filas.map((r) => String(r.id)),
  );

  return filas.map((r) => ({
    id: String(r.id),
    num_doc: String(r.num_doc ?? ''),
    tipo: String(r.tipo ?? ''),
    proveedor_nombre: String(r.proveedor_nombre ?? ''),
    created_at: String(r.created_at ?? ''),
    lineas: lineas.get(String(r.id)) ?? [],
  }));
}
