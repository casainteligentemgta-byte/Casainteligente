import { codigoPartidaSeguro, disciplinaDesdeCodigo, normalizarUnidadPartida } from '@/lib/control-obra/disciplinaPartida';
import type { PartidaControl } from '@/lib/control-obra/tipos';

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function str(v: unknown): string {
  return v == null ? '' : String(v).trim();
}

/**
 * Convierte `budgets.items` (JSON del presupuesto comercial) a partidas de ejecución.
 * No copia costos ni márgenes: solo descripción, cantidad y precio de venta.
 */
export function partidasDesdeItemsPresupuesto(items: unknown): Omit<PartidaControl, 'id'>[] {
  if (!Array.isArray(items)) return [];
  const out: Omit<PartidaControl, 'id'>[] = [];
  items.forEach((raw, i) => {
    const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
    const pd =
      r.product_data && typeof r.product_data === 'object'
        ? (r.product_data as Record<string, unknown>)
        : {};
    const nombre = str(r.nombre || r.name || pd.nombre) || `Partida ${i + 1}`;
    const descripcion = str(r.descripcion || r.description || pd.descripcion) || nombre;
    const qty = num(r.qty ?? r.cantidad ?? r.quantity);
    const precio = num(r.unit_price ?? r.unitPrice ?? r.precio_unitario ?? pd.unit_price);
    const codigo = codigoPartidaSeguro(str(r.codigo || r.code || pd.codigo), i);
    const unidad = normalizarUnidadPartida(r.unidad ?? r.unit ?? pd.unidad);
    if (!(qty > 0) && !(precio > 0) && !nombre) return;
    out.push({
      codigo,
      descripcion: descripcion || nombre,
      unidad,
      cantidad_contratada: qty > 0 ? qty : 1,
      precio_unitario: precio >= 0 ? precio : 0,
      cantidad_acumulada: 0,
      activa: true,
      disciplina: disciplinaDesdeCodigo(codigo) || str(r.categoria || pd.categoria),
    });
  });
  return out;
}

export function payloadPartidasObra(
  obraId: string,
  partidas: readonly Omit<PartidaControl, 'id'>[],
): Record<string, unknown>[] {
  return partidas.map((p) => ({
    obra_id: obraId,
    codigo: p.codigo,
    descripcion: p.descripcion,
    unidad: p.unidad,
    cantidad_contratada: p.cantidad_contratada,
    precio_unitario: p.precio_unitario,
    cantidad_acumulada: 0,
    activa: p.activa !== false,
    disciplina: p.disciplina ?? '',
  }));
}
