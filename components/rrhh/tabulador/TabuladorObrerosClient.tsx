'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import RrhhSubnavEnlaces from '@/components/rrhh/RrhhSubnavEnlaces';
import { apiUrl } from '@/lib/http/apiUrl';

type Fila = { nivel: number; salario_diario_ves: number; vigencia_desde: string; referencia?: string | null };
type Cargo = { codigo: string; nombre: string; nivel: number };
type Datos = {
  fecha: string;
  vigente: Fila[];
  origen: string;
  historial: Fila[];
  cargos: Cargo[];
  salarioMinimoMensualVes: number;
  hint?: string;
};

const card = 'rounded-2xl border border-white/[0.06] bg-white/[0.03] p-4';
const input = 'w-full rounded-lg border border-white/10 bg-black/30 px-2.5 py-2 text-sm text-zinc-100';
const bs = (n: number | null | undefined) =>
  'Bs. ' + Number(n ?? 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function TabuladorObrerosClient() {
  const [d, setD] = useState<Datos | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [vigencia, setVigencia] = useState('');
  const [referencia, setReferencia] = useState('');
  const [valores, setValores] = useState<Record<number, string>>({});
  const [nivelAbierto, setNivelAbierto] = useState<number | null>(null);
  const [guardando, setGuardando] = useState(false);

  const cargar = useCallback(async () => {
    try {
      const r = await fetch(apiUrl('/api/rrhh/tabulador'), { cache: 'no-store' });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? 'No se pudo cargar el tabulador');
      setD(j as Datos);
      const v: Record<number, string> = {};
      for (const f of (j as Datos).vigente) v[f.nivel] = String(f.salario_diario_ves);
      setValores(v);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  const cargosPorNivel = useMemo(() => {
    const m: Record<number, Cargo[]> = {};
    for (const c of d?.cargos ?? []) (m[c.nivel] ??= []).push(c);
    return m;
  }, [d]);

  async function guardar() {
    setMsg(null);
    setError(null);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(vigencia)) {
      setError('Indica la fecha desde la que rige el nuevo tabulador.');
      return;
    }
    setGuardando(true);
    try {
      const niveles = Array.from({ length: 9 }, (_, i) => ({
        nivel: i + 1,
        salario_diario_ves: Number(String(valores[i + 1] ?? '').replace(',', '.')),
      }));
      const r = await fetch(apiUrl('/api/rrhh/tabulador'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ vigencia_desde: vigencia, referencia, niveles }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error([j.error, j.hint].filter(Boolean).join(' — '));
      setMsg('Tabulador guardado con vigencia desde ' + vigencia + '.');
      await cargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="min-h-screen bg-zinc-950 px-4 py-6 text-zinc-100">
      <div className="mx-auto max-w-4xl">
        <RrhhSubnavEnlaces className="mb-4" />
        <Link href="/rrhh" className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-zinc-200">
          <ArrowLeft className="h-3.5 w-3.5" /> RRHH
        </Link>
        <h1 className="text-xl font-bold">Tabulador de obreros</h1>
        <p className="mb-4 text-xs text-zinc-400">
          Salario básico diario de los obreros según el tabulador de la Convención Colectiva de la Construcción y el
          nivel de su cargo. Se usa en la nómina semanal, en la ficha y en las liquidaciones. El salario mínimo
          nacional ({bs(d?.salarioMinimoMensualVes)} al mes) queda para el personal de oficina y como base del tope
          del IVSS.
        </p>
        {error ? <p className="mb-2 text-xs text-red-400">{error}</p> : null}
        {msg ? <p className="mb-2 text-xs text-emerald-400">{msg}</p> : null}
        {d?.hint ? <p className="mb-2 text-xs text-amber-300">{d.hint}</p> : null}

        <section className={`${card} mb-4`}>
          <h2 className="mb-2 text-sm font-semibold">Tabulador vigente {d ? 'al ' + d.fecha : ''}</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-zinc-500">
                <tr>
                  <th className="py-1">Nivel</th>
                  <th>Bs./día</th>
                  <th>Bs./semana (7 días)</th>
                  <th>Vigente desde</th>
                  <th>Cargos</th>
                </tr>
              </thead>
              <tbody>
                {(d?.vigente ?? []).map((f) => (
                  <tr key={f.nivel} className="border-t border-white/5 align-top">
                    <td className="py-1.5 font-semibold">{f.nivel}</td>
                    <td>{bs(f.salario_diario_ves)}</td>
                    <td>{bs(Number(f.salario_diario_ves) * 7)}</td>
                    <td>{f.vigencia_desde}</td>
                    <td>
                      <button
                        type="button"
                        className="text-emerald-300 underline"
                        onClick={() => setNivelAbierto(nivelAbierto === f.nivel ? null : f.nivel)}
                      >
                        {(cargosPorNivel[f.nivel] ?? []).length} cargo(s)
                      </button>
                      {nivelAbierto === f.nivel ? (
                        <ul className="mt-1 text-[11px] text-zinc-400">
                          {(cargosPorNivel[f.nivel] ?? []).map((c) => (
                            <li key={c.codigo}>
                              {c.codigo} {c.nombre}
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {d?.vigente?.[0]?.referencia ? (
            <p className="mt-2 text-[11px] text-zinc-500">Referencia: {d.vigente[0].referencia}</p>
          ) : null}
        </section>

        <section className={`${card} mb-4`}>
          <h2 className="mb-2 text-sm font-semibold">Cargar un nuevo tabulador</h2>
          <div className="mb-3 grid gap-2 sm:grid-cols-2">
            <label className="text-xs text-zinc-400">
              Vigente desde
              <input type="date" className={input} value={vigencia} onChange={(e) => setVigencia(e.target.value)} />
            </label>
            <label className="text-xs text-zinc-400">
              Referencia (gaceta, acuerdo)
              <input className={input} value={referencia} onChange={(e) => setReferencia(e.target.value)} />
            </label>
          </div>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-9">
            {Array.from({ length: 9 }, (_, i) => i + 1).map((n) => (
              <label key={n} className="text-xs text-zinc-400">
                Nivel {n}
                <input
                  type="number"
                  step="0.01"
                  className={input}
                  value={valores[n] ?? ''}
                  onChange={(e) => setValores({ ...valores, [n]: e.target.value })}
                />
              </label>
            ))}
          </div>
          <button
            type="button"
            disabled={guardando}
            onClick={() => void guardar()}
            className="mt-3 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
          >
            {guardando ? 'Guardando…' : 'Guardar tabulador'}
          </button>
        </section>

        <section className={card}>
          <h2 className="mb-2 text-sm font-semibold">Historial</h2>
          <ul className="text-xs text-zinc-400">
            {(d?.historial ?? []).map((f, i) => (
              <li key={i}>
                {f.vigencia_desde} · nivel {f.nivel} · {bs(f.salario_diario_ves)}/día
                {f.referencia ? ' · ' + f.referencia : ''}
              </li>
            ))}
            {d && d.historial.length === 0 ? <li>Sin filas cargadas en la base de datos.</li> : null}
          </ul>
        </section>
      </div>
    </div>
  );
}
