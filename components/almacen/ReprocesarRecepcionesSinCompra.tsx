'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useSyncSubmitLock } from '@/hooks/useSyncSubmitLock';
import { apiUrl } from '@/lib/http/apiUrl';
import type {
  EstadoReprocesoRecepcion,
  RecepcionSinCompra,
  ResultadoReprocesoRecepcion,
} from '@/lib/contabilidad/reprocesarRecepcionesSinCompra';

type ProyectoOpt = { id: string; nombre: string };

const TODAS_OBRAS = '__todas__';

const panelClass =
  'rounded-2xl border border-white/10 bg-white/[0.04] p-5 backdrop-blur-xl overflow-visible';
const selectClass =
  'w-full rounded-xl border border-white/10 bg-[#0A0A0F] px-4 py-3 text-sm text-zinc-100 outline-none transition focus:border-[#FF9500]/50 focus:ring-2 focus:ring-[#FF9500]/20';

function formatearFecha(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('es-VE', { dateStyle: 'short', timeStyle: 'short' });
}

function formatearMonto(usd: number | null): string {
  if (usd == null || !Number.isFinite(usd)) return '—';
  return `USD ${usd.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function etiquetaEstado(estado: EstadoReprocesoRecepcion): { texto: string; className: string } {
  if (estado === 'creada') {
    return { texto: 'Compra creada', className: 'text-emerald-300' };
  }
  if (estado === 'ya_tenia_compra') {
    return { texto: 'Ya tenía compra', className: 'text-sky-300' };
  }
  return { texto: 'Error', className: 'text-red-400' };
}

export default function ReprocesarRecepcionesSinCompra({
  proyectos,
  proyectoIdInicial = '',
}: {
  proyectos: ProyectoOpt[];
  proyectoIdInicial?: string;
}) {
  const { isSubmitting, runLocked } = useSyncSubmitLock();
  const [proyectoId, setProyectoId] = useState(proyectoIdInicial || TODAS_OBRAS);
  const [recepciones, setRecepciones] = useState<RecepcionSinCompra[]>([]);
  const [loading, setLoading] = useState(true);
  const [seleccion, setSeleccion] = useState<Set<string>>(new Set());
  const [resultados, setResultados] = useState<Map<string, ResultadoReprocesoRecepcion>>(new Map());
  const [reintentandoId, setReintentandoId] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    setLoading(true);
    try {
      const qs =
        proyectoId && proyectoId !== TODAS_OBRAS
          ? `?proyecto_id=${encodeURIComponent(proyectoId)}`
          : '';
      const res = await fetch(apiUrl(`/api/almacen/recepcion/sin-compra${qs}`), {
        cache: 'no-store',
      });
      const json = (await res.json()) as { recepciones?: RecepcionSinCompra[]; error?: string };
      if (!res.ok) throw new Error(json.error ?? 'No se pudieron cargar las recepciones');
      const lista = json.recepciones ?? [];
      setRecepciones(lista);
      setSeleccion(new Set(lista.map((r) => r.id)));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Error al cargar recepciones');
      setRecepciones([]);
      setSeleccion(new Set());
    } finally {
      setLoading(false);
    }
  }, [proyectoId]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const todasSeleccionadas = useMemo(
    () => recepciones.length > 0 && recepciones.every((r) => seleccion.has(r.id)),
    [recepciones, seleccion],
  );

  function toggleTodas() {
    if (todasSeleccionadas) setSeleccion(new Set());
    else setSeleccion(new Set(recepciones.map((r) => r.id)));
  }

  function toggleUno(id: string) {
    setSeleccion((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function enviarLote(body: Record<string, unknown>) {
    const res = await fetch(apiUrl('/api/almacen/recepcion/reprocesar-contabilidad'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = (await res.json()) as {
      ok?: boolean;
      error?: string;
      resumen?: { total: number; creadas: number; ya_tenian_compra: number; errores: number };
      resultados?: ResultadoReprocesoRecepcion[];
    };
    if (!res.ok) throw new Error(json.error ?? 'No se pudo reprocesar');

    const mapa = new Map<string, ResultadoReprocesoRecepcion>();
    for (const r of json.resultados ?? []) mapa.set(r.recepcion_id, r);
    setResultados((prev) => {
      const next = new Map(prev);
      mapa.forEach((v, k) => {
        next.set(k, v);
      });
      return next;
    });

    const r = json.resumen;
    if (r) {
      toast.success(
        `Listo: ${r.creadas} compra(s) creada(s), ${r.ya_tenian_compra} ya tenían compra, ${r.errores} error(es).`,
      );
    }
    await cargar();
  }

  function confirmarYReprocesar(modo: 'seleccionadas' | 'todas' | 'una', id?: string) {
    const n =
      modo === 'todas' ? recepciones.length : modo === 'una' ? 1 : seleccion.size;
    if (n <= 0) {
      toast.error('Seleccione al menos una recepción.');
      return;
    }
    const etiqueta =
      modo === 'todas'
        ? `¿Reprocesar las ${n} recepción(es) de esta lista?`
        : modo === 'una'
          ? '¿Reintentar el sync contable de esta recepción?'
          : `¿Reprocesar las ${n} recepción(es) seleccionada(s)?`;
    if (
      !confirm(
        `${etiqueta}\n\nSe creará la compra si aún no existe. Si ya está enlazada, no se duplica.`,
      )
    ) {
      return;
    }

    void runLocked(async () => {
      try {
        if (modo === 'una' && id) {
          setReintentandoId(id);
          await enviarLote({ recepcion_ids: [id] });
        } else if (modo === 'todas') {
          await enviarLote({
            todas: true,
            ...(proyectoId !== TODAS_OBRAS ? { proyecto_id: proyectoId } : {}),
          });
        } else {
          await enviarLote({ recepcion_ids: Array.from(seleccion) });
        }
      } catch (e) {
        toast.error(e instanceof Error ? e.message : 'Error al reprocesar');
      } finally {
        setReintentandoId(null);
      }
    });
  }

  return (
    <section className="space-y-4">
      <div className={panelClass}>
        <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-black text-white">Reprocesar recepciones sin compra</h2>
            <p className="mt-1 max-w-xl text-xs text-zinc-500">
              Emergencias y notas con stock ya ingresado pero sin compra en el cuadro. Los préstamos
              no aparecen. El reproceso es el mismo del reintento individual: no duplica si ya hay
              compra enlazada.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void cargar()}
            disabled={loading || isSubmitting}
            className="rounded-lg border border-white/10 px-3 py-1.5 text-xs font-bold text-zinc-300 hover:border-[#FF9500]/40 disabled:opacity-50"
          >
            Actualizar
          </button>
        </div>

        <label className="block max-w-md">
          <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
            Filtrar por obra
          </span>
          <div className="mt-1.5">
            <Select value={proyectoId} onValueChange={setProyectoId} disabled={loading || isSubmitting}>
              <SelectValue placeholder="Todas las obras" />
              <SelectTrigger className={selectClass} />
              <SelectContent>
                <SelectItem value={TODAS_OBRAS}>Todas las obras</SelectItem>
                {proyectos.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.nombre}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </label>
      </div>

      <div className={panelClass}>
        {loading ? (
          <p className="flex items-center gap-2 text-sm text-zinc-500">
            <Loader2 className="h-4 w-4 animate-spin text-[#FF9500]" />
            Cargando recepciones…
          </p>
        ) : recepciones.length === 0 ? (
          <p className="text-sm text-zinc-500">
            No hay recepciones con sync contable pendiente ni sin compra enlazada
            {proyectoId !== TODAS_OBRAS ? ' en esta obra' : ''}.
          </p>
        ) : (
          <>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs font-bold text-zinc-300">
                <input
                  type="checkbox"
                  checked={todasSeleccionadas}
                  onChange={toggleTodas}
                  disabled={isSubmitting}
                  className="h-4 w-4 accent-[#FF9500]"
                />
                {seleccion.size} de {recepciones.length} seleccionada(s)
              </label>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => confirmarYReprocesar('seleccionadas')}
                  disabled={isSubmitting || seleccion.size === 0}
                  className="rounded-xl bg-[#FF9500] px-4 py-2.5 text-xs font-black text-black hover:bg-[#FF9500]/90 disabled:opacity-50"
                >
                  Reprocesar seleccionadas
                </button>
                <button
                  type="button"
                  onClick={() => confirmarYReprocesar('todas')}
                  disabled={isSubmitting || recepciones.length === 0}
                  className="rounded-xl border border-[#FF9500]/40 px-4 py-2.5 text-xs font-black text-[#FF9500] hover:bg-[#FF9500]/10 disabled:opacity-50"
                >
                  Reprocesar todas
                </button>
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-white/10">
              <table className="min-w-full text-left text-sm">
                <thead className="bg-white/[0.03] text-[10px] font-bold uppercase tracking-widest text-zinc-500">
                  <tr>
                    <th className="px-3 py-2"> </th>
                    <th className="px-3 py-2">Fecha</th>
                    <th className="px-3 py-2">Obra</th>
                    <th className="px-3 py-2">Proveedor</th>
                    <th className="px-3 py-2">Nº interno</th>
                    <th className="px-3 py-2">Depositario</th>
                    <th className="px-3 py-2">Monto prov.</th>
                    <th className="px-3 py-2">Resultado</th>
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {recepciones.map((r) => {
                    const res = resultados.get(r.id);
                    const est = res ? etiquetaEstado(res.estado) : null;
                    return (
                      <tr key={r.id} className="align-top">
                        <td className="px-3 py-3">
                          <input
                            type="checkbox"
                            checked={seleccion.has(r.id)}
                            onChange={() => toggleUno(r.id)}
                            disabled={isSubmitting}
                            className="h-4 w-4 accent-[#FF9500]"
                            aria-label={`Seleccionar ${r.num_doc}`}
                          />
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-xs text-zinc-400">
                          {formatearFecha(r.created_at)}
                        </td>
                        <td className="px-3 py-3 text-xs text-zinc-300">
                          {r.proyecto_nombre ?? '—'}
                        </td>
                        <td className="px-3 py-3 text-xs font-bold text-white">
                          {r.proveedor_nombre}
                        </td>
                        <td className="px-3 py-3 font-mono text-xs text-[#FF9500]">{r.num_doc}</td>
                        <td className="max-w-[14rem] px-3 py-3 text-xs text-zinc-400">
                          {r.texto_depositario}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-xs text-zinc-300">
                          {formatearMonto(r.monto_provisional_usd)}
                        </td>
                        <td className="px-3 py-3 text-xs">
                          {est ? (
                            <div>
                              <p className={`font-bold ${est.className}`}>{est.texto}</p>
                              {res?.estado === 'error' && res.error ? (
                                <p className="mt-0.5 text-[11px] text-red-300/90">{res.error}</p>
                              ) : null}
                              {res?.compra_id ? (
                                <p className="mt-0.5 font-mono text-[10px] text-zinc-500">
                                  {res.compra_id.slice(0, 8)}…
                                </p>
                              ) : null}
                            </div>
                          ) : r.contabilidad_sync_error ? (
                            <p className="text-[11px] text-amber-400/90">{r.contabilidad_sync_error}</p>
                          ) : (
                            <span className="text-zinc-600">Pendiente</span>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          <button
                            type="button"
                            onClick={() => confirmarYReprocesar('una', r.id)}
                            disabled={isSubmitting}
                            className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1.5 text-[10px] font-black uppercase text-zinc-300 hover:border-[#FF9500]/40 hover:text-[#FF9500] disabled:opacity-40"
                          >
                            {reintentandoId === r.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <RefreshCw className="h-3.5 w-3.5" />
                            )}
                            Reintentar
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
