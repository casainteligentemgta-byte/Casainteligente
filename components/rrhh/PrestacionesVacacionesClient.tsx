'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { apiUrl } from '@/lib/http/apiUrl';
import ComparacionPaquetePanel from '@/components/rrhh/ComparacionPaquetePanel';

type Fila = { empleado_id: string; trabajador: string; cedula: string };

export default function PrestacionesVacacionesClient({ vista }: { vista: 'prestaciones' | 'vacaciones' }) {
  const [ids, setIds] = useState<string[]>([]);
  const [filas, setFilas] = useState<Fila[]>([]);

  useEffect(() => {
    const mes = new Date().toISOString().slice(0, 7);
    (async () => {
      const res = await fetch(apiUrl('/api/rrhh/papeles-trabajo?tipo=trabajadores_activos&mes=' + mes), { credentials: 'include', cache: 'no-store' });
      const j = (await res.json().catch(() => ({}))) as { papel?: { filas?: Fila[] } };
      const f = j.papel?.filas ?? [];
      setFilas(f);
      setIds(f.map((x) => x.empleado_id));
    })();
  }, []);

  const titulo = vista === 'prestaciones' ? 'Prestaciones sociales' : 'Vacaciones';
  return (
    <div className="min-h-screen bg-[#0A0A0F] px-4 py-6 text-zinc-100">
      <div className="mx-auto max-w-5xl space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-white">{titulo}</h1>
          <p className="text-sm text-zinc-400">
            {vista === 'prestaciones'
              ? 'Garantía trimestral de 15 días más antigüedad, intereses del mes y anticipos hasta el 75 %. Esta pantalla es un resumen: el cálculo detallado y los anticipos siguen en Liquidaciones.'
              : 'Días ganados, programados, pagados y pendientes. Esta pantalla es un resumen: el detalle de vacaciones sigue en Liquidaciones.'}
          </p>
          <Link href="/rrhh/liquidaciones" className="text-sm text-sky-300 underline">
            Ir a liquidaciones
          </Link>
        </div>
        <p className="text-xs text-zinc-500">{filas.length} trabajador(es) activo(s).</p>
        {ids.length ? (
          <ComparacionPaquetePanel
            empleadoIds={ids}
            titulo={vista === 'prestaciones' ? 'Prestaciones: paquete y convención / LOTTT lado a lado' : 'Vacaciones incluidas en el paquete y calculadas por convención / LOTTT'}
          />
        ) : null}
        <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-sm text-zinc-300">
          <p className="font-semibold text-[#FFD60A]">Tipos de nómina</p>
          <p className="mt-1 text-xs text-zinc-400">Regular, Vacaciones, Anticipo de utilidades, Utilidades y Liquidación. Por ahora la nómina semanal y la de oficina siguen generando la nómina regular; los otros tipos se calculan en liquidaciones y novedades existentes.</p>
        </section>
      </div>
    </div>
  );
}
