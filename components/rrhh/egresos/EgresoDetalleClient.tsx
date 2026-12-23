'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { apiUrl } from '@/lib/http/apiUrl';

type Linea = { codigo: string; concepto: string; usd: number; ves: number; detalle?: string };
type Resultado = { lineas: Linea[]; totalUsd: number; totalVes: number; tasaBcv: number; notas: string[] };
type Liq = {
  id: string;
  estado: string;
  estado_firma: string;
  token: string | null;
  total_usd: number;
  total_ves: number;
  detalle: Resultado;
  created_at: string;
  firma_at?: string | null;
};
type Datos = {
  egreso: {
    id: string;
    empleado_id: string;
    fecha_ingreso: string | null;
    fecha_egreso: string;
    motivo: string;
    notas: string | null;
    estado: string;
  };
  contexto: { trabajador: { nombre: string; cedula: string; oficio: string; entidad_nombre: string | null } } | null;
  previa: {
    salarioDiarioUsd: number;
    origenSalario: string | null;
    pendientes: { dias: number; origen: string };
    anticipos: { usados: number; ficha: number; adelantosPrestaciones: number };
    modalidad: string;
    final: { resultado: Resultado; resumen: Record<string, number | string | boolean> };
  } | null;
  previaError: string | null;
  liquidaciones: Liq[];
};

const MOTIVO: Record<string, string> = {
  renuncia: 'Renuncia',
  despido_justificado: 'Despido justificado',
  despido_injustificado: 'Despido injustificado',
  fin_obra: 'Fin de obra',
  mutuo_acuerdo: 'Mutuo acuerdo',
};
const card = 'rounded-2xl border border-white/[0.06] bg-white/[0.03] p-4';
const input = 'w-full rounded-lg border border-white/10 bg-black/30 px-2.5 py-2 text-sm text-zinc-100';
const usd = (n: unknown) => 'USD ' + Number(n ?? 0).toFixed(2);
const ves = (n: unknown) => 'Bs. ' + Number(n ?? 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function Tabla({ r }: { r: Resultado }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs">
        <thead className="text-zinc-500">
          <tr>
            <th className="py-1">Concepto</th>
            <th className="text-right">USD</th>
            <th className="text-right">Bs.</th>
          </tr>
        </thead>
        <tbody>
          {r.lineas.map((l, i) => (
            <tr key={i} className="border-t border-white/5 align-top">
              <td className="py-1.5 pr-2">
                {l.concepto}
                {l.detalle ? <span className="block text-[10px] text-zinc-500">{l.detalle}</span> : null}
              </td>
              <td className="text-right">{Number(l.usd).toFixed(2)}</td>
              <td className="text-right">{Number(l.ves).toLocaleString('es-VE', { minimumFractionDigits: 2 })}</td>
            </tr>
          ))}
          <tr className="border-t border-white/20 font-bold">
            <td className="py-1.5">Total a pagar</td>
            <td className="text-right">{usd(r.totalUsd)}</td>
            <td className="text-right">{ves(r.totalVes)}</td>
          </tr>
        </tbody>
      </table>
      {r.notas?.length ? (
        <ul className="mt-2 list-disc pl-4 text-[11px] text-zinc-500">
          {r.notas.map((n, i) => (
            <li key={i}>{n}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export default function EgresoDetalleClient({ egresoId }: { egresoId: string }) {
  const [d, setD] = useState<Datos | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [calc, setCalc] = useState<Resultado | null>(null);
  const [salario, setSalario] = useState('');
  const [dias, setDias] = useState('');
  const [anticipos, setAnticipos] = useState('');
  const [prestamos, setPrestamos] = useState('');
  const [indem, setIndem] = useState('');
  const [septimaSemanas, setSeptimaSemanas] = useState('');
  const [septimaUsd, setSeptimaUsd] = useState('');
  const [septimaPagadas, setSeptimaPagadas] = useState('');
  const [otros, setOtros] = useState('');
  const [otrosConcepto, setOtrosConcepto] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const cargar = useCallback(async () => {
    try {
      const r = await fetch(apiUrl('/api/rrhh/egresos/' + egresoId), { cache: 'no-store' });
      const j = await r.json();
      if (!r.ok) throw new Error([j.error, j.hint].filter(Boolean).join(' — '));
      const datos = j as Datos;
      setD(datos);
      if (datos.previa) {
        setSalario((s) => s || String(datos.previa!.salarioDiarioUsd));
        setDias((s) => s || String(datos.previa!.pendientes.dias));
        setAnticipos((s) => s || String(datos.previa!.anticipos.usados));
        setCalc(datos.previa.final.resultado);
      } else if (datos.previaError) setError(datos.previaError);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [egresoId]);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  function cuerpo(guardar: boolean) {
    const n = (s: string) => (s.trim() === '' ? null : Number(s.replace(',', '.')));
    return {
      guardar,
      salario_diario_usd: n(salario),
      dias_pendientes: n(dias),
      anticipos_usd: n(anticipos),
      prestamos_usd: n(prestamos),
      indemnizacion_manual_usd: n(indem),
      otros_usd: n(otros),
      otros_concepto: otrosConcepto || null,
      septima_semanas_manual: n(septimaSemanas),
      septima_manual_usd: n(septimaUsd),
      septima_semanas_pagadas: n(septimaPagadas),
    };
  }

  async function calcular(guardar: boolean) {
    setError(null);
    setOcupado(true);
    try {
      const r = await fetch(apiUrl('/api/rrhh/egresos/' + egresoId + '/liquidacion'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(cuerpo(guardar)),
      });
      const j = await r.json();
      if (!r.ok) throw new Error([j.error, j.hint].filter(Boolean).join(' — '));
      setCalc(j.final.resultado);
      if (guardar) await cargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }

  async function cambiarEstado(id: string, estado: string) {
    setError(null);
    const r = await fetch(apiUrl('/api/rrhh/liquidaciones/' + id), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ estado }),
    });
    const j = await r.json();
    if (!r.ok) setError(j.error ?? 'No se pudo cambiar el estado');
    await cargar();
  }

  async function anularEgreso() {
    if (!window.confirm('¿Anular este egreso? El trabajador volverá a su estatus anterior.')) return;
    const r = await fetch(apiUrl('/api/rrhh/egresos/' + egresoId), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accion: 'anular' }),
    });
    const j = await r.json();
    if (!r.ok) setError(j.error ?? 'No se pudo anular');
    await cargar();
  }

  async function copiarEnlace(l: Liq) {
    const url = window.location.origin + '/registro/liquidacion/' + l.id + '?token=' + encodeURIComponent(l.token ?? '');
    try {
      await navigator.clipboard.writeText(url);
      window.alert('Enlace de firma copiado. Compártelo con el trabajador.');
    } catch {
      window.prompt('Enlace de firma:', url);
    }
  }

  const e = d?.egreso;
  const t = d?.contexto?.trabajador;

  return (
    <div className="min-h-screen bg-zinc-950 px-4 py-6 text-zinc-100">
      <div className="mx-auto max-w-4xl">
        <Link href="/rrhh/egresos" className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-zinc-200">
          <ArrowLeft className="h-3.5 w-3.5" /> Egresos
        </Link>
        <h1 className="text-xl font-bold">Liquidación final {t ? '· ' + t.nombre : ''}</h1>
        {e ? (
          <p className="mb-4 text-xs text-zinc-400">
            {[t?.cedula, t?.oficio, t?.entidad_nombre].filter(Boolean).join(' · ')} · ingreso {e.fecha_ingreso ?? '—'} ·
            egreso {e.fecha_egreso} · {MOTIVO[e.motivo] ?? e.motivo} · estado: {e.estado}
            {e.notas ? ' · ' + e.notas : ''}
          </p>
        ) : null}
        {error ? <p className="mb-2 text-xs text-red-400">{error}</p> : null}

        {e && e.estado !== 'anulado' ? (
          <section className={`${card} mb-4`}>
            <h2 className="mb-2 text-sm font-semibold">Datos del finiquito</h2>
            <div className="grid gap-2 sm:grid-cols-3">
              <label className="text-xs text-zinc-400">
                Salario diario (USD)
                <input className={input} value={salario} onChange={(ev) => setSalario(ev.target.value)} />
                {d?.previa?.origenSalario === 'tabulador' ? (
                  <span className="text-[10px] text-zinc-500">Del tabulador según el cargo</span>
                ) : null}
              </label>
              <label className="text-xs text-zinc-400">
                Días de salario pendientes
                <input className={input} value={dias} onChange={(ev) => setDias(ev.target.value)} />
                {d?.previa ? <span className="text-[10px] text-zinc-500">{d.previa.pendientes.origen}</span> : null}
              </label>
              <label className="text-xs text-zinc-400">
                Anticipos / adelantos (USD)
                <input className={input} value={anticipos} onChange={(ev) => setAnticipos(ev.target.value)} />
              </label>
              <label className="text-xs text-zinc-400">
                Préstamos pendientes (USD)
                <input className={input} value={prestamos} onChange={(ev) => setPrestamos(ev.target.value)} />
              </label>
              <label className="text-xs text-zinc-400">
                Indemnización art. 92 manual (USD)
                <input className={input} value={indem} onChange={(ev) => setIndem(ev.target.value)} placeholder="Automática" />
              </label>
              <label className="text-xs text-zinc-400">
                Cl. SÉPTIMA: semanas adicionales (manual)
                <input className={input} value={septimaSemanas} onChange={(ev) => setSeptimaSemanas(ev.target.value)} placeholder="Automático" />
                <span className="text-[10px] text-zinc-500">Automático: días calendario ÷ 7 = semanas; una adicional cada 4, a monto fijo (USD 90 ayudante / USD 115 clasificado)</span>
              </label>
              <label className="text-xs text-zinc-400">
                Cl. SÉPTIMA: monto manual (USD)
                <input className={input} value={septimaUsd} onChange={(ev) => setSeptimaUsd(ev.target.value)} placeholder="Automático" />
              </label>
              <label className="text-xs text-zinc-400">
                Cl. SÉPTIMA: semanas adicionales ya pagadas
                <input className={input} value={septimaPagadas} onChange={(ev) => setSeptimaPagadas(ev.target.value)} placeholder="0" />
              </label>
              <label className="text-xs text-zinc-400">
                Otros conceptos (USD)
                <input className={input} value={otros} onChange={(ev) => setOtros(ev.target.value)} />
                <input
                  className={`${input} mt-1`}
                  value={otrosConcepto}
                  onChange={(ev) => setOtrosConcepto(ev.target.value)}
                  placeholder="Descripción"
                />
              </label>
            </div>
            {d?.previa ? (
              <p className="mt-2 text-[11px] text-zinc-400">Forma de cobro de la ficha: {d.previa.modalidad}</p>
            ) : null}
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                disabled={ocupado}
                onClick={() => void calcular(false)}
                className="rounded-xl border border-white/10 px-4 py-2 text-xs font-semibold hover:bg-white/5"
              >
                Calcular vista previa
              </button>
              <button
                type="button"
                disabled={ocupado}
                onClick={() => void calcular(true)}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                Guardar liquidación final
              </button>
            </div>
          </section>
        ) : null}

        {calc ? (
          <section className={`${card} mb-4`}>
            <h2 className="mb-2 text-sm font-semibold">Cálculo</h2>
            <Tabla r={calc} />
          </section>
        ) : null}

        <section className={`${card} mb-4`}>
          <h2 className="mb-2 text-sm font-semibold">Liquidaciones finales guardadas</h2>
          {(d?.liquidaciones ?? []).length === 0 ? <p className="text-xs text-zinc-500">Ninguna todavía.</p> : null}
          <ul className="divide-y divide-white/5">
            {(d?.liquidaciones ?? []).map((l) => (
              <li key={l.id} className="py-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {l.created_at.slice(0, 10)} · {usd(l.total_usd)} · {ves(l.total_ves)} · estado {l.estado} · firma{' '}
                    {l.estado_firma}
                  </span>
                  <span className="flex flex-wrap gap-1.5">
                    <a
                      href={apiUrl('/api/rrhh/liquidaciones/' + l.id + '/pdf')}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-lg border border-white/10 px-2 py-1 hover:bg-white/5"
                    >
                      PDF
                    </a>
                    {l.estado !== 'anulada' && l.token ? (
                      <button type="button" onClick={() => void copiarEnlace(l)} className="rounded-lg border border-white/10 px-2 py-1 hover:bg-white/5">
                        Enlace de firma
                      </button>
                    ) : null}
                    {l.estado === 'calculada' ? (
                      <button type="button" onClick={() => void cambiarEstado(l.id, 'aprobada')} className="rounded-lg bg-emerald-600/80 px-2 py-1 font-semibold text-white">
                        Aprobar
                      </button>
                    ) : null}
                    {l.estado === 'aprobada' ? (
                      <button type="button" onClick={() => void cambiarEstado(l.id, 'pagada')} className="rounded-lg bg-sky-600/80 px-2 py-1 font-semibold text-white">
                        Marcar pagada
                      </button>
                    ) : null}
                    {l.estado === 'calculada' || l.estado === 'aprobada' ? (
                      <button type="button" onClick={() => void cambiarEstado(l.id, 'anulada')} className="rounded-lg border border-red-400/40 px-2 py-1 text-red-300">
                        Anular
                      </button>
                    ) : null}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </section>

        {e && e.estado === 'registrado' ? (
          <button type="button" onClick={() => void anularEgreso()} className="text-xs text-red-300 underline">
            Anular egreso
          </button>
        ) : null}
      </div>
    </div>
  );
}
