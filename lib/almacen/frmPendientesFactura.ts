import type { SupabaseClient } from '@supabase/supabase-js';
import {
  buscarRecepcionesCampoPendientes,
  type RecepcionCampoPendienteConciliacion,
} from '@/lib/almacen/buscarRecepcionesCampoPendientes';
import { resolverProveedorIdPorRifNombre } from '@/lib/almacen/resolverProveedorIdCompra';
import {
  conFrmDescartada,
  filtrarFrmNoDescartadas,
  frmDescartadasDeExtracted,
} from '@/lib/almacen/frmDescartadas';

export { conFrmDescartada, filtrarFrmNoDescartadas, frmDescartadasDeExtracted };

/**
 * Notas de entrega / emergencias sin conciliar del mismo proveedor en la obra.
 * Lo usan la alerta naranja (GET buscar-pendientes) y el bloqueo de «Cargar compra»
 * en el API, para que pantalla y servidor decidan igual.
 */
export async function buscarFrmPendientesParaFactura(
  supabase: SupabaseClient,
  params: {
    proyectoId: string;
    proveedorId?: string | null;
    proveedorRif?: string | null;
    proveedorNombre?: string | null;
  },
): Promise<RecepcionCampoPendienteConciliacion[]> {
  const proyectoId = params.proyectoId.trim();
  if (!proyectoId) return [];
  const proveedorNombre = params.proveedorNombre?.trim() ?? '';
  let proveedorId = params.proveedorId?.trim() ?? '';
  if (!proveedorId) {
    proveedorId =
      (await resolverProveedorIdPorRifNombre(supabase, {
        rif: params.proveedorRif ?? '',
        nombre: proveedorNombre,
      })) ?? '';
  }
  if (!proveedorId && !proveedorNombre) return [];
  return buscarRecepcionesCampoPendientes(supabase, {
    proyectoId,
    proveedorId: proveedorId || null,
    proveedorNombre: proveedorId ? null : proveedorNombre,
  });
}

export function mensajeFrmPendientes(recepciones: RecepcionCampoPendienteConciliacion[]): string {
  const docs = recepciones
    .slice(0, 3)
    .map((r) => `${r.tipo === 'emergencia' ? 'Emergencia' : 'Nota'} ${r.num_doc || 'sin número'}`)
    .join(', ');
  return (
    `Hay ingresos de campo sin conciliar de este proveedor en la obra (${docs}). ` +
    'Use «Conciliar e inyectar costo» o márquelos como «No corresponde» antes de cargar la compra.'
  );
}
