'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FlaskConical, Plus, Ruler } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import {
  formatPorcentaje,
  formatUsd,
  porcentajeFisicoObra,
} from '@/lib/control-obra/calcularAvance';
import {
  conTimeout,
  esMigracionPendiente,
  mapearObra,
  mapearPartida,
  mensajeErrorControlObra,
} from '@/lib/control-obra/mapearFilas';
import { ESTADOS_OBRA_CONTROL, type EstadoObraControl, type ObraControl, type PartidaControl } from '@/lib/control-obra/tipos';
import NuevaObraPanel from '@/components/control-obra/NuevaObraPanel';

type Fila = ObraControl & {
  partidas: PartidaControl[];
  contratado: number;
  pct: number;
};

export default function ControlObraLista() {
  const router = useRouter();
  const [filas, setFilas] = useState<Fila[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [migracion, setMigracion] = useState(false);
  const [estado, setEstado] = useState<EstadoObraControl | 'todas'>('todas');
  const [muestra, setMuestra] = useState<'todas' | 'obras' | 'muestras'>('todas');
  const [nueva, setNueva] = useState(false);

  const cargar = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      const { data, error: e1 } = await conTimeout(
        supabase.from('obras').select('*').order('updated_at', { ascending: false }).limit(200),
      );
      if (e1) {
        setMigracion(esMigracionPendiente(e1.message));
        setError(mensajeErrorControlObra(e1.message));
        setFilas([]);
        setLoading(false);
        return;
      }
      const obras = ((data ?? []) as Record<string, unknown>[]).map(mapearObra).filter((o): o is ObraControl => Boolean(o));
      const ids = obras.map((o) => o.id);
      let partidas: PartidaControl[] = [];
      if (ids.length > 0) {
        const { data: pr } = await supabase.from('v_partidas_resumen').select('*').in('obra_id', ids);
        partidas = ((pr ?? []) as Record<string, unknown>[]).map(mapearPartida);
      }
      const porObra = new Map<string, PartidaControl[]>();
      for (const p of partidas) {
        const k = p.obra_id ?? '';
        const arr = porObra.get(k) ?? [];
        arr.push(p);
        porObra.set(k, arr);
      }
      setFilas(
        obras.map((o) => {
          const pts = porObra.get(o.id) ?? [];
          const contratado = pts.reduce((a, p) => a + p.cantidad_contratada * p.precio_unitario, 0);
          return { ...o, partidas: pts, contratado, pct: porcentajeFisicoObra(pts) };
        }),
      );
      setError(null);
      setMigracion(false);
    } catch (e) {
      setError(mensajeErrorControlObra(e instanceof Error ? e.message : undefined));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const visibles = useMemo(
    () =>
      filas.filter((f) => {
        if (estado !== 'todas' && f.estado !== estado) return false;
        if (muestra === 'muestras' && !f.es_muestra) return false;
        if (muestra === 'obras' && f.es_muestra) return false;
        return true;
      }),
    [estado, filas, muestra],
  );

  const kpis = useMemo(() => {
    const obras = filas.filter((f) => !f.es_muestra);
    const enEjec = obras.filter((f) => f.estado === 'en_ejecucion').length;
    const contratado = obras.reduce((a, f) => a + f.contratado, 0);
    const muestras = filas.filter((f) => f.es_muestra).length;
    return { total: obras.length, enEjec, contratado, muestras };
  }, [filas]);

  return (
    <main className="mx-auto min-h-screen max-w-5xl px-4 py-6 pb-24">
      <header className="flex min-w-0 flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-widest text-[var(--label-tertiary)]">
            Casa Inteligente
          </p>
          <h1 className="text-xl font-bold tracking-tight">Ejecución y Control de Obra</h1>
          <p className="mt-1 text-[13px] text-[var(--label-secondary)]">
            Mediciones, valuación neta y muestras sin costo.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/control-obra/muestras"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--separator)] px-3 text-[13px] font-medium"
          >
            <FlaskConical className="h-4 w-4" aria-hidden />
            Muestras
          </Link>
          <Link
            href="/control-obra/demo"
            className="inline-flex h-10 items-center rounded-xl border border-[var(--separator)] px-3 text-[13px] font-medium"
          >
            Demo
          </Link>
          <button
            type="button"
            onClick={() => setNueva(true)}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[var(--ios-blue)] px-3 text-[13px] font-semibold text-white"
          >
            <Plus className="h-4 w-4" aria-hidden />
            Nueva obra
          </button>
        </div>
      </header>

      <section className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Kpi label="Obras" value={String(kpis.total)} />
        <Kpi label="En ejecución" value={String(kpis.enEjec)} />
        <Kpi label="Contratado" value={formatUsd(kpis.contratado)} />
        <Kpi label="Muestras" value={String(kpis.muestras)} />
      </section>

      <div className="mt-4 flex min-w-0 gap-2 overflow-x-auto [scrollbar-width:none]">
        <Chip activo={estado === 'todas'} onClick={() => setEstado('todas')} label="Todos los estados" />
        {ESTADOS_OBRA_CONTROL.map((e) => (
          <Chip key={e.id} activo={estado === e.id} onClick={() => setEstado(e.id)} label={e.label} />
        ))}
      </div>
      <div className="mt-2 flex gap-2">
        <Chip activo={muestra === 'todas'} onClick={() => setMuestra('todas')} label="Todas" />
        <Chip activo={muestra === 'obras'} onClick={() => setMuestra('obras')} label="Obras reales" />
        <Chip activo={muestra === 'muestras'} onClick={() => setMuestra('muestras')} label="Muestras" />
      </div>

      {error ? (
        <p className="mt-4 rounded-xl border border-[var(--ios-orange)]/30 bg-[var(--ios-orange)]/10 px-3 py-2 text-[13px] text-[var(--ios-orange)]">
          {error}
          {migracion ? ' No se aplica sola: péguela en Supabase → SQL Editor.' : ''}
        </p>
      ) : null}

      {loading ? (
        <p className="mt-6 text-[13px] text-[var(--label-tertiary)]">Cargando…</p>
      ) : visibles.length === 0 && !error ? (
        <p className="mt-6 text-[13px] text-[var(--label-secondary)]">
          No hay obras con esos filtros. Cree una o abra la{' '}
          <Link href="/control-obra/demo" className="text-[var(--ios-blue)]">
            demo
          </Link>
          .
        </p>
      ) : (
        <ul className="mt-4 space-y-2">
          {visibles.map((f) => (
            <li key={f.id}>
              <Link
                href={`/control-obra/${f.id}`}
                className="flex min-w-0 items-center gap-3 rounded-2xl border border-[var(--glass-border)] bg-[var(--bg-secondary)] px-3 py-3"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--ios-blue)]/15 text-[var(--ios-blue)]">
                  <Ruler className="h-4 w-4" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="truncate text-[14px] font-semibold">{f.nombre}</span>
                    {f.es_muestra ? (
                      <span className="shrink-0 rounded-full bg-[var(--ios-orange)]/15 px-2 py-0.5 text-[10px] font-medium text-[var(--ios-orange)]">
                        Muestra
                      </span>
                    ) : null}
                  </span>
                  <span className="mt-0.5 block truncate text-[11px] text-[var(--label-tertiary)]">
                    {ESTADOS_OBRA_CONTROL.find((e) => e.id === f.estado)?.label} · {f.partidas.length} partidas ·{' '}
                    {formatPorcentaje(f.pct)} físico
                  </span>
                </span>
                <span className="shrink-0 text-[12px] font-semibold tabular-nums">{formatUsd(f.contratado)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {nueva ? (
        <NuevaObraPanel
          onCerrar={() => setNueva(false)}
          onCreada={(id) => {
            setNueva(false);
            router.push(`/control-obra/${id}`);
          }}
        />
      ) : null}
    </main>
  );
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-2xl border border-[var(--glass-border)] bg-[var(--bg-secondary)] px-3 py-2.5">
      <p className="truncate text-[10px] uppercase tracking-wide text-[var(--label-tertiary)]">{label}</p>
      <p className="truncate text-[15px] font-semibold tabular-nums">{value}</p>
    </div>
  );
}

function Chip({ activo, onClick, label }: { activo: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`shrink-0 rounded-full px-3 py-1 text-[12px] font-medium ${
        activo ? 'bg-[var(--ios-blue)] text-white' : 'bg-[var(--bg-tertiary)] text-[var(--label-secondary)]'
      }`}
    >
      {label}
    </button>
  );
}
