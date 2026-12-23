'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { apiUrl } from '@/lib/http/apiUrl';

type Modalidad = 'ley' | 'paquete' | 'convencion';

/**
 * Ficha del obrero (/rrhh/trabajadores/[id]): forma de cobro de la liquidación
 * (paquete o convención colectiva de la construcción) y prorrateo del último mes.
 */
export default function FormaCobroLiquidacionFicha({ empleadoId }: { empleadoId: string }) {
  const [modalidad, setModalidad] = useState<'' | Modalidad>('');
  const [prorrateo, setProrrateo] = useState<'auto' | 'si' | 'no'>('auto');
  const [esObrero, setEsObrero] = useState(true);
  const [estado, setEstado] = useState<string | null>(null);
  const [cargado, setCargado] = useState(false);
  const [busy, setBusy] = useState(false);

  const cargar = useCallback(async () => {
    try {
      const r = await fetch(apiUrl('/api/rrhh/liquidaciones/trabajador/' + empleadoId), { cache: 'no-store' });
      const j = await r.json();
      if (!r.ok) throw new Error([j.error, j.hint].filter(Boolean).join(' — '));
      setModalidad(j.ficha?.modalidad_override ?? '');
      setProrrateo(j.ficha?.prorrateo_override == null ? 'auto' : j.ficha.prorrateo_override ? 'si' : 'no');
      setEsObrero(j.esObrero !== false);
    } catch (e) {
      setEstado(e instanceof Error ? e.message : String(e));
    } finally {
      setCargado(true);
    }
  }, [empleadoId]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const guardar = async () => {
    setBusy(true);
    setEstado(null);
    try {
      const r = await fetch(apiUrl('/api/rrhh/liquidaciones/trabajador/' + empleadoId), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          solo_forma_cobro: true,
          modalidad_override: modalidad || null,
          prorrateo_override: prorrateo === 'auto' ? null : prorrateo === 'si',
        }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error([j.error, j.hint].filter(Boolean).join(' — '));
      setEstado('Forma de cobro guardada.');
    } catch (e) {
      setEstado(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const input = 'mt-1 w-full rounded-lg border border-white/10 bg-black/30 px-2 py-1.5 text-xs text-zinc-100';
  const label = 'text-[10px] font-bold uppercase tracking-wide text-zinc-500';

  return (
    <section className="mb-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3" data-ficha-forma-cobro>
      <p className={label}>Liquidación · forma de cobro</p>
      {!esObrero ? (
        <p className="mt-1 text-[11px] text-zinc-400">
          Personal de oficina: si no se selecciona otra forma, se liquida por la LOTTT.
        </p>
      ) : null}
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        <label className="block">
          <span className={label}>¿Cómo cobra?</span>
          <select
            className={input}
            value={modalidad}
            disabled={!cargado}
            onChange={(e) => setModalidad(e.target.value as '' | Modalidad)}
          >
            <option value="">Sin seleccionar (por defecto: {esObrero ? 'Paquete' : 'Ley LOTTT'})</option>
            <option value="paquete">Paquete (una semana por cada mes completo)</option>
            <option value="convencion">Convención colectiva de la construcción</option>
            <option value="ley">Ley (LOTTT, personal de oficina)</option>
          </select>
        </label>
        <label className="block">
          <span className={label}>Prorrateo del último mes (paquete)</span>
          <select
            className={input}
            value={prorrateo}
            disabled={!cargado}
            onChange={(e) => setProrrateo(e.target.value as 'auto' | 'si' | 'no')}
          >
            <option value="auto">No (por defecto: el mes incompleto no se paga)</option>
            <option value="si">Sí, pagar prorrateo por días calendario</option>
            <option value="no">No</option>
          </select>
        </label>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => void guardar()}
          disabled={busy || !cargado}
          className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
        >
          Guardar forma de cobro
        </button>
        <Link href={'/rrhh/liquidaciones/' + empleadoId} className="text-[11px] text-emerald-300 underline">
          Calcular liquidación: paquete y convención →
        </Link>
        {estado ? <span className="text-[11px] text-zinc-300">{estado}</span> : null}
      </div>
    </section>
  );
}
