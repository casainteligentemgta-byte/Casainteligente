'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useSyncSubmitLock } from '@/hooks/useSyncSubmitLock';
import type { ExtractedCanalHeader } from '@/lib/contabilidad/extractedCanal';
import {
  compararMaterialesFacturaRecepcion,
  resumenComparacionMateriales,
  type ComparacionMateriales,
} from '@/lib/almacen/compararMaterialesFacturaRecepcion';

type LineaRecepcion = {
  descripcion: string;
  cantidad: number | null;
  unidad: string | null;
};

type RecepcionPendiente = {
  id: string;
  num_doc: string;
  tipo: string;
  proveedor_nombre: string;
  lineas?: LineaRecepcion[];
};

type ConciliacionProps = {
  facturaId: string;
  proyectoId: string;
  proveedorId?: string;
  proveedorRif?: string;
  proveedorNombre?: string;
  extracted?: ExtractedCanalHeader | null;
  onConciliadoExito: () => void;
  /** true cuando hay FRM sin conciliar (bloquea «Cargar compra» en el padre). */
  onFrmPendienteChange?: (hayFrmPendiente: boolean) => void;
  /** Recepciones marcadas «No corresponde» para esta factura (extracted.frm_descartadas). */
  descartadas?: string[];
  /** Guarda o deshace «No corresponde» para una recepción. */
  onDescartar?: (recepcionId: string, descartar: boolean) => Promise<void> | void;
};

function etiquetaTipo(tipo: string): string {
  if (tipo === 'nota_entrega') return 'Nota de entrega';
  if (tipo === 'emergencia') return 'Emergencia';
  return tipo || 'Campo';
}

function fmtCant(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '?';
  return Number.isInteger(n) ? String(n) : n.toLocaleString('es-VE', { maximumFractionDigits: 2 });
}

function colorNivel(nivel: ComparacionMateriales['nivel']): string {
  if (nivel === 'alta') return 'text-emerald-300';
  if (nivel === 'parcial') return 'text-amber-300';
  return 'text-zinc-400';
}

export function TarjetaSugerenciaConciliacionField({
  facturaId,
  proyectoId,
  proveedorId,
  proveedorRif,
  proveedorNombre,
  extracted,
  onConciliadoExito,
  onFrmPendienteChange,
  descartadas,
  onDescartar,
}: ConciliacionProps) {
  const [recepcionesPendientes, setRecepcionesPendientes] = useState<RecepcionPendiente[]>([]);
  const [cargando, setCargando] = useState(false);
  const [guardandoDescarte, setGuardandoDescarte] = useState<string | null>(null);
  const { isSubmitting: isProcessing, runLocked } = useSyncSubmitLock();

  const buscar = useCallback(async () => {
    if (!proyectoId.trim()) {
      setRecepcionesPendientes([]);
      return;
    }
    if (!proveedorId?.trim() && !proveedorNombre?.trim() && !proveedorRif?.trim()) {
      setRecepcionesPendientes([]);
      return;
    }

    setCargando(true);
    try {
      const qs = new URLSearchParams({ proyecto_id: proyectoId });
      if (proveedorId?.trim()) qs.set('proveedor_id', proveedorId.trim());
      if (proveedorRif?.trim()) qs.set('proveedor_rif', proveedorRif.trim());
      if (proveedorNombre?.trim()) qs.set('proveedor_nombre', proveedorNombre.trim());

      const response = await fetch(`/api/almacen/recepcion/buscar-pendientes?${qs}`, {
        cache: 'no-store',
      });
      if (response.ok) {
        const data = (await response.json()) as { recepciones?: RecepcionPendiente[] };
        setRecepcionesPendientes(data.recepciones ?? []);
      } else {
        setRecepcionesPendientes([]);
      }
    } catch {
      setRecepcionesPendientes([]);
    } finally {
      setCargando(false);
    }
  }, [proyectoId, proveedorId, proveedorRif, proveedorNombre]);

  useEffect(() => {
    void buscar();
  }, [buscar]);

  const descartadasSet = useMemo(
    () => new Set((descartadas ?? []).map((x) => String(x).trim()).filter(Boolean)),
    [descartadas],
  );
  const visibles = useMemo(
    () => recepcionesPendientes.filter((r) => !descartadasSet.has(r.id)),
    [recepcionesPendientes, descartadasSet],
  );
  const ocultas = recepcionesPendientes.length - visibles.length;

  const lineasFactura = useMemo(
    () =>
      (extracted?.items ?? [])
        .map((it) => ({
          descripcion: String(it.description ?? '').trim(),
          cantidad: Number.isFinite(Number(it.quantity)) ? Number(it.quantity) : null,
        }))
        .filter((l) => l.descripcion),
    [extracted?.items],
  );

  const comparaciones = useMemo(() => {
    const m = new Map<string, ComparacionMateriales>();
    for (const r of visibles) {
      m.set(
        r.id,
        compararMaterialesFacturaRecepcion(
          lineasFactura,
          (r.lineas ?? []).map((l) => ({ descripcion: l.descripcion, cantidad: l.cantidad })),
        ),
      );
    }
    return m;
  }, [visibles, lineasFactura]);

  useEffect(() => {
    if (!onFrmPendienteChange) return;
    if (!proyectoId.trim()) {
      onFrmPendienteChange(false);
      return;
    }
    if (cargando) return;
    onFrmPendienteChange(visibles.length > 0);
  }, [cargando, visibles.length, proyectoId, onFrmPendienteChange]);

  const ejecutarConciliacionAtomica = async (recepcionId: string) => {
    if (isProcessing) return;
    await runLocked(async () => {
      try {
        const res = await fetch('/api/contabilidad/compras/conciliar-frm', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            factura_id: facturaId,
            recepcion_campo_id: recepcionId,
            ...(extracted ? { extracted } : {}),
          }),
        });

        const data = (await res.json()) as { error?: string; advertencias?: string[] };
        if (!res.ok) throw new Error(data.error || 'Error en conciliación');

        toast.success(
          'Conciliación completada. La factura fiscal quedó en contabilidad sin duplicar el stock de obra.',
        );
        for (const a of data.advertencias ?? []) {
          toast.warning(a, { duration: 12000 });
        }
        onConciliadoExito();
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : 'Error en conciliación.');
      }
    });
  };

  const marcarDescarte = async (recepcionId: string, descartar: boolean) => {
    if (!onDescartar) return;
    setGuardandoDescarte(recepcionId);
    try {
      await onDescartar(recepcionId, descartar);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'No se pudo guardar.');
    } finally {
      setGuardandoDescarte(null);
    }
  };

  if (!proyectoId.trim()) return null;
  if (cargando) {
    return (
      <div className="mb-4 flex items-center gap-2 text-xs text-zinc-500">
        <Loader2 className="h-3 w-3 animate-spin" />
        Buscando ingresos previos en obra…
      </div>
    );
  }
  if (recepcionesPendientes.length === 0) return null;

  if (visibles.length === 0) {
    return (
      <div className="mb-4 rounded-lg border border-white/10 bg-white/[0.02] px-3 py-2 text-[11px] text-zinc-400">
        {ocultas === 1
          ? 'Marcaste 1 ingreso de campo como «No corresponde» para esta factura.'
          : `Marcaste ${ocultas} ingresos de campo como «No corresponde» para esta factura.`}{' '}
        {onDescartar ? (
          <button
            type="button"
            className="underline underline-offset-2 hover:text-zinc-200 disabled:opacity-40"
            disabled={guardandoDescarte !== null}
            onClick={() => {
              for (const r of recepcionesPendientes) {
                if (descartadasSet.has(r.id)) void marcarDescarte(r.id, false);
              }
            }}
          >
            Deshacer
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <div className="mb-4 p-4 rounded-lg bg-[#FF9500]/10 border border-[#FF9500]/20 backdrop-blur-xl">
      <p className="text-[10px] font-mono uppercase text-[#FF9500] font-bold tracking-wider">
        Alerta de contraloría: materiales ya detectados en obra
      </p>
      <p className="text-xs text-zinc-400 mt-1">
        El almacenista reportó ingresos manuales de este proveedor. Si es la misma mercancía, use
        conciliación en lugar de «Cargar compra» para no duplicar inventario. Si no lo es, márquelo
        como «No corresponde».
      </p>
      <div className="mt-3 space-y-2">
        {visibles.map((rec) => {
          const comp = comparaciones.get(rec.id);
          const totalRec = rec.lineas?.length ?? 0;
          return (
            <div
              key={rec.id}
              className="flex flex-col gap-2 p-2 rounded bg-white/[0.02] border border-white/5 text-xs"
            >
              <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2">
                <span className="font-mono text-zinc-300">
                  {rec.proveedor_nombre || 'Proveedor'} · {etiquetaTipo(rec.tipo)} ·{' '}
                  {rec.num_doc || 'Sin número'}
                </span>
                <div className="flex shrink-0 gap-2">
                  <button
                    type="button"
                    onClick={() => void ejecutarConciliacionAtomica(rec.id)}
                    disabled={isProcessing || guardandoDescarte !== null}
                    className="px-3 py-1 bg-[#FF9500] text-black font-mono text-[10px] uppercase font-bold rounded hover:bg-[#FF9500]/90 transition-all disabled:opacity-40"
                  >
                    Conciliar e inyectar costo
                  </button>
                  {onDescartar ? (
                    <button
                      type="button"
                      onClick={() => void marcarDescarte(rec.id, true)}
                      disabled={isProcessing || guardandoDescarte !== null}
                      className="px-3 py-1 border border-white/20 text-zinc-200 font-mono text-[10px] uppercase font-bold rounded hover:bg-white/10 transition-all disabled:opacity-40"
                    >
                      {guardandoDescarte === rec.id ? 'Guardando…' : 'No corresponde'}
                    </button>
                  ) : null}
                </div>
              </div>
              {comp ? (
                <div className="space-y-1 text-[11px]">
                  <p className={colorNivel(comp.nivel)}>
                    {resumenComparacionMateriales(comp, totalRec)}
                  </p>
                  {comp.coincidencias.length > 0 ? (
                    <ul className="list-disc pl-4 text-zinc-300">
                      {comp.coincidencias.slice(0, 6).map((c, i) => (
                        <li key={`c-${i}`}>
                          {c.factura} ({fmtCant(c.cantidadFactura)}) ↔ {c.recepcion} (
                          {fmtCant(c.cantidadRecepcion)})
                          {c.cantidadFactura != null &&
                          c.cantidadRecepcion != null &&
                          c.cantidadFactura !== c.cantidadRecepcion ? (
                            <span className="text-amber-300"> · cantidad distinta</span>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {comp.soloRecepcion.length > 0 ? (
                    <p className="text-zinc-500">
                      Solo en la nota: {comp.soloRecepcion.slice(0, 4).join(' · ')}
                      {comp.soloRecepcion.length > 4 ? ` (+${comp.soloRecepcion.length - 4})` : ''}
                    </p>
                  ) : null}
                  {comp.soloFactura.length > 0 ? (
                    <p className="text-zinc-500">
                      Solo en la factura: {comp.soloFactura.slice(0, 4).join(' · ')}
                      {comp.soloFactura.length > 4 ? ` (+${comp.soloFactura.length - 4})` : ''}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
      {ocultas > 0 ? (
        <p className="mt-2 text-[10px] text-zinc-500">
          {ocultas} ingreso(s) marcados «No corresponde» no se muestran.
        </p>
      ) : null}
    </div>
  );
}
