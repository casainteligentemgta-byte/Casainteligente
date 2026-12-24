'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Settings } from 'lucide-react';
import RrhhSubnavEnlaces from '@/components/rrhh/RrhhSubnavEnlaces';
import { apiUrl } from '@/lib/http/apiUrl';

type Fila = {
  id: string;
  nombre: string;
  cedula: string;
  oficio?: string;
  obra_nombre?: string | null;
  entidad_nombre?: string | null;
  estado?: string;
};

const card = 'rounded-2xl border border-white/[0.06] bg-white/[0.03] p-4';

export default function LiquidacionesListaClient() {
  const [filas, setFilas] = useState<Fila[]>([]);
  const [q, setQ] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const r = await fetch(apiUrl('/api/rrhh/trabajadores'), { cache: 'no-store' });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error ?? 'No se pudo cargar la lista');
        const lista = (j.trabajadores ?? j.items ?? j.data ?? []) as Array<Record<string, unknown>>;
        setFilas(
          lista.map((t) => ({
            id: String(t.id ?? ''),
            nombre: String(t.nombre ?? t.nombre_completo ?? ''),
            cedula: String(t.cedula ?? ''),
            oficio: String(t.oficio ?? t.cargo_nombre ?? ''),
            obra_nombre: (t.obra_nombre as string) ?? null,
            entidad_nombre: (t.entidad_nombre as string) ?? null,
            estado: (t.estado as string) ?? undefined,
          })),
        );
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setCargando(false);
      }
    })();
  }, []);

  const filtradas = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return filas;
    return filas.filter((f) => (f.nombre + ' ' + f.cedula + ' ' + (f.obra_nombre ?? '')).toLowerCase().includes(s));
  }, [filas, q]);

  return (
    <div className="min-h-screen bg-zinc-950 px-4 py-6 text-zinc-100">
      <div className="mx-auto max-w-4xl">
        <RrhhSubnavEnlaces className="mb-4" />
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <Link href="/rrhh" className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-zinc-200">
              <ArrowLeft className="h-3.5 w-3.5" /> RRHH
            </Link>
            <h1 className="text-xl font-bold">Liquidaciones, vacaciones, utilidades y prestaciones</h1>
            <p className="text-xs text-zinc-400">
              Elija un trabajador para ver lo acumulado y calcular su liquidación (paquete o convención).
            </p>
          </div>
          <Link
            href="/rrhh/liquidaciones/configuracion"
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 px-3 py-2 text-xs font-semibold hover:bg-white/5"
          >
            <Settings className="h-3.5 w-3.5" /> Configuración
          </Link>
          <Link
            href="/rrhh/nomina-oficina"
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 px-3 py-2 text-xs font-semibold hover:bg-white/5"
          >
            Nómina de oficina
          </Link>
          <Link
            href="/rrhh/egresos"
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 px-3 py-2 text-xs font-semibold hover:bg-white/5"
          >
            Egresos y liquidación final
          </Link>
          <Link
            href="/rrhh/tabulador"
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 px-3 py-2 text-xs font-semibold hover:bg-white/5"
          >
            Tabulador de obreros
          </Link>
          <Link
            href="/rrhh/reportes"
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 px-3 py-2 text-xs font-semibold hover:bg-white/5"
          >
            Reportes
          </Link>
        </div>

        <section className={card}>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar por nombre, cédula u obra"
            className="mb-3 w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-sm"
          />
          {cargando ? <p className="text-xs text-zinc-500">Cargando trabajadores…</p> : null}
          {error ? <p className="text-xs text-red-400">{error}</p> : null}
          {!cargando && !error && filtradas.length === 0 ? (
            <p className="text-xs text-zinc-500">No hay trabajadores para mostrar.</p>
          ) : null}
          <ul className="divide-y divide-white/5">
            {filtradas.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <div>
                  <p className="font-semibold">{f.nombre || 'Sin nombre'}</p>
                  <p className="text-xs text-zinc-500">
                    {[f.cedula, f.oficio, f.obra_nombre, f.entidad_nombre].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <Link
                  href={'/rrhh/liquidaciones/' + f.id}
                  className="rounded-lg bg-emerald-600/80 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-600"
                >
                  Ver liquidación
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
