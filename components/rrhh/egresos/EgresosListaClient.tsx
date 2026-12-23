'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import RrhhSubnavEnlaces from '@/components/rrhh/RrhhSubnavEnlaces';
import { apiUrl } from '@/lib/http/apiUrl';

const MOTIVOS = [
  { valor: 'renuncia', etiqueta: 'Renuncia' },
  { valor: 'despido_justificado', etiqueta: 'Despido justificado' },
  { valor: 'despido_injustificado', etiqueta: 'Despido injustificado' },
  { valor: 'fin_obra', etiqueta: 'Fin de obra' },
  { valor: 'mutuo_acuerdo', etiqueta: 'Mutuo acuerdo' },
];
const etiquetaMotivo = (m: string) => MOTIVOS.find((x) => x.valor === m)?.etiqueta ?? m;

type Egreso = {
  id: string;
  empleado_id: string;
  fecha_egreso: string;
  motivo: string;
  estado: string;
  trabajador: { nombre: string; cedula: string; cargo: string } | null;
  liquidacion: { estado: string; total_usd: number; estado_firma: string } | null;
};
type Trab = { id: string; nombre: string; cedula: string };

const card = 'rounded-2xl border border-white/[0.06] bg-white/[0.03] p-4';
const input = 'w-full rounded-lg border border-white/10 bg-black/30 px-2.5 py-2 text-sm text-zinc-100';

export default function EgresosListaClient() {
  const [egresos, setEgresos] = useState<Egreso[]>([]);
  const [trabs, setTrabs] = useState<Trab[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [empleadoId, setEmpleadoId] = useState('');
  const [fecha, setFecha] = useState(new Date().toISOString().slice(0, 10));
  const [motivo, setMotivo] = useState('renuncia');
  const [notas, setNotas] = useState('');
  const [busq, setBusq] = useState('');
  const [guardando, setGuardando] = useState(false);

  const cargar = useCallback(async () => {
    try {
      const r = await fetch(apiUrl('/api/rrhh/egresos'), { cache: 'no-store' });
      const j = await r.json();
      if (!r.ok) {
        setHint(j.hint ?? null);
        throw new Error(j.error ?? 'No se pudieron cargar los egresos');
      }
      setEgresos(j.egresos ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    try {
      const r = await fetch(apiUrl('/api/rrhh/trabajadores'), { cache: 'no-store' });
      const j = await r.json();
      const lista = (j.trabajadores ?? j.items ?? j.data ?? []) as Array<Record<string, unknown>>;
      setTrabs(
        lista.map((t) => ({
          id: String(t.id ?? ''),
          nombre: String(t.nombre ?? t.nombre_completo ?? ''),
          cedula: String(t.cedula ?? ''),
        })),
      );
    } catch {
      /* lista opcional */
    }
  }, []);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  async function registrar() {
    setError(null);
    if (!empleadoId) {
      setError('Selecciona el trabajador.');
      return;
    }
    setGuardando(true);
    try {
      const r = await fetch(apiUrl('/api/rrhh/egresos'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ empleado_id: empleadoId, fecha_egreso: fecha, motivo, notas }),
      });
      const j = await r.json();
      if (!r.ok) {
        if (j.egreso_id) window.location.href = '/rrhh/egresos/' + j.egreso_id;
        throw new Error([j.error, j.hint].filter(Boolean).join(' — '));
      }
      window.location.href = '/rrhh/egresos/' + j.egreso.id;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setGuardando(false);
    }
  }

  const filtrados = trabs.filter((t) =>
    (t.nombre + ' ' + t.cedula).toLowerCase().includes(busq.toLowerCase()),
  );

  return (
    <div className="min-h-screen bg-zinc-950 px-4 py-6 text-zinc-100">
      <div className="mx-auto max-w-4xl">
        <RrhhSubnavEnlaces className="mb-4" />
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <Link href="/rrhh" className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-zinc-200">
              <ArrowLeft className="h-3.5 w-3.5" /> RRHH
            </Link>
            <h1 className="text-xl font-bold">Egresos y liquidación final</h1>
            <p className="text-xs text-zinc-400">
              Registra el egreso del trabajador y calcula su finiquito: salario pendiente, beneficios según su forma de
              cobro (paquete o convención), indemnización si corresponde y descuento de anticipos.
            </p>
          </div>
          <div className="flex gap-2">
            <Link href="/rrhh/tabulador" className="rounded-xl border border-white/10 px-3 py-2 text-xs font-semibold hover:bg-white/5">
              Tabulador
            </Link>
            <Link href="/rrhh/reportes" className="rounded-xl border border-white/10 px-3 py-2 text-xs font-semibold hover:bg-white/5">
              Reportes
            </Link>
          </div>
        </div>
        {error ? <p className="mb-2 text-xs text-red-400">{error}</p> : null}
        {hint ? <p className="mb-2 text-xs text-amber-300">{hint}</p> : null}

        <section className={`${card} mb-4`}>
          <h2 className="mb-2 text-sm font-semibold">Registrar egreso</h2>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="text-xs text-zinc-400">
              Buscar trabajador
              <input className={input} value={busq} onChange={(e) => setBusq(e.target.value)} placeholder="Nombre o cédula" />
            </label>
            <label className="text-xs text-zinc-400">
              Trabajador
              <select className={input} value={empleadoId} onChange={(e) => setEmpleadoId(e.target.value)}>
                <option value="">Selecciona…</option>
                {filtrados.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nombre} {t.cedula ? '· ' + t.cedula : ''}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs text-zinc-400">
              Fecha de egreso
              <input type="date" className={input} value={fecha} onChange={(e) => setFecha(e.target.value)} />
            </label>
            <label className="text-xs text-zinc-400">
              Motivo
              <select className={input} value={motivo} onChange={(e) => setMotivo(e.target.value)}>
                {MOTIVOS.map((m) => (
                  <option key={m.valor} value={m.valor}>
                    {m.etiqueta}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs text-zinc-400 sm:col-span-2">
              Notas
              <textarea className={input} rows={2} value={notas} onChange={(e) => setNotas(e.target.value)} />
            </label>
          </div>
          <button
            type="button"
            disabled={guardando}
            onClick={() => void registrar()}
            className="mt-3 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
          >
            {guardando ? 'Registrando…' : 'Registrar egreso'}
          </button>
          <p className="mt-2 text-[11px] text-zinc-500">Al registrarlo, el trabajador pasa a estatus «egresado».</p>
        </section>

        <section className={card}>
          <h2 className="mb-2 text-sm font-semibold">Egresos registrados</h2>
          {egresos.length === 0 ? <p className="text-xs text-zinc-500">No hay egresos registrados.</p> : null}
          <ul className="divide-y divide-white/5">
            {egresos.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <div>
                  <p className="font-semibold">{e.trabajador?.nombre ?? 'Trabajador'}</p>
                  <p className="text-xs text-zinc-500">
                    {[e.trabajador?.cedula, e.trabajador?.cargo, e.fecha_egreso, etiquetaMotivo(e.motivo)].filter(Boolean).join(' · ')}
                    {' · '}egreso {e.estado}
                    {e.liquidacion ? ` · liquidación ${e.liquidacion.estado} · USD ${Number(e.liquidacion.total_usd).toFixed(2)}` : ''}
                  </p>
                </div>
                <Link
                  href={'/rrhh/egresos/' + e.id}
                  className="rounded-lg bg-emerald-600/80 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-600"
                >
                  Abrir
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
