'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { ETIQUETA_ESTADO_ASISTENCIA, type EstadoAsistencia } from '@/lib/rrhh/asistencia/estados';
import { etiquetaDowIso } from '@/lib/rrhh/asistencia/resumenSemanal';
import { lunesDeSemanaIso } from '@/lib/nomina/semanaIsoNomina';
import { hrefAsistenciaDiaria, hrefListaTrabajadores } from '@/lib/rrhh/hrefTrabajadores';
import { apiUrl } from '@/lib/http/apiUrl';
import { muestraCierreSemanal, respuestaPideMuestraLocal } from '@/lib/rrhh/asistencia/muestraSinSesion';

type Fila = {
  id: string;
  nombre: string;
  oficio: string;
  resumen: {
    dias_laborables: number;
    dias_trabajados: number;
    dias_descanso: number;
    dias_ausente: number;
    horas_extra: number;
    horas_nocturnas: number;
    dias_feriado: number;
    por_fecha: Record<string, EstadoAsistencia>;
  } | null;
  prefill: { dias_laborados: number; fuente: string } | null;
};

export default function CierreSemanalAsistencia(props: {
  obraId?: string | null;
  proyectoId?: string | null;
  semanaInicial?: string | null;
}) {
  const [semana, setSemana] = useState(() => lunesDeSemanaIso(props.semanaInicial ?? new Date().toISOString().slice(0, 10)));
  const [fechas, setFechas] = useState<string[]>([]);
  const [filas, setFilas] = useState<Fila[]>([]);
  const [titulo, setTitulo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const [proyectoId, setProyectoId] = useState(props.proyectoId ?? '');
  const [muestra, setMuestra] = useState(false);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    const p = new URLSearchParams({ semana });
    if (props.obraId) p.set('obra_id', props.obraId);
    if (props.proyectoId) p.set('proyecto_id', props.proyectoId);
    try {
      const res = await fetch(apiUrl(`/api/rrhh/asistencia/semana?${p}`), { credentials: 'include' });
      const j = await res.json();
      if (respuestaPideMuestraLocal(res, j as { code?: string })) {
        const m = muestraCierreSemanal();
        setMuestra(true);
        setFechas(m.fechas);
        setFilas(m.trabajadores as Fila[]);
        setTitulo(m.sitio.obra_nombre);
        setProyectoId(m.sitio.proyecto_id);
        setSemana(m.semana);
        return;
      }
      setMuestra(false);
      if (!res.ok) throw new Error(j.hint || j.error || 'No se cargó el cierre');
      setFechas((j.fechas ?? []) as string[]);
      setFilas((j.trabajadores ?? []) as Fila[]);
      setTitulo(j.sitio?.obra_nombre || j.sitio?.proyecto_nombre || '');
      setProyectoId(String(j.sitio?.proyecto_id ?? props.proyectoId ?? ''));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error');
    } finally {
      setCargando(false);
    }
  }, [props.obraId, props.proyectoId, semana]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  return (
    <div className="min-h-screen bg-[#0a0a0f] pb-24 text-zinc-100">
      <div className="mx-auto max-w-4xl px-3 pt-4">
        <Link href={hrefListaTrabajadores()} className="inline-flex items-center gap-1 text-xs text-sky-300">
          <ArrowLeft className="h-3.5 w-3.5" /> RRHH
        </Link>
        <h1 className="mt-3 text-lg font-bold">Cierre semanal de asistencia</h1>
        <p className="text-xs text-zinc-400">{titulo}</p>
        {muestra ? (
          <p className="mt-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-[11px] text-zinc-400">
            Muestra local (sin sesión). Prefill de nómina usa estos días cuando hay marcas reales.
          </p>
        ) : null}
        <label className="mt-3 block max-w-xs">
          <span className="text-[10px] uppercase text-zinc-500">Semana (lunes)</span>
          <input
            type="date"
            value={semana}
            onChange={(e) => setSemana(lunesDeSemanaIso(e.target.value))}
            className="mt-1 h-11 w-full rounded-xl border border-white/10 bg-black/40 px-3 text-sm"
          />
        </label>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link
            href={hrefAsistenciaDiaria({ obraId: props.obraId, proyectoId: proyectoId || props.proyectoId, fecha: semana })}
            className="rounded-xl border border-white/10 px-3 py-2 text-xs font-semibold"
          >
            Marcar día
          </Link>
          {proyectoId ? (
            <Link
              href={`/rrhh/nomina?proyecto_modulo=${encodeURIComponent(proyectoId)}`}
              className="rounded-xl bg-emerald-800 px-3 py-2 text-xs font-semibold text-white"
            >
              Abrir nómina (prefill)
            </Link>
          ) : null}
        </div>

        {cargando ? <p className="mt-6 text-sm text-zinc-500">Cargando…</p> : null}
        {error ? <p className="mt-4 text-sm text-rose-300">{error}</p> : null}

        <div className="mt-4 overflow-x-auto rounded-2xl border border-white/10">
          <table className="w-full min-w-[720px] text-left text-xs">
            <thead>
              <tr className="border-b border-white/10 bg-zinc-950 text-[10px] uppercase tracking-wide text-zinc-500">
                <th className="px-3 py-2">Trabajador</th>
                {fechas.map((f) => (
                  <th key={f} className="px-1 py-2 text-center">
                    {etiquetaDowIso(f)}
                    <div className="font-normal normal-case text-zinc-600">{f.slice(8)}</div>
                  </th>
                ))}
                <th className="px-2 py-2">Lab.</th>
                <th className="px-2 py-2">Desc.</th>
                <th className="px-2 py-2">Aus.</th>
                <th className="px-2 py-2">Extra</th>
                <th className="px-2 py-2">Noc.</th>
                <th className="px-2 py-2">Fer.</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f) => (
                <tr key={f.id} className="border-b border-white/5">
                  <td className="px-3 py-2">
                    <Link href={`/rrhh/trabajadores/${f.id}`} className="font-semibold text-sky-200">
                      {f.nombre}
                    </Link>
                    <p className="text-[10px] text-zinc-500">{f.oficio}</p>
                  </td>
                  {fechas.map((fecha) => {
                    const est = f.resumen?.por_fecha[fecha];
                    return (
                      <td key={fecha} className="px-1 py-2 text-center text-[10px] text-zinc-400">
                        {est ? ETIQUETA_ESTADO_ASISTENCIA[est].slice(0, 3) : '—'}
                      </td>
                    );
                  })}
                  <td className="px-2 py-2 tabular-nums">{f.resumen?.dias_laborables ?? f.prefill?.dias_laborados ?? '—'}</td>
                  <td className="px-2 py-2 tabular-nums">{f.resumen?.dias_descanso ?? '—'}</td>
                  <td className="px-2 py-2 tabular-nums">{f.resumen?.dias_ausente ?? '—'}</td>
                  <td className="px-2 py-2 tabular-nums">{f.resumen?.horas_extra ?? 0}</td>
                  <td className="px-2 py-2 tabular-nums">{f.resumen?.horas_nocturnas ?? 0}</td>
                  <td className="px-2 py-2 tabular-nums">{f.resumen?.dias_feriado ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {filas.length === 0 && !cargando ? (
          <p className="mt-6 text-center text-sm text-zinc-500">No hay trabajadores activos en esta obra.</p>
        ) : null}
      </div>
    </div>
  );
}
