'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { apiUrl } from '@/lib/http/apiUrl';
import ComparacionPaquetePanel from '@/components/rrhh/ComparacionPaquetePanel';

type Ari = {
  empleado_id: string;
  anio: number;
  porcentaje_retencion: number | null;
  remuneracion_anual_estimada_ves: number | null;
  cargas_familiares: number;
  tipo_desgravamen: string;
};

/** Declaración AR-I del trabajador en su ficha: porcentaje de retención de ISLR. */
export default function IslrAriFicha({ empleadoId }: { empleadoId: string }) {
  const anioActual = new Date().getFullYear();
  const [ari, setAri] = useState<Ari | null>(null);
  const [anio, setAnio] = useState<number | null>(null);
  const [estado, setEstado] = useState<'cargando' | 'ok' | 'oculto'>('cargando');

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        for (const a of [anioActual, anioActual - 1]) {
          const res = await fetch(apiUrl(`/api/rrhh/islr?anio=${a}`), { credentials: 'include', cache: 'no-store' });
          if (!res.ok) {
            if (vivo) setEstado('oculto');
            return;
          }
          const j = (await res.json()) as { aris?: Ari[] };
          const found = (j.aris ?? []).find((x) => x.empleado_id === empleadoId);
          if (found) {
            if (vivo) {
              setAri(found);
              setAnio(a);
              setEstado('ok');
            }
            return;
          }
        }
        if (vivo) {
          setAnio(anioActual);
          setEstado('ok');
        }
      } catch {
        if (vivo) setEstado('oculto');
      }
    })();
    return () => {
      vivo = false;
    };
  }, [empleadoId, anioActual]);

  if (estado !== 'ok') return null;
  const pct =
    ari?.porcentaje_retencion != null
      ? `${Number(ari.porcentaje_retencion).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 4 })} %`
      : 'Sin retención';

  return (
    <section className="mb-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
      <div className="flex items-center justify-between">
        <p className="text-[10px] font-bold uppercase tracking-wide text-zinc-500">ISLR · Declaración AR-I</p>
        <Link href="/rrhh/islr" className="text-[11px] text-sky-300">
          Gestionar ISLR
        </Link>
      </div>
      <p className="mt-2 text-sm">
        Porcentaje de retención: <span className="font-semibold text-[#FFD60A]">{pct}</span>
        {anio ? <span className="text-xs text-zinc-500"> · año {anio}</span> : null}
      </p>
      {ari ? (
        <p className="text-xs text-zinc-400">
          {ari.remuneracion_anual_estimada_ves != null
            ? `Remuneración anual estimada Bs. ${Number(ari.remuneracion_anual_estimada_ves).toLocaleString('es-VE', { minimumFractionDigits: 2 })}`
            : 'Sin remuneración estimada'}
          {' · '}
          {ari.tipo_desgravamen === 'detallado' ? 'desgravámenes detallados' : 'deducción única'}
          {' · cargas familiares: '}
          {ari.cargas_familiares ?? 0}
        </p>
      ) : (
        <p className="text-xs text-zinc-500">Este trabajador no tiene AR-I registrado. Sin AR-I la nómina no le retiene ISLR.</p>
      )}
      <p className="mt-2 text-[11px] text-amber-200">
        La reforma del Código Orgánico Tributario aprobada el 21/12/2026 está pendiente de publicación y podría cambiar la unidad tributaria desde el 31/12/2026.
      </p>
      <a
        className="mt-2 inline-block text-[11px] text-sky-300 underline"
        href={apiUrl(`/api/rrhh/islr/arc/${empleadoId}?anio=${anio ?? anioActual}`)}
        target="_blank"
        rel="noreferrer"
      >
        Ver comprobante AR-C
      </a>
      <div className="mt-3">
        <ComparacionPaquetePanel empleadoId={empleadoId} titulo="Paquete y convención / LOTTT" />
      </div>
    </section>
  );
}
