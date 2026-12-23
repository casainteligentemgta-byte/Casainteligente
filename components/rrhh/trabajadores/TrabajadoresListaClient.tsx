'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Search, Users } from 'lucide-react';
import { AVISO_CARGO_SIN_CODIGO } from '@/lib/constants/cargosObreros';
import RrhhSubnavEnlaces from '@/components/rrhh/RrhhSubnavEnlaces';
import { ETIQUETA_ESTADO_FICHA, type EstadoFicha } from '@/lib/rrhh/asistencia/clasificarEstado';
import { hrefFichaTrabajador } from '@/lib/rrhh/hrefTrabajadores';
import { hrefRrhhHub } from '@/lib/rrhh/hrefSolicitudPersonal';
import { apiUrl } from '@/lib/http/apiUrl';
import { leerProyectoRrhhContexto } from '@/lib/rrhh/proyectoRrhhContexto';
import { MUESTRA_LISTA_TRABAJADORES, respuestaPideMuestraLocal } from '@/lib/rrhh/asistencia/muestraSinSesion';

type Fila = {
  id: string;
  nombre: string;
  cedula: string;
  oficio: string;
  cargo_sin_codigo?: boolean;
  estado: EstadoFicha;
  entidad_id: string | null;
  entidad_nombre: string | null;
  proyecto_id: string | null;
  obra_nombre: string | null;
};

type Ent = { id: string; nombre: string };
type Proy = { id: string; nombre: string; entidad_id?: string | null };

export default function TrabajadoresListaClient() {
  const router = useRouter();
  const search = useSearchParams();
  const mod = (search.get('proyecto_modulo') ?? leerProyectoRrhhContexto() ?? '').trim();

  const [filas, setFilas] = useState<Fila[]>([]);
  const [entidades, setEntidades] = useState<Ent[]>([]);
  const [proyectos, setProyectos] = useState<Proy[]>([]);
  const [oficios, setOficios] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const [muestra, setMuestra] = useState(false);
  const [q, setQ] = useState('');

  const entidad = (search.get('entidad') ?? '').trim();
  const proyecto = (search.get('proyecto') ?? '').trim();
  const estado = (search.get('estado') ?? '').trim();
  const oficio = (search.get('oficio') ?? '').trim();

  const setFiltro = useCallback(
    (key: string, value: string) => {
      const p = new URLSearchParams(search.toString());
      if (value) p.set(key, value);
      else p.delete(key);
      const qs = p.toString();
      router.replace(qs ? `/rrhh/trabajadores?${qs}` : '/rrhh/trabajadores', { scroll: false });
    },
    [router, search],
  );

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    const p = new URLSearchParams();
    if (entidad) p.set('entidad_id', entidad);
    if (proyecto) p.set('proyecto_id', proyecto);
    if (estado) p.set('estado', estado);
    if (oficio) p.set('oficio', oficio);
    if (q.trim()) p.set('q', q.trim());
    try {
      const res = await fetch(apiUrl(`/api/rrhh/trabajadores?${p}`), { credentials: 'include' });
      const j = await res.json();
      if (respuestaPideMuestraLocal(res, j as { code?: string })) {
        setMuestra(true);
        setFilas(MUESTRA_LISTA_TRABAJADORES);
        setEntidades([{ id: 'muestra-entidad', nombre: 'DIMAQUINAS' }]);
        setProyectos([{ id: 'muestra-proyecto', nombre: 'Obra de muestra', entidad_id: 'muestra-entidad' }]);
        setOficios(['Ayudante', 'Cabillero']);
        return;
      }
      if (!res.ok) throw new Error(j.error || 'No se cargó el listado');
      setMuestra(false);
      setFilas((j.trabajadores ?? []) as Fila[]);
      setEntidades((j.entidades ?? []) as Ent[]);
      setProyectos((j.proyectos ?? []) as Proy[]);
      setOficios((j.oficios ?? []) as string[]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error');
    } finally {
      setCargando(false);
    }
  }, [entidad, estado, oficio, proyecto, q]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  return (
    <div className="min-h-screen bg-[#0a0a0f] pb-24 text-zinc-100">
      <div className="mx-auto max-w-6xl px-4 pt-6">
        <RrhhSubnavEnlaces proyectoModuloId={mod || null} className="mb-4" />
        <Link href={hrefRrhhHub({ proyectoModuloId: mod || null })} className="mb-3 inline-flex items-center gap-1.5 text-xs font-semibold text-sky-300">
          <ArrowLeft className="h-3.5 w-3.5" /> SMART RRHH
        </Link>
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <Users className="h-7 w-7 text-fuchsia-300" />
          Trabajadores
        </h1>
        <p className="mt-1 text-sm text-zinc-400">Activos, inactivos y candidatos. DIMAQUINAS primero en entidades.</p>
        {muestra ? (
          <p className="mt-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-[11px] text-zinc-400">
            Muestra local (sin sesión). No son trabajadores reales.
          </p>
        ) : null}
        <div className="mt-2 flex flex-wrap gap-2 text-[11px]">
          <Link href="/rrhh/trabajadores/obreros" className="text-sky-300 underline">
            Directorio obreros
          </Link>
          <Link href="/rrhh/trabajadores/empleados" className="text-sky-300 underline">
            Empleados
          </Link>
        </div>

        <section className="mt-4 grid gap-3 rounded-2xl border border-white/10 bg-zinc-900/40 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block text-[10px] font-bold uppercase text-zinc-400">
            Entidad
            <select
              value={entidad}
              onChange={(e) => setFiltro('entidad', e.target.value)}
              className="mt-1 h-11 w-full rounded-xl border border-white/10 bg-black/40 px-2 text-sm text-zinc-100"
            >
              <option value="">Todas</option>
              {entidades.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.nombre}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-[10px] font-bold uppercase text-zinc-400">
            Obra
            <select
              value={proyecto}
              onChange={(e) => setFiltro('proyecto', e.target.value)}
              className="mt-1 h-11 w-full rounded-xl border border-white/10 bg-black/40 px-2 text-sm text-zinc-100"
            >
              <option value="">Todas</option>
              {proyectos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-[10px] font-bold uppercase text-zinc-400">
            Estado
            <select
              value={estado}
              onChange={(e) => setFiltro('estado', e.target.value)}
              className="mt-1 h-11 w-full rounded-xl border border-white/10 bg-black/40 px-2 text-sm text-zinc-100"
            >
              <option value="">Todos</option>
              <option value="activo">Activo</option>
              <option value="inactivo">Inactivo</option>
              <option value="candidato">Candidato</option>
            </select>
          </label>
          <label className="block text-[10px] font-bold uppercase text-zinc-400">
            Oficio
            <select
              value={oficio}
              onChange={(e) => setFiltro('oficio', e.target.value)}
              className="mt-1 h-11 w-full rounded-xl border border-white/10 bg-black/40 px-2 text-sm text-zinc-100"
            >
              <option value="">Todos</option>
              {oficios.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
          </label>
          <label className="relative col-span-full block">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Nombre, cédula u oficio"
              className="h-11 w-full rounded-xl border border-white/10 bg-black/40 pl-10 pr-3 text-sm"
            />
          </label>
        </section>

        {cargando ? <p className="mt-6 text-sm text-zinc-500">Cargando…</p> : null}
        {error ? <p className="mt-4 text-sm text-rose-300">{error}</p> : null}

        <ul className="mt-4 space-y-2 sm:hidden">
          {filas.map((f) => (
            <li key={f.id}>
              <Link
                href={hrefFichaTrabajador(f.id, { proyectoModuloId: f.proyecto_id })}
                className="block rounded-2xl border border-white/10 bg-white/[0.03] p-3"
              >
                <p className="font-semibold">{f.nombre}</p>
                <p className="text-[11px] text-zinc-500">
                  {f.cedula} · {f.oficio || '—'}
                  {f.cargo_sin_codigo ? (
                    <span className="ml-1 rounded-full border border-red-400/50 bg-red-950/40 px-1.5 py-0.5 text-[10px] font-bold text-red-200">
                      ⚠ {AVISO_CARGO_SIN_CODIGO}
                    </span>
                  ) : null}
                </p>
                <p className="mt-1 text-[11px] text-zinc-400">
                  {ETIQUETA_ESTADO_FICHA[f.estado]} · {f.obra_nombre || 'Sin obra'}
                </p>
              </Link>
            </li>
          ))}
        </ul>

        <div className="mt-4 hidden overflow-hidden rounded-2xl border border-white/10 sm:block">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-white/10 bg-zinc-950 text-[10px] uppercase tracking-wide text-zinc-500">
                <th className="px-4 py-3">Nombre</th>
                <th className="px-4 py-3">Cédula</th>
                <th className="px-4 py-3">Oficio</th>
                <th className="px-4 py-3">Estado</th>
                <th className="px-4 py-3">Obra</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f) => (
                <tr key={f.id} className="border-b border-white/5">
                  <td className="px-4 py-3">
                    <Link href={hrefFichaTrabajador(f.id)} className="font-medium text-sky-300 underline">
                      {f.nombre}
                    </Link>
                  </td>
                  <td className="px-4 py-3 tabular-nums">{f.cedula || '—'}</td>
                  <td className="px-4 py-3">
                    {f.oficio || '—'}
                    {f.cargo_sin_codigo ? (
                      <span className="ml-1 rounded-full border border-red-400/50 bg-red-950/40 px-1.5 py-0.5 text-[10px] font-bold text-red-200">
                        ⚠ {AVISO_CARGO_SIN_CODIGO}
                      </span>
                    ) : null}
                  </td>
                  <td className="px-4 py-3">{ETIQUETA_ESTADO_FICHA[f.estado]}</td>
                  <td className="px-4 py-3">{f.obra_nombre || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!cargando && filas.length === 0 ? (
          <p className="mt-8 text-center text-sm text-zinc-500">Nadie coincide con esos filtros.</p>
        ) : null}
      </div>
    </div>
  );
}
