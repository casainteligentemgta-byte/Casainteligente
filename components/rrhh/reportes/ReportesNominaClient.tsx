'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { apiUrl } from '@/lib/http/apiUrl';

const TIPOS = [
  { valor: 'nomina', etiqueta: 'Nómina por período' },
  { valor: 'ivss', etiqueta: 'IVSS y RPE' },
  { valor: 'faov', etiqueta: 'FAOV (BANAVIH)' },
  { valor: 'inces', etiqueta: 'INCES' },
  { valor: 'costo_obra', etiqueta: 'Costo laboral por obra' },
  { valor: 'acumulados', etiqueta: 'Prestaciones y vacaciones acumuladas' },
  { valor: 'liquidaciones', etiqueta: 'Liquidaciones pagadas' },
];

type Col = { clave: string; titulo: string; tipo?: string };
type Rep = {
  titulo: string;
  columnas: Col[];
  filas: Array<Record<string, string | number | null>>;
  totales: Record<string, number>;
  notas: string[];
};

const card = 'rounded-2xl border border-white/[0.06] bg-white/[0.03] p-4 print:border-0 print:bg-white print:p-0';
const input = 'w-full rounded-lg border border-white/10 bg-black/30 px-2.5 py-2 text-sm text-zinc-100 print:hidden';

function fmt(v: unknown, tipo?: string) {
  if (v == null || v === '') return '';
  if (tipo === 'num') return Number(v).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return String(v);
}

export default function ReportesNominaClient() {
  const [tipo, setTipo] = useState('nomina');
  const [entidad, setEntidad] = useState('');
  const [proyecto, setProyecto] = useState('');
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [periodo, setPeriodo] = useState('');
  const [rep, setRep] = useState<Rep | null>(null);
  const [entidades, setEntidades] = useState<Array<{ id: string; nombre: string }>>([]);
  const [proyectos, setProyectos] = useState<Array<{ id: string; nombre: string; entidad_id: string | null }>>([]);
  const [periodos, setPeriodos] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);

  const qs = useCallback(
    (formato?: string) => {
      const p = new URLSearchParams({ tipo });
      if (entidad) p.set('entidad_id', entidad);
      if (proyecto) p.set('proyecto_id', proyecto);
      if (desde) p.set('desde', desde);
      if (hasta) p.set('hasta', hasta);
      if (periodo) p.set('periodo', periodo);
      if (formato) p.set('formato', formato);
      return p.toString();
    },
    [tipo, entidad, proyecto, desde, hasta, periodo],
  );

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const r = await fetch(apiUrl('/api/rrhh/reportes?' + qs()), { cache: 'no-store' });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? 'No se pudo generar el reporte');
      setRep(j.reporte);
      setEntidades(j.entidades ?? []);
      setProyectos(j.proyectos ?? []);
      setPeriodos(j.periodos ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setCargando(false);
    }
  }, [qs]);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  const obras = proyectos.filter((p) => !entidad || p.entidad_id === entidad);
  const empresaNombre = entidades.find((e) => e.id === entidad)?.nombre ?? 'Todas las empresas';

  return (
    <div className="min-h-screen bg-zinc-950 px-4 py-6 text-zinc-100 print:bg-white print:text-black">
      <style>{`@media print { .no-print { display: none !important; } }`}</style>
      <div className="mx-auto max-w-6xl">
        <div className="no-print">
          <Link href="/rrhh" className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-zinc-200">
            <ArrowLeft className="h-3.5 w-3.5" /> RRHH
          </Link>
        </div>
        <h1 className="text-xl font-bold">Reportes de nómina</h1>
        <p className="mb-4 text-xs text-zinc-400 print:text-black">
          {empresaNombre}
          {desde || hasta ? ` · ${desde || '…'} a ${hasta || '…'}` : ''}
          {periodo ? ` · semana del ${periodo}` : ''}
        </p>

        <section className={`${card} no-print mb-4`}>
          <div className="grid gap-2 sm:grid-cols-3">
            <label className="text-xs text-zinc-400">
              Reporte
              <select className={input} value={tipo} onChange={(e) => setTipo(e.target.value)}>
                {TIPOS.map((t) => (
                  <option key={t.valor} value={t.valor}>
                    {t.etiqueta}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs text-zinc-400">
              Empresa
              <select className={input} value={entidad} onChange={(e) => { setEntidad(e.target.value); setProyecto(''); }}>
                <option value="">Todas</option>
                {entidades.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.nombre}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs text-zinc-400">
              Obra
              <select className={input} value={proyecto} onChange={(e) => setProyecto(e.target.value)}>
                <option value="">Todas</option>
                {obras.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nombre}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs text-zinc-400">
              Desde
              <input type="date" className={input} value={desde} onChange={(e) => setDesde(e.target.value)} />
            </label>
            <label className="text-xs text-zinc-400">
              Hasta
              <input type="date" className={input} value={hasta} onChange={(e) => setHasta(e.target.value)} />
            </label>
            <label className="text-xs text-zinc-400">
              Período (semana)
              <select className={input} value={periodo} onChange={(e) => setPeriodo(e.target.value)}>
                <option value="">Todos</option>
                {periodos.map((p) => (
                  <option key={p} value={p}>
                    Semana del {p}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <a href={apiUrl('/api/rrhh/reportes?' + qs('csv'))} className="rounded-xl border border-white/10 px-3 py-2 text-xs font-semibold hover:bg-white/5">
              Descargar CSV
            </a>
            <a href={apiUrl('/api/rrhh/reportes?' + qs('xlsx'))} className="rounded-xl border border-white/10 px-3 py-2 text-xs font-semibold hover:bg-white/5">
              Descargar Excel
            </a>
            <button type="button" onClick={() => window.print()} className="rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white">
              Imprimir / PDF
            </button>
          </div>
        </section>

        {error ? <p className="mb-2 text-xs text-red-400">{error}</p> : null}
        <section className={card}>
          <h2 className="mb-2 text-sm font-semibold">{rep?.titulo ?? ''}</h2>
          {cargando ? <p className="text-xs text-zinc-500">Generando…</p> : null}
          {rep && rep.filas.length === 0 && !cargando ? <p className="text-xs text-zinc-500">Sin datos para estos filtros.</p> : null}
          {rep ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-zinc-500 print:text-black">
                  <tr>
                    {rep.columnas.map((c) => (
                      <th key={c.clave} className={`py-1 pr-2 ${c.tipo === 'num' ? 'text-right' : ''}`}>
                        {c.titulo}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rep.filas.map((f, i) => (
                    <tr key={i} className="border-t border-white/5 print:border-zinc-300">
                      {rep.columnas.map((c) => (
                        <td key={c.clave} className={`py-1 pr-2 ${c.tipo === 'num' ? 'text-right' : ''}`}>
                          {fmt(f[c.clave], c.tipo)}
                        </td>
                      ))}
                    </tr>
                  ))}
                  {rep.filas.length > 0 ? (
                    <tr className="border-t border-white/20 font-bold print:border-black">
                      {rep.columnas.map((c, i) => (
                        <td key={c.clave} className={`py-1 pr-2 ${c.tipo === 'num' ? 'text-right' : ''}`}>
                          {i === 0 ? 'Totales' : rep.totales[c.clave] != null ? fmt(rep.totales[c.clave], 'num') : ''}
                        </td>
                      ))}
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          ) : null}
          {rep?.notas?.length ? (
            <ul className="mt-2 list-disc pl-4 text-[11px] text-zinc-500 print:text-black">
              {rep.notas.map((n, i) => (
                <li key={i}>{n}</li>
              ))}
            </ul>
          ) : null}
        </section>
      </div>
    </div>
  );
}
