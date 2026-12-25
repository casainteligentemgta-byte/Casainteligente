'use client';

import { useEffect, useState } from 'react';
import { apiUrl } from '@/lib/http/apiUrl';

type Lado = { total_usd: number; total_ves: number } | null;
type Fila = {
  empleado_id: string;
  trabajador: string;
  cedula: string;
  modalidad_ficha: string | null;
  paquete: Lado;
  convencion: Lado;
  ley: Lado;
  diferencia_usd: number | null;
  diferencia_ves: number | null;
  referencia: 'convencion' | 'ley';
  aviso: string | null;
};
type Grupo = {
  filas: Fila[];
  totales: {
    paquete_usd: number;
    convencion_usd: number;
    ley_usd: number;
    diferencia_usd: number;
    paquete_ves: number;
    convencion_ves: number;
    ley_ves: number;
    diferencia_ves: number;
  };
  nota: string;
};

const usd = (v: number | null | undefined) =>
  v == null ? '—' : 'USD ' + Number(v).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const bs = (v: number | null | undefined) =>
  v == null ? '—' : 'Bs. ' + Number(v).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Paquete y convención / LOTTT lado a lado, con la diferencia de costo para la empresa.
 * Informativo: no cambia lo que se paga.
 */
export default function ComparacionPaquetePanel(props: {
  empleadoId?: string;
  empleadoIds?: string[];
  origen?: 'obra' | 'oficina';
  periodoId?: string;
  fecha?: string;
  entidadId?: string | null;
  titulo?: string;
}) {
  const [grupo, setGrupo] = useState<Grupo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const idsKey = (props.empleadoIds ?? []).join(',');

  useEffect(() => {
    let vivo = true;
    const q = new URLSearchParams();
    if (props.fecha) q.set('fecha', props.fecha);
    if (props.entidadId) q.set('entidad_id', props.entidadId);
    if (props.empleadoId) q.set('empleado_id', props.empleadoId);
    else if (props.origen && props.periodoId) {
      q.set('origen', props.origen);
      q.set('periodo_id', props.periodoId);
    } else if (idsKey) q.set('empleados', idsKey);
    else return;
    (async () => {
      try {
        const res = await fetch(apiUrl('/api/rrhh/comparacion-paquete?' + q.toString()), { credentials: 'include', cache: 'no-store' });
        const j = (await res.json().catch(() => ({}))) as { grupo?: Grupo; fila?: Fila; error?: string };
        if (!vivo) return;
        if (!res.ok) {
          setError(j.error ?? 'No se pudo calcular la comparación.');
          return;
        }
        if (j.grupo) setGrupo(j.grupo);
        else if (j.fila) {
          const f = j.fila;
          setGrupo({
            filas: [f],
            totales: {
              paquete_usd: f.paquete?.total_usd ?? 0,
              convencion_usd: f.convencion?.total_usd ?? 0,
              ley_usd: f.ley?.total_usd ?? 0,
              diferencia_usd: f.diferencia_usd ?? 0,
              paquete_ves: f.paquete?.total_ves ?? 0,
              convencion_ves: f.convencion?.total_ves ?? 0,
              ley_ves: f.ley?.total_ves ?? 0,
              diferencia_ves: f.diferencia_ves ?? 0,
            },
            nota: 'Beneficios acumulados desde el ingreso. El paquete es todo incluido. Informativo: no cambia lo pagado.',
          });
        }
      } catch {
        if (vivo) setError('No se pudo calcular la comparación.');
      }
    })();
    return () => {
      vivo = false;
    };
  }, [props.empleadoId, props.origen, props.periodoId, props.fecha, props.entidadId, idsKey]);

  if (!props.empleadoId && !(props.origen && props.periodoId) && !idsKey) return null;

  return (
    <section className="space-y-2 rounded-2xl border border-amber-400/25 bg-amber-950/10 p-4">
      <p className="text-sm font-semibold text-amber-200">{props.titulo ?? 'Comparación: paquete y convención / LOTTT'}</p>
      {error ? <p className="text-xs text-red-300">{error}</p> : null}
      {!grupo && !error ? <p className="text-xs text-zinc-500">Calculando paquete y convención…</p> : null}
      {grupo ? (
        <>
          <div className="grid gap-2 sm:grid-cols-4">
            <div className="rounded-xl border border-white/10 p-2">
              <p className="text-[10px] uppercase text-zinc-500">Paquete</p>
              <p className="text-sm font-semibold text-white">{usd(grupo.totales.paquete_usd)}</p>
              <p className="text-xs text-zinc-400">{bs(grupo.totales.paquete_ves)}</p>
            </div>
            <div className="rounded-xl border border-white/10 p-2">
              <p className="text-[10px] uppercase text-zinc-500">Convención</p>
              <p className="text-sm font-semibold text-white">{usd(grupo.totales.convencion_usd)}</p>
              <p className="text-xs text-zinc-400">{bs(grupo.totales.convencion_ves)}</p>
            </div>
            <div className="rounded-xl border border-white/10 p-2">
              <p className="text-[10px] uppercase text-zinc-500">LOTTT</p>
              <p className="text-sm font-semibold text-white">{usd(grupo.totales.ley_usd)}</p>
              <p className="text-xs text-zinc-400">{bs(grupo.totales.ley_ves)}</p>
            </div>
            <div className="rounded-xl border border-white/10 p-2">
              <p className="text-[10px] uppercase text-zinc-500">Diferencia de costo (paquete − referencia)</p>
              <p className="text-sm font-semibold text-[#FFD60A]">{usd(grupo.totales.diferencia_usd)}</p>
              <p className="text-xs text-zinc-400">{bs(grupo.totales.diferencia_ves)}</p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-left text-zinc-500">
                <tr>
                  <th className="py-1 pr-2">Trabajador</th>
                  <th className="py-1 pr-2">Ficha</th>
                  <th className="py-1 pr-2">Paquete</th>
                  <th className="py-1 pr-2">Convención</th>
                  <th className="py-1 pr-2">LOTTT</th>
                  <th className="py-1 pr-2">Diferencia</th>
                </tr>
              </thead>
              <tbody>
                {grupo.filas.map((f) => (
                  <tr key={f.empleado_id} className="border-t border-white/5">
                    <td className="py-1 pr-2">{f.trabajador || f.empleado_id}</td>
                    <td className="py-1 pr-2">{f.modalidad_ficha ?? '—'}</td>
                    <td className="py-1 pr-2">{f.aviso ? f.aviso : usd(f.paquete?.total_usd)}</td>
                    <td className="py-1 pr-2">{usd(f.convencion?.total_usd)}</td>
                    <td className="py-1 pr-2">{usd(f.ley?.total_usd)}</td>
                    <td className="py-1 pr-2">
                      {f.diferencia_usd == null ? '—' : usd(f.diferencia_usd) + (f.referencia === 'ley' ? ' vs LOTTT' : ' vs convención')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-[11px] text-zinc-500">{grupo.nota}</p>
        </>
      ) : null}
    </section>
  );
}
